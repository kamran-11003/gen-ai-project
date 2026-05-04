"""
report_gen.py — LLM-based natural language report generation.
Supports OpenAI GPT-4o and Google Gemini API.
"""
from __future__ import annotations
from typing import List, Optional

from backend.core.config import get_settings

settings = get_settings()

SEVERITY_LABEL = {"low": "Low", "moderate": "Moderate", "severe": "Severe"}

CLASS_LABEL = {
    "longitudinal_crack": "longitudinal crack",
    "transverse_crack": "transverse crack",
    "alligator_crack": "alligator/fatigue cracking",
    "pothole": "pothole",
}


def _build_prompt(
    damage_types: List[str],
    severity: str,
    area_m2: float,
    address: Optional[str],
    latitude: Optional[float],
    longitude: Optional[float],
) -> str:
    location_str = address or (
        f"coordinates ({latitude:.5f}, {longitude:.5f})" if latitude and longitude else "an unspecified location"
    )
    damage_str = ", ".join(CLASS_LABEL.get(d, d) for d in damage_types) if damage_types else "road damage"
    severity_str = SEVERITY_LABEL.get(severity, severity)
    area_str = f"{area_m2:.2f} sq m" if area_m2 > 0 else "unknown area"

    return (
        f"You are a road infrastructure report assistant. Write a single concise paragraph "
        f"(2–3 sentences) describing the following road damage for a city authority report. "
        f"Be factual and professional. Do not add recommendations.\n\n"
        f"Details:\n"
        f"- Location: {location_str}\n"
        f"- Damage type(s): {damage_str}\n"
        f"- Estimated damage area: {area_str}\n"
        f"- Severity: {severity_str}\n"
    )


def generate(
    damage_types: List[str],
    severity: str,
    area_m2: float,
    address: Optional[str] = None,
    latitude: Optional[float] = None,
    longitude: Optional[float] = None,
) -> str:
    prompt = _build_prompt(damage_types, severity, area_m2, address, latitude, longitude)

    if settings.LLM_PROVIDER == "openai":
        return _call_openai(prompt)
    elif settings.LLM_PROVIDER == "gemini":
        return _call_gemini(prompt)
    else:
        return _fallback_description(damage_types, severity, area_m2, address)


def _call_openai(prompt: str) -> str:
    from openai import OpenAI
    client = OpenAI(api_key=settings.OPENAI_API_KEY)
    response = client.chat.completions.create(
        model="gpt-4o",
        messages=[{"role": "user", "content": prompt}],
        max_tokens=150,
        temperature=0.3,
    )
    return response.choices[0].message.content.strip()


def _call_gemini(prompt: str) -> str:
    import google.generativeai as genai
    genai.configure(api_key=settings.GEMINI_API_KEY)
    model = genai.GenerativeModel("gemini-1.5-flash")
    response = model.generate_content(prompt)
    return response.text.strip()


def _fallback_description(
    damage_types: List[str],
    severity: str,
    area_m2: float,
    address: Optional[str],
) -> str:
    location_str = address or "an unspecified location"
    damage_str = ", ".join(CLASS_LABEL.get(d, d) for d in damage_types) if damage_types else "road damage"
    area_str = f"{area_m2:.2f} sq m" if area_m2 > 0 else "unknown area"
    return (
        f"{SEVERITY_LABEL.get(severity, 'Unknown')} road damage ({damage_str}) detected at "
        f"{location_str}. Estimated damage area: {area_str}. "
        f"Severity level: {SEVERITY_LABEL.get(severity, severity)}."
    )
