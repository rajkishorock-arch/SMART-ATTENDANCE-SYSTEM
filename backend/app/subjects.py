from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from typing import List, Optional, Dict

from . import crud, schemas, models, security
from .database import get_db

router = APIRouter()

VALID_DAYS = ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")
DAY_ORDER: Dict[str, int] = {d: i for i, d in enumerate(VALID_DAYS)}


def _normalize_day_of_week(raw_day: str) -> str:
    cleaned = (raw_day or "").strip().lower()
    for d in VALID_DAYS:
        if d.lower() == cleaned or d[:3].lower() == cleaned:
            return d
    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail=f"Invalid day_of_week '{raw_day}'. Choose Monday through Sunday.",
    )


def _normalize_time_24h(raw_time: str, label: str) -> str:
    t_clean = (raw_time or "").strip()
    if not t_clean:
        raise HTTPException(status_code=400, detail=f"{label} is required.")
    for fmt in ("%H:%M", "%H:%M:%S", "%I:%M %p", "%I:%M:%S %p"):
        try:
            return datetime.strptime(t_clean, fmt).strftime("%H:%M")
        except ValueError:
            continue
    raise HTTPException(status_code=400, detail=f"Invalid {label} '{raw_time}'. Expected HH:MM.")


def _serialize_schedule(db: Session, sc: models.Schedule, institution_id: int) -> dict:
    slot_type = (getattr(sc, "slot_type", None) or ("recess" if sc.subject_id is None else "class")).strip().lower()
    sub = None
    teacher = None
    if sc.subject_id is not None:
        sub = db.query(models.Subject).filter(
            models.Subject.id == sc.subject_id,
            models.Subject.institution_id == institution_id,
        ).first()
        if sub and sub.teacher_id:
            teacher = db.query(models.User).filter(models.User.id == sub.teacher_id).first()
    title = (getattr(sc, "title", None) or "").strip() or None
    if slot_type == "recess":
        subj_name = title or "Recess / Break"
        subj_code = "RECESS"
    else:
        subj_name = sub.name if sub else "Unknown"
        subj_code = sub.code if sub else "Unknown"
    return {
        "id": sc.id,
        "subject_id": sc.subject_id,
        "day_of_week": sc.day_of_week,
        "start_time": sc.start_time,
        "end_time": sc.end_time,
        "slot_type": slot_type,
        "title": title,
        "subject_name": subj_name,
        "subject_code": subj_code,
        "teacher_name": teacher.name if teacher else None,
        "department": sub.department if sub else None,
    }


def _student_department_aliases(db: Session, institution_id: int, raw_dep: Optional[str]) -> set:
    dep_norm = (raw_dep or "").strip().casefold()
    if not dep_norm:
        return set()
    aliases = {dep_norm}
    branches = db.query(models.Department).filter(models.Department.institution_id == institution_id).all()
    for br in branches:
        b_name = (br.name or "").strip().casefold()
        b_code = (br.code or "").strip().casefold()
        if dep_norm in (b_name, b_code):
            if b_name:
                aliases.add(b_name)
            if b_code:
                aliases.add(b_code)
    return aliases

@router.post("/subjects", response_model=schemas.SubjectResponse, status_code=status.HTTP_201_CREATED)
def create_new_subject(
    subject: schemas.SubjectCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(security.get_current_user)
):
    """
    Create a new subject (Admins only).
    """
    if current_user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only administrators can register new subjects."
        )
    crud.validate_department(db, current_user.institution_id, subject.department)
    # Check if subject code already exists within that institution
    existing = db.query(models.Subject).filter(
        models.Subject.code == subject.code,
        models.Subject.institution_id == current_user.institution_id
    ).first()
    if existing:
        raise HTTPException(
            status_code=400,
            detail="Subject code already registered."
        )
    return crud.create_subject(db, subject, institution_id=current_user.institution_id)

