"""
segmentor.py — SAM-based segmentation using YOLOv8 bounding boxes as prompts.
Generates a colour-overlay PNG and returns estimated damage area.
"""
from __future__ import annotations
import io
import numpy as np
from typing import List, Dict, Any, Tuple

from PIL import Image

try:
    from segment_anything import sam_model_registry, SamPredictor
    SAM_AVAILABLE = True
except ImportError:
    SAM_AVAILABLE = False

OVERLAY_COLOUR = (255, 80, 80, 120)  # semi-transparent red


def _bbox_area_fraction(bbox: List[float], img_w: int, img_h: int) -> float:
    """Fraction of image area covered by a bounding box."""
    x1, y1, x2, y2 = bbox
    box_area = max(0.0, x2 - x1) * max(0.0, y2 - y1)
    return box_area / (img_w * img_h) if img_w * img_h > 0 else 0.0


def _draw_bbox_overlay(image: Image.Image, detections: List[Dict[str, Any]]) -> Tuple[bytes, float]:
    """
    Fallback: draw bounding-box overlays when SAM is not installed.
    Returns (overlay_png_bytes, total_area_m2_estimate).
    """
    overlay = image.convert("RGBA").copy()
    mask_layer = Image.new("RGBA", overlay.size, (0, 0, 0, 0))

    from PIL import ImageDraw
    draw = ImageDraw.Draw(mask_layer)
    total_fraction = 0.0
    for det in detections:
        x1, y1, x2, y2 = [int(v) for v in det["bbox"]]
        draw.rectangle([x1, y1, x2, y2], fill=OVERLAY_COLOUR)
        total_fraction += _bbox_area_fraction(det["bbox"], image.width, image.height)

    combined = Image.alpha_composite(overlay, mask_layer)
    buf = io.BytesIO()
    combined.convert("RGB").save(buf, format="PNG")
    # Rough area estimate: assume camera ~2m above road, image covers ~4 sq m
    area_m2 = round(total_fraction * 4.0, 3)
    return buf.getvalue(), area_m2


def segment(image_bytes: bytes, detections: List[Dict[str, Any]]) -> Tuple[bytes, float]:
    """
    Segment damage regions using SAM (if available) or bounding-box overlay fallback.

    Returns:
        overlay_bytes : PNG bytes of the annotated image
        area_m2       : estimated total damage area in square metres
    """
    image = Image.open(io.BytesIO(image_bytes)).convert("RGB")

    if not detections:
        buf = io.BytesIO()
        image.save(buf, format="PNG")
        return buf.getvalue(), 0.0

    if not SAM_AVAILABLE:
        return _draw_bbox_overlay(image, detections)

    # SAM path — requires segment-anything + SAM weights
    img_array = np.array(image)
    sam = sam_model_registry["vit_b"](checkpoint="backend/ai/weights/sam_vit_b.pth")
    predictor = SamPredictor(sam)
    predictor.set_image(img_array)

    overlay = image.convert("RGBA").copy()
    mask_layer = Image.new("RGBA", overlay.size, (0, 0, 0, 0))
    from PIL import ImageDraw
    draw = ImageDraw.Draw(mask_layer)
    total_pixels = 0

    for det in detections:
        x1, y1, x2, y2 = det["bbox"]
        input_box = np.array([[x1, y1, x2, y2]])
        masks, _, _ = predictor.predict(box=input_box, multimask_output=False)
        mask = masks[0].astype(np.uint8)
        total_pixels += int(mask.sum())
        # Draw mask onto overlay
        mask_img = Image.fromarray((mask * 120).astype(np.uint8), "L")
        red_channel = Image.new("RGBA", overlay.size, OVERLAY_COLOUR[:3] + (0,))
        mask_layer.paste(Image.new("RGBA", overlay.size, OVERLAY_COLOUR), mask=mask_img)

    combined = Image.alpha_composite(overlay, mask_layer)
    buf = io.BytesIO()
    combined.convert("RGB").save(buf, format="PNG")
    img_w, img_h = image.size
    area_fraction = total_pixels / (img_w * img_h)
    area_m2 = round(area_fraction * 4.0, 3)
    return buf.getvalue(), area_m2
