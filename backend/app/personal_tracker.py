"""
Student Personal Attendance Tracker API (Private / Self-Track).

Strictly isolated from the official `attendance` ledger:
- Only the authenticated student can read/write their own personal subjects & logs.
- Never modifies official attendance, teacher registers, or admin reports.
"""
import math
from datetime import date as dt_date, datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from . import crud, models, security
from .database import get_db

router = APIRouter()


class PersonalSubjectCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    code: Optional[str] = Field(None, max_length=40)
    target_pct: float = Field(75.0, ge=50.0, le=100.0)


class PersonalMarkRequest(BaseModel):
    subject_id: int
    date: Optional[str] = Field(None, description="YYYY-MM-DD; defaults to today")
    status: str = Field(..., description="P (Present), A (Absent), C (Cancelled), or CLEAR")
    note: Optional[str] = Field(None, max_length=240)


def _require_student(identity: security.AuthIdentity) -> security.AuthIdentity:
    if identity.role != "student":
        raise HTTPException(
            status_code=403,
            detail="Personal Attendance Tracker is private and accessible only to students.",
        )
    return identity


def _compute_stats(attended: int, conducted: int, target_pct: float = 75.0):
    if conducted <= 0:
        return {
            "percentage": 100.0,
            "status": "SAFE",
            "classes_needed": 0,
            "bunk_allowance": 0,
        }
    pct = round((attended / conducted) * 100.0, 1)
    t = target_pct / 100.0
    if pct < target_pct:
        classes_needed = math.ceil(max(0.0, (t * conducted - attended) / (1.0 - t))) if (1.0 - t) > 0 else 0
        bunk_allowance = 0
        status = "CRITICAL" if pct < 70.0 else "WARNING"
    else:
        classes_needed = 0
        bunk_allowance = math.floor(max(0.0, (attended - t * conducted) / t)) if t > 0 else 999
        status = "SAFE"
    return {
        "percentage": pct,
        "status": status,
        "classes_needed": classes_needed,
        "bunk_allowance": bunk_allowance,
    }


def _normalize_date(date_str: Optional[str]) -> str:
    if not date_str:
        return dt_date.today().isoformat()
    clean = date_str.strip()
    try:
        dt_date.fromisoformat(clean)
        return clean
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid date format. Use YYYY-MM-DD.")


@router.get("/summary")
def get_personal_tracker_summary(
    date: Optional[str] = Query(None, description="YYYY-MM-DD"),
    db: Session = Depends(get_db),
    identity: security.AuthIdentity = Depends(security.get_current_identity),
):
    _require_student(identity)
    target_date = _normalize_date(date)

    subjects = (
        db.query(models.PersonalSubject)
        .filter(
            models.PersonalSubject.institution_id == identity.institution_id,
            models.PersonalSubject.student_id == identity.id,
        )
        .order_by(models.PersonalSubject.created_at.asc(), models.PersonalSubject.id.asc())
        .all()
    )

    logs = (
        db.query(models.PersonalAttendanceLog)
        .filter(
            models.PersonalAttendanceLog.institution_id == identity.institution_id,
            models.PersonalAttendanceLog.student_id == identity.id,
        )
        .all()
    )

    logs_by_subject = {}
    for log in logs:
        logs_by_subject.setdefault(log.subject_id, []).append(log)

    total_attended = 0
    total_conducted = 0
    total_cancelled = 0
    items = []

    for subj in subjects:
        s_logs = logs_by_subject.get(subj.id, [])
        attended = sum(1 for l in s_logs if l.status == "P")
        absent = sum(1 for l in s_logs if l.status == "A")
        cancelled = sum(1 for l in s_logs if l.status == "C")
        conducted = attended + absent
        today_log = next((l for l in s_logs if l.date == target_date), None)

        stats = _compute_stats(attended, conducted, subj.target_pct or 75.0)
        total_attended += attended
        total_conducted += conducted
        total_cancelled += cancelled

        items.append(
            {
                "id": subj.id,
                "name": subj.name,
                "code": subj.code,
                "target_pct": subj.target_pct,
                "attended": attended,
                "absent": absent,
                "cancelled": cancelled,
                "conducted": conducted,
                "today_status": today_log.status if today_log else None,
                "today_note": today_log.note if today_log else None,
                **stats,
            }
        )

    overall_stats = _compute_stats(total_attended, total_conducted, 75.0)

    return {
        "date": target_date,
        "overall": {
            "attended": total_attended,
            "conducted": total_conducted,
            "cancelled": total_cancelled,
            **overall_stats,
        },
        "subjects": items,
    }


@router.post("/subjects")
def create_personal_subject(
    payload: PersonalSubjectCreate,
    db: Session = Depends(get_db),
    identity: security.AuthIdentity = Depends(security.get_current_identity),
):
    _require_student(identity)
    clean_name = payload.name.strip()
    if not clean_name:
        raise HTTPException(status_code=400, detail="Subject name is required.")

    existing = (
        db.query(models.PersonalSubject)
        .filter(
            models.PersonalSubject.institution_id == identity.institution_id,
            models.PersonalSubject.student_id == identity.id,
            models.PersonalSubject.name == clean_name,
        )
        .first()
    )
    if existing:
        raise HTTPException(status_code=409, detail="This subject is already in your personal tracker.")

    subj = models.PersonalSubject(
        institution_id=identity.institution_id,
        student_id=identity.id,
        name=clean_name,
        code=payload.code.strip() if payload.code else None,
        target_pct=payload.target_pct,
    )
    db.add(subj)
    db.commit()
    db.refresh(subj)
    return {
        "id": subj.id,
        "name": subj.name,
        "code": subj.code,
        "target_pct": subj.target_pct,
    }


