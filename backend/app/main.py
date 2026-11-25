from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException

from .config import ROOT, Settings
from .database import Database
from .errors import APIError
from .lm_client import LMClient
from .routers import capture, customers, diagnosis, factory, formula, health, store, telemetry


def create_app(settings=None, transport=None):
    settings = settings or Settings()
    database = Database(settings.db_path)

    @asynccontextmanager
    async def lifespan(app):
        database.initialize()
        settings.upload_static.mkdir(parents=True, exist_ok=True)
        app.state.lm = LMClient(settings, database, transport)
        try:
            yield
        finally:
            await app.state.lm.close()

    app = FastAPI(title="发智通 HairDB-AI", version="1.0.0", lifespan=lifespan)
    app.state.settings = settings
    app.state.db = database
    app.state.formula_red_blocks = 0
    app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
    app.mount("/static/approved", StaticFiles(directory=settings.upload_static, check_dir=False), "approved-images")
    app.mount("/static", StaticFiles(directory=ROOT / "static"), "static")

    @app.exception_handler(APIError)
    async def api_error(_request: Request, error: APIError):
        return JSONResponse(status_code=error.status, content=error.payload)

    @app.exception_handler(RequestValidationError)
    async def input_error(_request: Request, error: RequestValidationError):
        details = [{"field": ".".join(map(str, item["loc"])), "type": item["type"]}
                   for item in error.errors()]
        return JSONResponse(status_code=422, content={
            "error_code": "INVALID_REQUEST", "message": "提交的数据不符合接口要求，请检查字段。", "detail": details,
        })

    @app.exception_handler(HTTPException)
    async def http_error(_request: Request, error: HTTPException):
        return JSONResponse(status_code=error.status_code, headers=error.headers, content={
            "error_code": f"HTTP_{error.status_code}", "message": "请求无法完成，请检查地址和请求方法。",
            "detail": None,
        })

    for module in (health, diagnosis, formula, capture, customers, factory, store, telemetry):
        app.include_router(module.router)
    return app


app = create_app()