@router.get("/subjects", response_model=List[schemas.SubjectResponse])
def read_subjects(
    db: Session = Depends(get_db),
    token: str = Depends(security.oauth2_scheme)
):
    """
    Fetch subjects. 
    If logged in as student, fetches subjects matching their department.
    If logged in as teacher, fetches subjects mapped to their user ID.
    If admin, fetches all subjects.
    """
    from jose import jwt, JWTError
    from .core import config
    
    try:
        payload = jwt.decode(token, config.JWT_SECRET_KEY, algorithms=[config.ALGORITHM])
        email: str = payload.get("sub")
        role: str = payload.get("role")
        institution_id: Optional[int] = payload.get("institution_id")
    except JWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Could not validate credentials"
        )
        
    db_subjects = []
    if role == "student":
        student = db.query(models.StudentModel).filter(
            models.StudentModel.email == email,
            models.StudentModel.institution_id == institution_id
        ).first()
        if not student:
            raise HTTPException(status_code=404, detail="Student record not found.")
        db_subjects = crud.get_subjects(db, institution_id=institution_id)
    else:
        user = db.query(models.User).filter(
            models.User.email == email,
            models.User.institution_id == institution_id
        ).first()
        if not user:
            raise HTTPException(status_code=404, detail="User record not found.")
        if user.role == "teacher":
            from datetime import datetime, timezone, timedelta
            today_str = datetime.now(timezone(timedelta(hours=5, minutes=30))).strftime("%d/%m/%Y")
            db_subjects = crud.get_teacher_accessible_subjects(db, user, target_date=today_str)
        else:  # admin
            db_subjects = crud.get_subjects(db, institution_id=institution_id)
            
    res = []
    for s in db_subjects:
        if role == "student" and student.dep and (not s.department or not crud.departments_match(db, institution_id, s.department, student.dep)):
            continue
        teacher_name = "Not Assigned"
        if s.teacher_id:
            teacher = db.query(models.User).filter(
                models.User.id == s.teacher_id,
                models.User.institution_id == institution_id
            ).first()
            if teacher:
                teacher_name = teacher.name
        res.append({
            "id": s.id,
            "name": s.name,
            "code": s.code,
            "department": s.department,
            "teacher_id": s.teacher_id,
            "teacher_name": teacher_name
        })
    return res

def _validate_schedule_inputs(
    db: Session,
    institution_id: int,
    slot_type_raw: Optional[str],
    day_raw: str,
    start_raw: str,
    end_raw: str,
    subject_id: Optional[int],
    title_raw: Optional[str],
) -> dict:
    slot_type = (slot_type_raw or "class").strip().lower()
    if slot_type not in ("class", "recess"):
        raise HTTPException(status_code=400, detail="slot_type must be 'class' or 'recess'.")
    norm_day = _normalize_day_of_week(day_raw)
    norm_start = _normalize_time_24h(start_raw, "start_time")
    norm_end = _normalize_time_24h(end_raw, "end_time")
    if norm_start >= norm_end:
        raise HTTPException(status_code=400, detail="End time must be after start time.")
    clean_title = (title_raw or "").strip() or None
    if slot_type == "recess":
        return {
            "slot_type": "recess",
            "subject_id": None,
            "day_of_week": norm_day,
            "start_time": norm_start,
            "end_time": norm_end,
            "title": clean_title or "Recess / Break",
        }
    if not subject_id:
        raise HTTPException(status_code=400, detail="Please select a subject for a class schedule.")
    subject = db.query(models.Subject).filter(
        models.Subject.id == subject_id,
        models.Subject.institution_id == institution_id,
    ).first()
    if not subject:
        raise HTTPException(status_code=400, detail="Invalid subject ID for your institution.")
    return {
        "slot_type": "class",
        "subject_id": subject.id,
        "day_of_week": norm_day,
        "start_time": norm_start,
        "end_time": norm_end,
        "title": clean_title,
    }


