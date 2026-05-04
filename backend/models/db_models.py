import uuid
from datetime import datetime, timezone
from sqlalchemy import Column, String, Float, Text, Enum, JSON, DateTime, ForeignKey
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import declarative_base
from geoalchemy2 import Geometry
import enum

Base = declarative_base()


class SeverityEnum(str, enum.Enum):
    low = "low"
    moderate = "moderate"
    severe = "severe"


class StatusEnum(str, enum.Enum):
    pending = "pending"
    in_progress = "in_progress"
    fixed = "fixed"


class Report(Base):
    __tablename__ = "reports"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    image_path = Column(String, nullable=False)
    segmentation_overlay_path = Column(String, nullable=True)
    location = Column(Geometry("POINT", srid=4326), nullable=True)
    address = Column(String, nullable=True)
    severity = Column(Enum(SeverityEnum), nullable=True)
    damage_types = Column(JSON, nullable=True)        # list of detected class names
    confidence = Column(Float, nullable=True)
    status = Column(Enum(StatusEnum), default=StatusEnum.pending, nullable=False)
    generated_description = Column(Text, nullable=True)
    processing_status = Column(String, default="pending")  # pending / processing / done / failed
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))


class User(Base):
    __tablename__ = "users"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    email = Column(String, unique=True, nullable=False, index=True)
    hashed_password = Column(String, nullable=False)
    role = Column(String, default="authority")
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
