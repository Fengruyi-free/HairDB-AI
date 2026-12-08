import base64
import binascii
from contextlib import contextmanager
from io import BytesIO
from urllib.parse import parse_qsl

from PIL import Image, ImageOps, UnidentifiedImageError
from pydantic import ValidationError
from python_multipart import MultipartParser
from python_multipart.exceptions import MultipartParseError
from python_multipart.multipart import parse_options_header
from starlette.concurrency import run_in_threadpool

from .errors import APIError

MAX_IMAGE = 30 * 1024 * 1024
MAX_FORM = MAX_IMAGE + 64 * 1024
MAX_FIELD = 16 * 1024
MAX_PIXELS = 120_000_000
Image.MAX_IMAGE_PIXELS = MAX_PIXELS


def invalid_form():
    return APIError(422, "INVALID_FORM", "请提交有效表单，并检查图片和字段。")


def too_large():
    return APIError(413, "UPLOAD_TOO_LARGE", "图片限 30 MB 且不超过 1.2 亿像素，请压缩后重试。")


class InMemoryForm:
    def __init__(self, image_key, field_names):
        self.image_key = image_key
        self.allowed = field_names | {image_key}
        self.values = {}
        self.image = None
        self.finished = False
        self.headers = {}
        self.header_name = bytearray()
        self.header_bytes = bytearray()
        self.name = None
        self.part = bytearray()
        self.callbacks = {
            f"on_{event}": getattr(self, event)
            for event in ("part_begin", "header_field", "header_value", "header_end",
                          "headers_finished", "part_data", "part_end", "end")
        }

    def part_begin(self):
        self.headers.clear()
        self.part.clear()
        self.name = None

    def header_field(self, data, start, end):
        self.header_name.extend(data[start:end])
        if len(self.header_name) > 128:
            raise invalid_form()

    def header_value(self, data, start, end):
        self.header_bytes.extend(data[start:end])
        if len(self.header_bytes) > 2048:
            raise invalid_form()

    def header_end(self):
        key = bytes(self.header_name).lower()
        if key in self.headers or len(self.headers) >= 12:
            raise invalid_form()
        self.headers[key] = bytes(self.header_bytes)
        self.header_name.clear()
        self.header_bytes.clear()

    def headers_finished(self):
        kind, options = parse_options_header(self.headers.get(b"content-disposition", b""))
        self.name = options.get(b"name", b"").decode("utf-8")
        if (kind != b"form-data" or self.name not in self.allowed or self.name in self.values
                or (b"filename" in options) != (self.name == self.image_key)
                or (self.name == self.image_key and self.image is not None)):
            raise invalid_form()

    def part_data(self, data, start, end):
        limit = MAX_IMAGE if self.name == self.image_key else MAX_FIELD
        if len(self.part) + end - start > limit:
            raise too_large()
        self.part.extend(data[start:end])

    def part_end(self):
        if self.name == self.image_key:
            self.image = bytes(self.part)
        else:
            self.values[self.name] = self.part.decode("utf-8")

    def end(self):
        self.finished = True