@router.post("/schedules", response_model=schemas.ScheduleResponse, status_code=status.HTTP_201_CREATED)
def create_new_schedule(
    schedule: schemas.ScheduleCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(security.get_current_user)
):
    """
    Register a weekly timetable slot (Class or Recess/Break, Monday-Sunday) (Admins only).
    """
    if current_user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only administrators can manage timetables."
        )
    cleaned = _validate_schedule_inputs(
        db,
        current_user.institution_id,
        schedule.slot_type,
        schedule.day_of_week,
        schedule.start_time,
        schedule.end_time,
        schedule.subject_id,
        schedule.title,
    )
    created = crud.create_schedule(db, schemas.ScheduleCreate(**cleaned), institution_id=current_user.institution_id)
    return _serialize_schedule(db, created, current_user.institution_id)


@router.put("/schedules/{schedule_id}", response_model=schemas.ScheduleResponse)
def update_existing_schedule(
    schedule_id: int,
    schedule: schemas.ScheduleUpdate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(security.get_current_user),
):
    """Update an existing timetable slot (Admins only)."""
    if current_user.role != "admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only administrators can manage timetables.")
    db_sc = db.query(models.Schedule).filter(
        models.Schedule.id == schedule_id,
        models.Schedule.institution_id == current_user.institution_id,
    ).first()
    if not db_sc:
        raise HTTPException(status_code=404, detail="Schedule slot not found.")
    cleaned = _validate_schedule_inputs(
        db,
        current_user.institution_id,
        schedule.slot_type if schedule.slot_type is not None else (db_sc.slot_type or "class"),
        schedule.day_of_week if schedule.day_of_week is not None else db_sc.day_of_week,
        schedule.start_time if schedule.start_time is not None else db_sc.start_time,
        schedule.end_time if schedule.end_time is not None else db_sc.end_time,
        db_sc.subject_id if schedule.subject_id is None else schedule.subject_id,
        schedule.title if schedule.title is not None else db_sc.title,
    )
    updated = crud.update_schedule(db, db_sc, schemas.ScheduleUpdate(**cleaned))
    return _serialize_schedule(db, updated, current_user.institution_id)


@router.delete("/schedules/{schedule_id}")
def remove_schedule(
    schedule_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(security.get_current_user),
):
    """Delete a timetable slot (Admins only)."""
    if current_user.role != "admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only administrators can manage timetables.")
    db_sc = db.query(models.Schedule).filter(
        models.Schedule.id == schedule_id,
        models.Schedule.institution_id == current_user.institution_id,
    ).first()
    if not db_sc:
        raise HTTPException(status_code=404, detail="Schedule slot not found.")
    crud.delete_schedule(db, db_sc)
    return {"status": "deleted", "id": schedule_id}


@router.get("/schedules", response_model=List[schemas.ScheduleResponse])
def read_schedules(
    db: Session = Depends(get_db),
    identity: security.AuthIdentity = Depends(security.get_current_identity)
):
    """
    Fetch weekly timetable schedules (Admins, Teachers, and Students).
    Students see class schedules for their department plus campus Recess/Break slots.
    """
    role = (identity.role or "").strip().lower()
    if role not in ("admin", "teacher", "hod", "student"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Scheduling views not authorized for this account."
        )
    schedules = crud.get_schedules(db, institution_id=identity.institution_id)
    dep_aliases = _student_department_aliases(db, identity.institution_id, identity.department) if role == "student" else set()
    res = []
    for sc in schedules:
        item = _serialize_schedule(db, sc, identity.institution_id)
        if role == "student" and item["slot_type"] != "recess" and dep_aliases:
            item_dep = (item.get("department") or "").strip().casefold()
            if item_dep and item_dep not in dep_aliases:
                continue
        res.append(item)
    res.sort(key=lambda r: (DAY_ORDER.get(r["day_of_week"], 99), r["start_time"], r["end_time"]))
    return res