@router.post("/subjects/import-branch")
def import_branch_subjects(
    db: Session = Depends(get_db),
    identity: security.AuthIdentity = Depends(security.get_current_identity),
):
    """One-click import of the student's registered branch/semester subjects."""
    _require_student(identity)
    student = (
        db.query(models.StudentModel)
        .filter(
            models.StudentModel.id == identity.id,
            models.StudentModel.institution_id == identity.institution_id,
        )
        .first()
    )
    if not student:
        raise HTTPException(status_code=404, detail="Student profile not found.")

    all_subjects = (
        db.query(models.Subject)
        .filter(models.Subject.institution_id == identity.institution_id)
        .all()
    )
    branch_subjects = []
    student_sem_tok = crud._normalize_semester_token(getattr(student, "semester", None))
    for s in all_subjects:
        if student.dep:
            if not (s.department and crud.departments_match(db, identity.institution_id, s.department, student.dep)):
                continue
            if student_sem_tok:
                subj_sem_tok = crud._normalize_semester_token(getattr(s, "semester", None))
                if not subj_sem_tok or subj_sem_tok != student_sem_tok:
                    continue
        branch_subjects.append(s)

    existing_names = {
        row[0].strip().lower()
        for row in db.query(models.PersonalSubject.name)
        .filter(
            models.PersonalSubject.institution_id == identity.institution_id,
            models.PersonalSubject.student_id == identity.id,
        )
        .all()
    }

    added = 0
    for s in branch_subjects:
        label = (s.name or s.code or "").strip()
        if not label or label.lower() in existing_names:
            continue
        db.add(
            models.PersonalSubject(
                institution_id=identity.institution_id,
                student_id=identity.id,
                name=label,
                code=(s.code or "").strip() or None,
                target_pct=75.0,
            )
        )
        existing_names.add(label.lower())
        added += 1

    db.commit()
    return {"added": added, "total_matched": len(branch_subjects)}


@router.delete("/subjects/{subject_id}")
def delete_personal_subject(
    subject_id: int,
    db: Session = Depends(get_db),
    identity: security.AuthIdentity = Depends(security.get_current_identity),
):
    _require_student(identity)
    subj = (
        db.query(models.PersonalSubject)
        .filter(
            models.PersonalSubject.id == subject_id,
            models.PersonalSubject.institution_id == identity.institution_id,
            models.PersonalSubject.student_id == identity.id,
        )
        .first()
    )
    if not subj:
        raise HTTPException(status_code=404, detail="Personal subject not found.")
    db.delete(subj)
    db.commit()
    return {"deleted": True, "id": subject_id}


@router.post("/mark")
def mark_personal_attendance(
    payload: PersonalMarkRequest,
    db: Session = Depends(get_db),
    identity: security.AuthIdentity = Depends(security.get_current_identity),
):
    _require_student(identity)
    target_date = _normalize_date(payload.date)
    clean_status = payload.status.strip().upper()
    if clean_status not in ("P", "A", "C", "CLEAR"):
        raise HTTPException(status_code=400, detail="Status must be P, A, C, or CLEAR.")

    subj = (
        db.query(models.PersonalSubject)
        .filter(
            models.PersonalSubject.id == payload.subject_id,
            models.PersonalSubject.institution_id == identity.institution_id,
            models.PersonalSubject.student_id == identity.id,
        )
        .first()
    )
    if not subj:
        raise HTTPException(status_code=404, detail="Personal subject not found.")

    existing = (
        db.query(models.PersonalAttendanceLog)
        .filter(
            models.PersonalAttendanceLog.student_id == identity.id,
            models.PersonalAttendanceLog.subject_id == subj.id,
            models.PersonalAttendanceLog.date == target_date,
        )
        .first()
    )

    if clean_status == "CLEAR" or (existing and existing.status == clean_status):
        if existing:
            db.delete(existing)
            db.commit()
        return {"subject_id": subj.id, "date": target_date, "status": None}

    if existing:
        existing.status = clean_status
        existing.note = payload.note
        existing.updated_at = datetime.utcnow()
    else:
        db.add(
            models.PersonalAttendanceLog(
                institution_id=identity.institution_id,
                student_id=identity.id,
                subject_id=subj.id,
                date=target_date,
                status=clean_status,
                note=payload.note,
            )
        )
    db.commit()
    return {"subject_id": subj.id, "date": target_date, "status": clean_status}


@router.get("/logs")
def list_personal_logs(
    subject_id: Optional[int] = Query(None),
    limit: int = Query(100, ge=1, le=500),
    db: Session = Depends(get_db),
    identity: security.AuthIdentity = Depends(security.get_current_identity),
):
    _require_student(identity)
    q = db.query(models.PersonalAttendanceLog).filter(
        models.PersonalAttendanceLog.institution_id == identity.institution_id,
        models.PersonalAttendanceLog.student_id == identity.id,
    )
    if subject_id is not None:
        q = q.filter(models.PersonalAttendanceLog.subject_id == subject_id)
    rows = q.order_by(models.PersonalAttendanceLog.date.desc(), models.PersonalAttendanceLog.id.desc()).limit(limit).all()
    return [
        {
            "id": r.id,
            "subject_id": r.subject_id,
            "date": r.date,
            "status": r.status,
            "note": r.note,
        }
        for r in rows
    ]
