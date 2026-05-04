"""
severity.py — Rule-based severity scoring from damage detections + segmented area.
"""
from __future__ import annotations
from typing import List, Dict, Any

# High-priority damage types always bump severity up
HIGH_PRIORITY_CLASSES = {"pothole", "alligator_crack"}


def score(detections: List[Dict[str, Any]], area_m2: float) -> str:
    """
    Assign one of three severity levels based on area and damage class.

    Rules (applied in order — first match wins):
        SEVERE   : area > 0.5 m²  OR  any high-priority class with area > 0.2 m²
        MODERATE : area >= 0.1 m² OR  any detection with confidence >= 0.70
        LOW      : everything else (including no detections)

    Returns: "low" | "moderate" | "severe"
    """
    if not detections:
        return "low"

    has_high_priority = any(d["class"] in HIGH_PRIORITY_CLASSES for d in detections)
    max_confidence = max(d["confidence"] for d in detections)

    if area_m2 > 0.5:
        return "severe"
    if has_high_priority and area_m2 > 0.2:
        return "severe"
    if area_m2 >= 0.1 or max_confidence >= 0.70:
        return "moderate"
    return "low"
