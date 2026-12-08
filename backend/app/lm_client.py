import json
from dataclasses import dataclass, field
from time import perf_counter

import httpx

from .database import insert, utc_stamp
from .vector_engine import parse_embedding

PREFERRED = (
    "qwen4-35b-a3b",
    "qwen/qwen4-35b-a3b",
    "qwen/qwen3.8-27b",
    "qwen/qwen3-vl-4b",
)
REASONING_EXTENDED = frozenset({
    "qwen4-35b-a3b",
    "qwen/qwen4-35b-a3b",
    "qwen/qwen3.8-27b",
})
PREFERRED_EMBEDDING = ("text-embedding-nomic-embed-text-v1.5",)
LOAD_HINT = (
    "请在 LM Studio 手动加载 qwen4-35b-a3b、qwen/qwen3.8-27b 或 qwen/qwen3-vl-4b"
    "（例如 lms load qwen4-35b-a3b）。"
)
NO_METRICS = "服务未提供完整 token 用量，缺失计数和速率以 0 表示。"


@dataclass(frozen=True)
class Model:
    id: str
    key: str
    vision: bool
    reasoning_options: tuple[str, ...]

    @property
    def thinking(self):
        return any(value != "off" for value in self.reasoning_options)

    def effort(self, mode):
        order = ("xhigh", "high", "on", "medium") if mode == "high" else ("low", "off")
        return next((value for value in order if value in self.reasoning_options), None)


def capability(item, name):
    flags = item.get("capabilities") or {}
    return flags.get(name) is True if isinstance(flags, dict) else isinstance(flags, list) and name in flags


def model_from(item, model_id, key):
    normalized_key = key.lower()
    registered = next(
        (
            value
            for value in PREFERRED
            if normalized_key == value
            or normalized_key.startswith(value + "@")
            or normalized_key.startswith(value + "-")
            or normalized_key.endswith("/" + value)
        ),
        None,
    )
    capabilities = item.get("capabilities")
    reasoning = capabilities.get("reasoning") if isinstance(capabilities, dict) else None
    if isinstance(reasoning, dict):
        options = reasoning.get("allowed_options") or ()
    elif registered in REASONING_EXTENDED:
        options = ("off", "low", "medium", "high", "xhigh", "on")
    elif reasoning is True or capability(item, "thinking"):
        options = ("off", "on")
    else:
        options = ()
    is_vision = bool(
        registered
        or item.get("type") == "vlm"
        or capability(item, "vision")
        or "-vl" in normalized_key
    )
    return Model(
        model_id,
        key,
        is_vision,
        tuple(value for value in options if isinstance(value, str)),
    )


class ThinkSplitter:
    """Separate inline think tags even when every character is in a separate delta."""

    def __init__(self):
        self.inside = False
        self.pending = ""

    def feed(self, delta, final=False):
        self.pending += delta
        tags = ("<think>", "</think>")
        while self.pending:
            matches = [(self.pending.find(tag), tag) for tag in tags if tag in self.pending]
            if matches:
                index, token = min(matches)
                if index:
                    # A closing tag without its opening tag can be emitted by a chat template.
                    channel = "thinking" if self.inside or token == "</think>" else "content"
                    yield channel, self.pending[:index]
                self.inside = token == "<think>"
                self.pending = self.pending[index + len(token):]
                continue
            held = 0 if final else max((n for tag in tags for n in range(1, len(tag))
                                        if self.pending.endswith(tag[:n])), default=0)
            ready = self.pending[:len(self.pending) - held]
            self.pending = self.pending[-held:] if held else ""
            if ready:
                yield "thinking" if self.inside else "content", ready
            break


async def sse_frames(response):
    lines = []
    async for line in response.aiter_lines():
        if not line:
            if lines:
                yield "\n".join(lines)
                lines.clear()
        elif line.startswith("data:"):
            lines.append(line[5:].removeprefix(" "))
    if lines:
        yield "\n".join(lines)


@dataclass
class Generation:
    started: float = field(default_factory=perf_counter)
    meta: dict | None = None


