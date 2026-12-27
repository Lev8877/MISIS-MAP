import logging

from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException
from redis.exceptions import RedisError


logger = logging.getLogger(__name__)


class ApiError(Exception):
    def __init__(self, status, code, message):
        self.status = status
        self.code = code
        self.message = message


def register_error_handlers(app):
    @app.exception_handler(RedisError)
    async def redis_error_handler(request, error):
        return JSONResponse(status_code=503, content={"code": "REDIS_UNAVAILABLE",
                            "message": "Redis недоступен. Проверьте запуск Redis и REDIS_URL"})

    @app.exception_handler(ApiError)
    async def api_error_handler(request, error):
        return JSONResponse(status_code=error.status, content={"code": error.code, "message": error.message})

    @app.exception_handler(RequestValidationError)
    async def invalid_request_handler(request, error):
        return JSONResponse(status_code=400, content={
            "code": "INVALID_REQUEST",
            "message": "Проверьте поля запроса и допустимые значения в /docs.",
        })

    @app.exception_handler(HTTPException)
    async def http_error_handler(request, error):
        code = {400: "INVALID_REQUEST", 404: "NOT_FOUND", 405: "METHOD_NOT_ALLOWED",
                422: "ROUTE_NOT_FOUND"}.get(error.status_code, "HTTP_ERROR")
        return JSONResponse(status_code=error.status_code,
                            content={"code": code, "message": str(error.detail)}, headers=error.headers)

    @app.exception_handler(Exception)
    async def internal_error_handler(request, error):
        logger.error("Ошибка обработки %s %s", request.method, request.url.path, exc_info=error)
        response = JSONResponse(status_code=500, content={
            "code": "INTERNAL_SERVER_ERROR", "message": "Внутренняя ошибка сервера",
        })


        origin = request.headers.get("origin")
        allowed = request.app.state.cors_origins
        if origin and ("*" in allowed or origin in allowed):
            response.headers["Access-Control-Allow-Origin"] = "*" if "*" in allowed else origin
            if "*" not in allowed:
                response.headers["Vary"] = "Origin"
        return response
