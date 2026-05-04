"""
detector.py — YOLOv8 inference wrapper.
Loads best.pt once at startup and runs inference on demand.
"""
from __future__ import annotations
import io
from pathlib import Path
from typing import List, Dict, Any

from ultralytics import YOLO

from backend.core.config import get_settings

settings = get_settings()

CLASS_NAMES = ["longitudinal_crack", "transverse_crack", "alligator_crack", "pothole"]

_model: YOLO | None = None


def _get_model() -> YOLO:
    global _model
    if _model is None:
        weights = Path(settings.MODEL_WEIGHTS)
        if not weights.exists():
            raise FileNotFoundError(
                f"Model weights not found at {weights}. "
                "Download best.pt from Colab and place it at backend/ai/weights/best.pt"
            )
        _model = YOLO(str(weights))
    return _model


def detect(image_bytes: bytes) -> List[Dict[str, Any]]:
    """
    Run YOLOv8 inference on raw image bytes.

    Returns a list of detections:
        [{"class": "pothole", "confidence": 0.87, "bbox": [x1, y1, x2, y2]}, ...]
    """
    model = _get_model()
    results = model(io.BytesIO(image_bytes), verbose=False)[0]

    detections: List[Dict[str, Any]] = []
    for box in results.boxes:
        cls_idx = int(box.cls.item())
        detections.append(
            {
                "class": CLASS_NAMES[cls_idx] if cls_idx < len(CLASS_NAMES) else str(cls_idx),
                "confidence": round(float(box.conf.item()), 4),
                "bbox": [round(v, 1) for v in box.xyxy[0].tolist()],
            }
        )

    # Sort by confidence descending
    detections.sort(key=lambda d: d["confidence"], reverse=True)
    return detections
