import uuid
import io
from datetime import datetime, timezone
from typing import Optional, List
from fastapi import APIRouter, Depends, UploadFile, File, Form, HTTPException, status
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session
from geoalchemy2.functions import ST_AsGeoJSON
import json

from backend.models.database import get_db
from backend.models.db_models import Report, StatusEnum
from backend.core.config import get_settings
from backend.api.routes.auth import get_current_user
from backend.tasks.inference import process_report_task

import boto3
from botocore.client import Config

settings = get_settings()

router = APIRouter(prefix="/reports", tags=["reports"])

ALLOWED_MIME_TYPES = {"image/jpeg", "image/png", "image/webp"}
MAX_BYTES = settings.MAX_UPLOAD_SIZE_MB * 1024 * 1024


def get_minio_client():
    return boto3.client(
        "s3",
        endpoint_url=f"http{'s' if settings.MINIO_SECURE else ''}://{settings.MINIO_ENDPOINT}",
        aws_access_key_id=settings.MINIO_ACCESS_KEY,
        aws_secret_access_key=settings.MINIO_SECRET_KEY,
        config=Config(signature_version="s3v4"),
        region_name="us-east-1",
    )


def upload_to_minio(file_bytes: bytes, filename: str, content_type: str) -> str:
    client = get_minio_client()
    try:
        client.head_bucket(Bucket=settings.MINIO_BUCKET)
    except Exception:
        client.create_bucket(Bucket=settings.MINIO_BUCKET)
    client.put_object(
        Bucket=settings.MINIO_BUCKET,
        Key=filename,
        Body=file_bytes,
        ContentType=content_type,
    )
    return filename


@router.post("", status_code=status.HTTP_202_ACCEPTED)
async def create_report(
    image: UploadFile = File(...),
    latitude: Optional[float] = Form(None),
    longitude: Optional[float] = Form(None),
    address: Optional[str] = Form(None),
    db: Session = Depends(get_db),
):
    # Validate content type
    if image.content_type not in ALLOWED_MIME_TYPES:
        raise HTTPException(status_code=415, detail="Only JPEG, PNG, and WebP images are accepted.")

    file_bytes = await image.read()

    # Validate file size
    if len(file_bytes) > MAX_BYTES:
        raise HTTPException(
            status_code=413,
            detail=f"Image exceeds {settings.MAX_UPLOAD_SIZE_MB} MB limit.",
        )

    report_id = uuid.uuid4()
    ext = image.filename.rsplit(".", 1)[-1] if "." in image.filename else "jpg"
    object_name = f"uploads/{report_id}.{ext}"

    upload_to_minio(file_bytes, object_name, image.content_type)

    # Build PostGIS point if coordinates provided
    location_wkt = None
    if latitude is not None and longitude is not None:
        location_wkt = f"SRID=4326;POINT({longitude} {latitude})"

    report = Report(
        id=report_id,
        image_path=object_name,
        address=address,
        location=location_wkt,
        processing_status="pending",
    )
    db.add(report)
    db.commit()
    db.refresh(report)

    # Dispatch async Celery task
    process_report_task.delay(str(report_id), object_name, address, latitude, longitude)

    return {"report_id": str(report_id), "status": "processing"}


@router.get("/{report_id}")
def get_report(report_id: str, db: Session = Depends(get_db)):
    report = db.query(Report).filter(Report.id == report_id).first()
    if not report:
        raise HTTPException(status_code=404, detail="Report not found.")
    return _serialize_report(report, db)


@router.get("")
def list_reports(
    skip: int = 0,
    limit: int = 50,
    severity: Optional[str] = None,
    status_filter: Optional[str] = None,
    db: Session = Depends(get_db),
    _: dict = Depends(get_current_user),
):
    query = db.query(Report)
    if severity:
        query = query.filter(Report.severity == severity)
    if status_filter:
        query = query.filter(Report.status == status_filter)
    query = query.order_by(Report.created_at.desc())
    reports = query.offset(skip).limit(limit).all()
    return [_serialize_report(r, db) for r in reports]


@router.patch("/{report_id}/status")
def update_status(
    report_id: str,
    body: dict,
    db: Session = Depends(get_db),
    _: dict = Depends(get_current_user),
):
    report = db.query(Report).filter(Report.id == report_id).first()
    if not report:
        raise HTTPException(status_code=404, detail="Report not found.")
    new_status = body.get("status")
    if new_status not in [s.value for s in StatusEnum]:
        raise HTTPException(status_code=400, detail=f"Invalid status '{new_status}'.")
    report.status = new_status
    db.commit()
    return {"report_id": report_id, "status": new_status}


def _serialize_report(report: Report, db: Session) -> dict:
    location_json = None
    if report.location is not None:
        raw = db.execute(ST_AsGeoJSON(report.location)).scalar()
        if raw:
            location_json = json.loads(raw)
    return {
        "id": str(report.id),
        "image_path": report.image_path,
        "segmentation_overlay_path": report.segmentation_overlay_path,
        "location": location_json,
        "address": report.address,
        "severity": report.severity,
        "damage_types": report.damage_types,
        "confidence": report.confidence,
        "status": report.status,
        "generated_description": report.generated_description,
        "processing_status": report.processing_status,
        "created_at": report.created_at.isoformat() if report.created_at else None,
    }
