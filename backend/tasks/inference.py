"""
inference.py — Celery task: full AI pipeline for a single uploaded report.
Pipeline: download image → detect → segment → score → LLM → update DB
"""
from __future__ import annotations
import io
import uuid
from typing import Optional

import boto3
from botocore.client import Config
from celery import Celery
from sqlalchemy.orm import Session

from backend.core.config import get_settings
from backend.models.database import SessionLocal
from backend.models.db_models import Report
from backend.ai import detector, segmentor, severity as severity_module, report_gen

settings = get_settings()

celery_app = Celery(
    "roadwatch",
    broker=settings.REDIS_URL,
    backend=settings.REDIS_URL,
)
celery_app.conf.task_serializer = "json"
celery_app.conf.result_serializer = "json"
celery_app.conf.accept_content = ["json"]
celery_app.conf.timezone = "UTC"


def _get_minio_client():
    return boto3.client(
        "s3",
        endpoint_url=f"http{'s' if settings.MINIO_SECURE else ''}://{settings.MINIO_ENDPOINT}",
        aws_access_key_id=settings.MINIO_ACCESS_KEY,
        aws_secret_access_key=settings.MINIO_SECRET_KEY,
        config=Config(signature_version="s3v4"),
        region_name="us-east-1",
    )


def _download_image(object_name: str) -> bytes:
    client = _get_minio_client()
    response = client.get_object(Bucket=settings.MINIO_BUCKET, Key=object_name)
    return response["Body"].read()


def _upload_overlay(overlay_bytes: bytes, report_id: str) -> str:
    client = _get_minio_client()
    key = f"overlays/{report_id}_overlay.png"
    client.put_object(
        Bucket=settings.MINIO_BUCKET,
        Key=key,
        Body=overlay_bytes,
        ContentType="image/png",
    )
    return key


@celery_app.task(bind=True, max_retries=2, default_retry_delay=10)
def process_report_task(
    self,
    report_id: str,
    image_path: str,
    address: Optional[str],
    latitude: Optional[float],
    longitude: Optional[float],
):
    db: Session = SessionLocal()
    try:
        report = db.query(Report).filter(Report.id == report_id).first()
        if not report:
            return

        report.processing_status = "processing"
        db.commit()

        # 1. Download image from MinIO
        image_bytes = _download_image(image_path)

        # 2. Detect damage
        detections = detector.detect(image_bytes)
        damage_types = list({d["class"] for d in detections})
        avg_confidence = (
            round(sum(d["confidence"] for d in detections) / len(detections), 4)
            if detections else 0.0
        )

        # 3. Segmentation overlay + area estimation
        overlay_bytes, area_m2 = segmentor.segment(image_bytes, detections)
        overlay_path = _upload_overlay(overlay_bytes, report_id)

        # 4. Severity score
        sev = severity_module.score(detections, area_m2)

        # 5. LLM report description
        description = report_gen.generate(
            damage_types=damage_types,
            severity=sev,
            area_m2=area_m2,
            address=address,
            latitude=latitude,
            longitude=longitude,
        )

        # 6. Write results back to DB
        report.damage_types = damage_types
        report.confidence = avg_confidence
        report.segmentation_overlay_path = overlay_path
        report.severity = sev
        report.generated_description = description
        report.processing_status = "done"
        db.commit()

    except Exception as exc:
        db.rollback()
        report = db.query(Report).filter(Report.id == report_id).first()
        if report:
            report.processing_status = "failed"
            db.commit()
        raise self.retry(exc=exc)
    finally:
        db.close()
