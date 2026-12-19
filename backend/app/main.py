"""FastAPI application entrypoint for Usmania Islamic Center."""
from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.router import api_router
from app.core.config import get_settings
from app.core.rate_limit import SlidingWindowRateLimiter, get_client_ip
from app.db.session import create_all_tables

settings = get_settings()
api_rate_limiter = SlidingWindowRateLimiter(
    max_requests=settings.api_rate_limit_max_requests,
    window_seconds=settings.api_rate_limit_window_seconds,
)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Ensure schema exists for local dev; in production run Alembic migrations.
    if settings.app_env.lower() == "development":
        create_all_tables()
    yield


app = FastAPI(
    title=settings.app_name,
    version="1.0.0",
    docs_url="/docs" if not settings.is_production else None,
    redoc_url="/redoc" if not settings.is_production else None,
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-Requested-With"],
)


@app.middleware("http")
async def security_and_rate_limit_middleware(request: Request, call_next):
    # Basic per-IP sliding window limit (skip health & OPTIONS preflight)
    if request.method != "OPTIONS" and request.url.path != "/health":
        ip = get_client_ip(request)
        try:
            api_rate_limiter.check(f"api:{ip}")
        except Exception:
            return JSONResponse(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                content={"detail": "Rate limit exceeded. Please slow down."},
            )

    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return response


@app.get("/health", tags=["Health"])
def health_check() -> dict:
    return {
        "status": "ok",
        "service": "usmania-islamic-center-api",
        "currency": settings.currency,
    }


app.include_router(api_router)