class LMClient:
    def __init__(self, settings, database, transport=None):
        self.settings = settings
        self.db = database
        self.base = settings.lm_base_url
        self.native_base = self.base.removesuffix("/v1")
        self.client = httpx.AsyncClient(transport=transport, trust_env=False,
                                        timeout=httpx.Timeout(settings.lm_timeout, connect=2),
                                        headers={"Authorization": f"Bearer {settings.lm_token}"} if settings.lm_token else {})

    async def close(self):
        await self.client.aclose()

    async def read_models(self, url, key):
        try:
            response = await self.client.get(url, timeout=2)
            if response.status_code in {401, 403}:
                return True, None
            response.raise_for_status()
            values = response.json().get(key)
            return True, values if isinstance(values, list) and all(isinstance(item, dict) for item in values) else None
        except (httpx.HTTPError, ValueError, AttributeError):
            return False, None

    async def _discover_all(self):
        reachable, compat = await self.read_models(self.base + "/models", "data")
        native_ok, native = await self.read_models(self.native_base + "/api/v1/models", "models")
        loaded = []
        embedding_loaded = []
        if native is not None and all(isinstance(item.get("loaded_instances"), list) for item in native):
            for item in native:
                key = item.get("key")
                if not isinstance(key, str):
                    continue
                item_type = item.get("type")
                for instance in item["loaded_instances"]:
                    if not isinstance(instance, dict) or not isinstance(instance.get("id"), str):
                        continue
                    identifier = instance["id"]
                    if item_type in {"embedding", "embeddings"}:
                        loaded.append((identifier, None))
                        embedding_loaded.append((identifier, key))
                    else:
                        loaded.append((identifier, None if item_type == "decision"
                                       else model_from(item, identifier, key)))
        else:
            legacy_ok, legacy = await self.read_models(self.native_base + "/api/v0/models", "data")
            native_ok |= legacy_ok
            for item in legacy or []:
                identifier = item.get("id")
                item_type = item.get("type")
                if item.get("state") == "loaded" and isinstance(identifier, str):
                    if item_type in {"embedding", "embeddings"}:
                        loaded.append((identifier, None))
                        embedding_loaded.append((identifier, identifier))
                    else:
                        loaded.append((identifier, None if item_type == "decision"
                                       else model_from(item, identifier, identifier)))
        if compat is None:
            return reachable or native_ok, loaded, [], []
        advertised = {item["id"] for item in compat if isinstance(item.get("id"), str)}
        chat_models = [model for identifier, model in loaded if model and identifier in advertised]
        embedding_models = [(identifier, key) for identifier, key in embedding_loaded if identifier in advertised]
        return reachable or native_ok, loaded, chat_models, embedding_models

    async def discover(self):
        reachable, loaded, chat_models, _ = await self._discover_all()
        return reachable, loaded, chat_models

    def select(self, models, *, vision=False):
        models = [model for model in models if not vision or model.vision]
        if self.settings.lm_model:
            target = self.settings.lm_model.lower()
            for model in models:
                mid = model.id.lower()
                mkey = model.key.lower()
                if mid == target or mkey == target or mkey.startswith(target + "@"):
                    return model
            return None
        for key in PREFERRED:
            for model in models:
                mid = model.id.lower()
                mkey = model.key.lower()
                if (
                    mid == key
                    or mkey == key
                    or mkey.startswith(key + "@")
                    or mkey.startswith(key + "-")
                    or mkey.endswith("/" + key)
                ):
                    return model
        return models[0] if models else None

    def select_embedding(self, embedding_models):
        for preferred in PREFERRED_EMBEDDING:
            for identifier, key in embedding_models:
                if identifier == preferred or key == preferred or key.startswith(preferred + "@"):
                    return identifier
        return embedding_models[0][0] if embedding_models else None

    async def embed(self, texts):
        cleaned = [str(text).strip() for text in texts if str(text).strip()]
        if not cleaned:
            return None
        _, _, _, embedding_models = await self._discover_all()
        model_id = self.select_embedding(embedding_models)
        if not model_id:
            return None
        try:
            response = await self.client.post(
                self.base + "/embeddings",
                json={"model": model_id, "input": cleaned},
                timeout=15,
            )
            response.raise_for_status()
            data = response.json().get("data")
            if (not isinstance(data, list) or len(data) != len(cleaned)
                    or not all(isinstance(item, dict) for item in data)):
                return None
            if any("index" in item for item in data):
                indices = [item.get("index") for item in data]
                if any(type(index) is not int for index in indices) or set(indices) != set(range(len(cleaned))):
                    return None
                data.sort(key=lambda item: item["index"])
            vectors = []
            for item in data:
                raw = item.get("embedding")
                vector = parse_embedding(raw) if isinstance(raw, list) else None
                if vector is None or (vectors and len(vector) != len(vectors[0])):
                    return None
                vectors.append(vector)
            return vectors
        except (httpx.HTTPError, ValueError, TypeError, AttributeError):
            return None

    async def health(self):
        reachable, loaded, candidates, embedding_models = await self._discover_all()
        model = self.select(candidates)
        embedding_id = self.select_embedding(embedding_models)
        return {"base_url": self.base, "server_reachable": reachable,
                "loaded_models": list(dict.fromkeys(identifier for identifier, _ in loaded)),
                "active_model": model.id if model else None,
                "embedding_model": embedding_id,
                "supports_vision": bool(model and model.vision),
                "supports_thinking": bool(model and model.thinking),
                "supports_embedding": bool(embedding_id),
                "hint": None if model else self.unavailable(reachable)}

    def unavailable(self, reachable, vision=False):
        if not reachable:
            return "本机 LM Studio API 无法连接，请启动本地服务器并核对地址。 " + LOAD_HINT
        if self.settings.lm_model:
            return f"尚未确认已加载且可用的配置模型 {self.settings.lm_model}。请核对模型标识及权限。 " + LOAD_HINT
        return ("未确认已加载的视觉模型。 " if vision else "未确认已加载的对话模型。 ") + LOAD_HINT

    def record(self, endpoint, task, count, meta):
        live = meta["lm_mode"] != "rule_fallback"
        closed = (meta["prompt_tokens"] * self.settings.closed_input_per_million
                  + meta["completion_tokens"] * self.settings.closed_output_per_million) / 1_000_000
        local = meta["total_ms"] / 3_600_000 * self.settings.local_compute_per_hour if live else 0
        with self.db.connection(write=True) as conn:
            insert(conn, "telemetry_logs", {
                "endpoint": endpoint, "task_type": task, "image_count": count,
                **{name: meta[name] for name in ("model_name", "thinking_mode", "ttft_ms",
                                                "total_ms", "prompt_tokens", "completion_tokens", "tokens_per_sec")},
                "estimated_closed_api_cost_rmb": round(closed, 8),
                "estimated_local_cost_rmb": round(local, 8),
                "created_at": utc_stamp(),
            })
        return meta

    def fallback(self, endpoint, task, started, photo, warning):
        return self.record(endpoint, task, int(bool(photo)), {
            "lm_mode": "rule_fallback", "model_name": "rule_fallback", "thinking_mode": "fallback",
            "ttft_ms": 0, "total_ms": round((perf_counter() - started) * 1000, 2),
            "prompt_tokens": 0, "completion_tokens": 0, "tokens_per_sec": 0, "warning": warning,
        })

    async def stream(self, execution, endpoint, task, system, user, *, photo=None, thinking="low"):
        reachable, _, candidates = await self.discover()
        model = self.select(candidates, vision=bool(photo))
        if not model:
            execution.meta = self.fallback(endpoint, task, execution.started, photo,
                                           self.unavailable(reachable, bool(photo)))
            return
        effort = model.effort(thinking)
        if thinking == "high" and effort is None:
            execution.meta = self.fallback(endpoint, task, execution.started, photo,
                                           "已加载模型未声明思考能力，请选择快答或加载支持思考的模型。 " + LOAD_HINT)
            return
        enabled = effort not in {None, "off"}
        directive = ("请深入核对约束，再输出结构化结果。" if thinking == "high"
                     else "采用快速模式，尽量简短分析，再输出结构化结果。")
        prompt = f"{directive}\n{user}"
        content = ([{"type": "text", "text": prompt},
                    {"type": "image_url", "image_url": {"url": photo}}] if photo else prompt)
        body = {"model": model.id, "messages": [{"role": "system", "content": system},
                                               {"role": "user", "content": content}],
                "stream": True, "stream_options": {"include_usage": True}, "temperature": 0.15,
                "max_tokens": 3500 if thinking == "high" else 1400}
        if effort:
            body["reasoning_effort"] = effort
            body["chat_template_kwargs"] = {"enable_thinking": enabled, "reasoning_effort": effort}
        sent = perf_counter()
        first = last = None
        usage = {}
        splitter = ThinkSplitter()
        characters = 0
        complete = False
        has_content = False
        failure = None
        try:
            async with self.client.stream("POST", self.base + "/chat/completions", json=body) as response:
                response.raise_for_status()
                async for event in sse_frames(response):
                    if event == "[DONE]":
                        complete = True
                        break
                    entry = json.loads(event)
                    if "error" in entry:
                        raise ValueError("upstream error")
                    if isinstance(entry.get("usage"), dict):
                        usage = entry["usage"]
                    for choice in entry.get("choices", []):
                        if choice.get("finish_reason") in {"stop", "length"}:
                            complete = True
                        if choice.get("finish_reason") == "length":
                            raise ValueError("truncated answer")
                        delta = choice.get("delta", {})
                        reasoning = delta.get("reasoning_content") or ""
                        body_delta = delta.get("content") or ""
                        if not isinstance(reasoning, str) or not isinstance(body_delta, str):
                            raise ValueError("invalid delta")
                        if reasoning or body_delta:
                            last = perf_counter()
                            first = last if first is None else first
                            characters += len(reasoning) + len(body_delta)
                            if characters > 80_000:
                                raise ValueError("answer too large")
                        if reasoning:
                            yield "thinking", reasoning
                        for channel, value in splitter.feed(body_delta):
                            has_content |= channel == "content" and bool(value.strip())
                            yield channel, value
                for channel, value in splitter.feed("", final=True):
                    has_content |= channel == "content" and bool(value.strip())
                    yield channel, value
                if not complete or not has_content or splitter.inside:
                    raise ValueError("incomplete answer")
        except (httpx.HTTPError, ValueError, TypeError, AttributeError):
            failure = "已加载模型未返回完整可用的结果，请检查 LM Studio 模型日志后重试。"
        finally:
            prompt_tokens, completion_tokens = (usage.get(key) for key in ("prompt_tokens", "completion_tokens"))
            known = all(type(value) is int and value >= 0 for value in (prompt_tokens, completion_tokens))
            prompt_tokens = prompt_tokens if type(prompt_tokens) is int and prompt_tokens >= 0 else 0
            completion_tokens = completion_tokens if type(completion_tokens) is int and completion_tokens >= 0 else 0
            elapsed = perf_counter() - sent
            per_sec = (completion_tokens - 1) / (last - first) if (
                completion_tokens > 1 and first is not None and last > first
            ) else 0
            execution.meta = self.record(endpoint, task, int(bool(photo)), {
                "lm_mode": "live_vlm" if photo else "live_text", "model_name": model.id,
                "thinking_mode": thinking, "ttft_ms": round((first - sent) * 1000, 2) if first else 0,
                "total_ms": round(elapsed * 1000, 2), "prompt_tokens": prompt_tokens,
                "completion_tokens": completion_tokens, "tokens_per_sec": round(per_sec, 2),
                "warning": failure or (None if known else NO_METRICS),
            })
        if failure:
            execution.meta = self.fallback(endpoint, task, execution.started, photo, failure + " " + LOAD_HINT)

    async def structured(self, endpoint, task, system, user, response_model, *, photo=None):
        run = Generation()
        body = []
        async for channel, value in self.stream(run, endpoint, task, system, user, photo=photo):
            if channel == "content":
                body.append(value)
        if run.meta["lm_mode"] == "rule_fallback":
            return None, run.meta
        try:
            return response_model.model_validate_json(parse_json_body("".join(body))), run.meta
        except ValueError:
            return None, self.fallback(endpoint, task, run.started, photo,
                                       "模型返回的结构化字段未通过校验，已切换规则模式。 " + LOAD_HINT)


def parse_json_body(text):
    text = text.strip()
    if text.startswith("```json") and text.endswith("```"):
        text = text[7:-3].strip()
    elif text.startswith("```") and text.endswith("```"):
        text = text[3:-3].strip()
    if text.startswith("{") or text.startswith("["):
        return text
    # Extract the first balanced JSON object when a model wraps JSON with prose or markdown fences.
    start = text.find("{")
    if start == -1:
        return text
    depth = 0
    in_string = False
    escaped = False
    for idx in range(start, len(text)):
        ch = text[idx]
        if in_string:
            if escaped:
                escaped = False
            elif ch == "\\":
                escaped = True
            elif ch == '"':
                in_string = False
            continue
        if ch == '"':
            in_string = True
        elif ch == "{":
            depth += 1
        elif ch == "}":
            depth -= 1
            if depth == 0:
                return text[start:idx + 1]
    return text