async def get_form(request, model, image_key, required_image=False):
    try:
        kind, options = parse_options_header(request.headers.get("content-type", ""))
        data = InMemoryForm(image_key, set(model.model_fields))
        if int(request.headers.get("content-length", "0")) > MAX_FORM:
            raise too_large()
        if kind == b"multipart/form-data":
            boundary = options.get(b"boundary", b"")
            if not boundary or len(boundary) > 200:
                raise invalid_form()
            parser = MultipartParser(boundary, data.callbacks)
            size = 0
            async for chunk in request.stream():
                size += len(chunk)
                if size > MAX_FORM:
                    raise too_large()
                parser.write(chunk)
            parser.finalize()
            if not data.finished:
                raise invalid_form()
        elif kind in {b"", b"application/x-www-form-urlencoded"}:
            body = bytearray()
            async for chunk in request.stream():
                body.extend(chunk)
                if len(body) > MAX_FIELD:
                    raise too_large()
            pairs = parse_qsl(body.decode("utf-8"), keep_blank_values=True, max_num_fields=20)
            data.values = dict(pairs)
            if len(pairs) != len(data.values):
                raise invalid_form()
        else:
            raise APIError(415, "UNSUPPORTED_FORM", "上传请使用 multipart/form-data。")
        values = {key: value for key, value in data.values.items()
                  if value or not (key.endswith("_override") or key in {"customer_uid", "customer_name"})}
        fields = model.model_validate(values)
    except ValidationError as error:
        raise APIError(422, "INVALID_FORM", "请检查表单字段。",
                       [{"field": ".".join(map(str, item["loc"])), "type": item["type"]}
                        for item in error.errors(include_input=False)]) from None
    except (ValueError, MultipartParseError):
        raise invalid_form() from None
    if required_image and data.image is None:
        raise APIError(422, "IMAGE_REQUIRED", "请选择一张图片。")
    return fields, data.image


def openapi_multipart(model, file_name, required=False):
    fields = model.model_json_schema()["properties"]
    schema = {"type": "object", "properties": fields | {file_name: {"type": "string", "format": "binary"}}}
    if required:
        schema["required"] = [file_name]
    return {"requestBody": {"required": required, "content": {"multipart/form-data": {"schema": schema}}}}


def _encode_jpeg(image, mosaic):
    if mosaic:
        image = image.copy()
        w, h = image.size
        box = (int(w * .24), int(h * .22), max(1, int(w * .76)), max(1, int(h * .78)))
        region = image.crop(box)
        pixels = region.resize((min(5, region.width), min(6, region.height)), Image.Resampling.BOX)
        image.paste(pixels.resize(region.size, Image.Resampling.NEAREST), box)
    output = BytesIO()
    # Keep metadata from the upload out of both transient previews and stored derivatives.
    image.save(output, format="JPEG", quality=82)
    return output.getvalue()


def compress_variants(image_bytes, *mosaic_modes):
    try:
        with Image.open(BytesIO(image_bytes), formats=["JPEG", "PNG", "WEBP", "BMP"]) as source:
            if source.width * source.height > MAX_PIXELS:
                raise too_large()
            image = ImageOps.exif_transpose(source).convert("RGB")
            image.thumbnail((1024, 1024), Image.Resampling.LANCZOS)
        return tuple(_encode_jpeg(image, mosaic) for mosaic in mosaic_modes)
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError):
        raise APIError(422, "INVALID_IMAGE", "图片无法读取，请上传有效的 JPG、PNG 或 WEBP。") from None


def compress(image_bytes, mosaic=False):
    return compress_variants(image_bytes, mosaic)[0]


async def prepare_image(raw, mosaic=False):
    return await run_in_threadpool(compress, raw, mosaic) if raw is not None else None


def image_url(prepared):
    if prepared is None:
        return None
    return "data:image/jpeg;base64," + base64.b64encode(prepared).decode("ascii")


def decode_preview(url):
    prefix = "data:image/jpeg;base64,"
    if not url.startswith(prefix):
        raise APIError(422, "INVALID_IMAGE", "案例预览需为 JPEG data URL。")
    try:
        raw = base64.b64decode(url[len(prefix):], validate=True)
    except (ValueError, binascii.Error):
        raise APIError(422, "INVALID_IMAGE", "案例预览编码无效。") from None
    if len(raw) > MAX_IMAGE:
        raise too_large()
    return compress(raw, mosaic=True)


@contextmanager
def save_approved_image(path, image):
    """Remove a newly created case image if its database transaction fails."""
    if path is None:
        yield
        return
    created = False
    try:
        with path.open("xb") as output:
            created = True
            output.write(image)
        yield
    except BaseException:
        if created:
            path.unlink(missing_ok=True)
        raise
