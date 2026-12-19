"""Expense receipt upload & retrieval routes (ImageKit)."""
from __future__ import annotations

from typing import List

from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile, status
from sqlmodel import Session, select

from app.core.deps import require_expense_submitter, require_super_admin
from app.core.rate_limit import get_client_ip
from app.db.session import get_session
from app.models.entities import ExpenseTransaction, ReceiptFile, User, utc_now
from app.schemas.api import ReceiptResponse, ReceiptUploadResponse
from app.services.audit import log_audit
from app.services.imagekit import upload_to_imagekit, validate_receipt_bytes

router = APIRouter(prefix="/expenses", tags=["Receipts"])


@router.post(
    "/receipts/upload",
    response_model=ReceiptUploadResponse,
    status_code=status.HTTP_201_CREATED,
)
async def upload_receipt(
    request: Request,
    file: UploadFile = File(...),
    current_user: User = Depends(require_expense_submitter),
    session: Session = Depends(get_session),
) -> ReceiptUploadResponse:
    content = await file.read()
    safe_name, mime_type = validate_receipt_bytes(
        filename=file.filename or "receipt.jpg",
        content_type=file.content_type,
        content=content,
    )

    ik_result = upload_to_imagekit(
        content=content,
        filename=safe_name,
        mime_type=mime_type,
    )

    rec = ReceiptFile(
        expense_transaction_id=None,
        imagekit_file_id=ik_result["file_id"],
        image_url=ik_result["url"],
        original_filename=safe_name,
        mime_type=mime_type,
        size_bytes=len(content),
        uploaded_by_id=current_user.id,
        uploaded_at=utc_now(),
    )
    session.add(rec)
    session.flush()

    log_audit(
        session,
        action="RECEIPT_UPLOADED",
        user=current_user,
        resource_type="receipt_file",
        resource_id=rec.id,
        details={"filename": safe_name, "size_bytes": len(content), "mime_type": mime_type},
        ip_address=get_client_ip(request),
    )
    session.commit()
    session.refresh(rec)

    return ReceiptUploadResponse(
        id=rec.id,
        original_filename=rec.original_filename,
        mime_type=rec.mime_type,
        size_bytes=rec.size_bytes,
        preview_url=rec.image_url,
        uploaded_at=rec.uploaded_at,
    )


@router.get("/{expense_id}/receipts", response_model=List[ReceiptResponse])
def get_expense_receipts(
    expense_id: str,
    _admin: User = Depends(require_super_admin),
    session: Session = Depends(get_session),
) -> List[ReceiptResponse]:
    exp = session.get(ExpenseTransaction, expense_id)
    if not exp:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Expense transaction not found.",
        )

    rows = session.exec(
        select(ReceiptFile)
        .where(ReceiptFile.expense_transaction_id == expense_id)
        .order_by(ReceiptFile.uploaded_at.desc())
    ).all()

    return [
        ReceiptResponse(
            id=r.id,
            expense_transaction_id=r.expense_transaction_id,
            imagekit_file_id=r.imagekit_file_id,
            image_url=r.image_url,
            original_filename=r.original_filename,
            mime_type=r.mime_type,
            size_bytes=r.size_bytes,
            uploaded_at=r.uploaded_at,
        )
        for r in rows
    ]
