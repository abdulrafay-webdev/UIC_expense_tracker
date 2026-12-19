"""Server-side validated ImageKit upload integration.

Private keys are NEVER exposed to the frontend.
"""
from __future__ import annotations

import base64
import re
from pathlib import Path
from typing import Tuple

import httpx
from fastapi import HTTPException, status

from app.core.config import get_settings

ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
ALLOWED_MIME_TYPES = {"image/jpeg", "image/jpg", "image/png", "image/webp"}


def _detect_image_type(content: bytes) -> Tuple[str, str] | None:
    """Validate actual file magic bytes (not just filename/header)."""
    if len(content) >= 3 and content[:3] == b"\xff\xd8\xff":
        return ("image/jpeg", ".jpg")
    if len(content) >= 8 and content[:8] == b"\x89PNG\r\n\x1a\n":
        return ("image/png", ".png")
    if len(content) >= 12 and content[:4] == b"RIFF" and content[8:12] == b"WEBP":
        return ("image/webp", ".webp")
    return None


def _sanitize_filename(name: str, fallback_ext: str) -> str:
    base = Path(name or "receipt").name
    cleaned = re.sub(r"[^a-zA-Z0-9._-]", "_", base)
    if not cleaned or cleaned in {".", ".."}:
        return f"receipt{fallback_ext}"
    ext = Path(cleaned).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        cleaned = f"{Path(cleaned).stem}{fallback_ext}"
    return cleaned[:120]


def validate_receipt_bytes(
    filename: str,
    content_type: str | None,
    content: bytes,
) -> Tuple[str, str]:
    settings = get_settings()
    if not content:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty.",
        )

    if len(content) > settings.max_receipt_size_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"Receipt image exceeds maximum allowed size of {settings.max_receipt_size_mb} MB.",
        )

    ext = Path(filename or "").suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported file format. Allowed formats: JPG, JPEG, PNG, WEBP.",
        )

    if content_type and content_type.lower() not in ALLOWED_MIME_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported image MIME type. Allowed formats: JPG, JPEG, PNG, WEBP.",
        )

    detected = _detect_image_type(content)
    if not detected:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid image file content. Please upload a real JPG, PNG, or WEBP image.",
        )

    detected_mime, detected_ext = detected
    safe_name = _sanitize_filename(filename, detected_ext)
    return safe_name, detected_mime


def upload_to_imagekit(
    *,
    content: bytes,
    filename: str,
    mime_type: str,
) -> dict[str, str]:
    """Upload validated image bytes to ImageKit using server-side private key."""
    settings = get_settings()
    if not settings.is_imagekit_configured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "ImageKit storage is not configured on the server. "
                "Please set IMAGEKIT_PUBLIC_KEY, IMAGEKIT_PRIVATE_KEY, and IMAGEKIT_URL_ENDPOINT."
            ),
        )

    auth_raw = f"{settings.imagekit_private_key}:".encode("utf-8")
    auth_header = "Basic " + base64.b64encode(auth_raw).decode("ascii")

    try:
        with httpx.Client(timeout=20.0) as client:
            resp = client.post(
                "https://upload.imagekit.io/api/v1/files/upload",
                headers={"Authorization": auth_header},
                data={
                    "fileName": filename,
                    "folder": settings.imagekit_upload_folder,
                    "useUniqueFileName": "true",
                    "tags": "uic,expense-receipt",
                },
                files={
                    "file": (filename, content, mime_type),
                },
            )
    except httpx.RequestError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Failed to reach ImageKit upload service: {exc}",
        )

    if resp.status_code not in {200, 201}:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"ImageKit upload failed (HTTP {resp.status_code}). Please try again.",
        )

    payload = resp.json()
    file_id = payload.get("fileId")
    url = payload.get("url")
    if not file_id or not url:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="ImageKit returned an incomplete upload response.",
        )

    return {
        "file_id": str(file_id),
        "url": str(url),
    }
