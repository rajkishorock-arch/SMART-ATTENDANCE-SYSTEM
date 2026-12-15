"""models/personal_tracker.py — Student-only private self-tracking attendance tables.

Completely isolated from official `attendance` and `subjects` tables so students
can privately mark and track their own attendance without affecting official records.
"""
from datetime import datetime
from sqlalchemy import (
    Column,
    Integer,
    String,
    Float,
    DateTime,
    ForeignKey,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship

from app.models.base import Base


class PersonalSubject(Base):
    __tablename__ = "personal_subjects"
    __table_args__ = (
        UniqueConstraint("institution_id", "student_id", "name", name="uq_personal_subject_student_name"),
    )

    id = Column(Integer, primary_key=True, index=True)
    institution_id = Column(Integer, ForeignKey("institutions.id", ondelete="CASCADE"), nullable=False, index=True)
    student_id = Column(Integer, ForeignKey("students.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(120), nullable=False)
    code = Column(String(40), nullable=True)
    target_pct = Column(Float, nullable=False, default=75.0)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)

    logs = relationship(
        "PersonalAttendanceLog",
        back_populates="subject",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


class PersonalAttendanceLog(Base):
    __tablename__ = "personal_attendance_logs"
    __table_args__ = (
        UniqueConstraint("student_id", "subject_id", "date", name="uq_personal_log_student_subject_date"),
    )

    id = Column(Integer, primary_key=True, index=True)
    institution_id = Column(Integer, ForeignKey("institutions.id", ondelete="CASCADE"), nullable=False, index=True)
    student_id = Column(Integer, ForeignKey("students.id", ondelete="CASCADE"), nullable=False, index=True)
    subject_id = Column(Integer, ForeignKey("personal_subjects.id", ondelete="CASCADE"), nullable=False, index=True)
    date = Column(String(10), nullable=False, index=True)  # YYYY-MM-DD
    status = Column(String(1), nullable=False)  # P = Present, A = Absent, C = Cancelled
    note = Column(String(240), nullable=True)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)

    subject = relationship("PersonalSubject", back_populates="logs")
