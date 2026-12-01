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
        "semester": getattr(sub, "semester", None) if sub else None,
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
    subject.name = (subject.name or "").strip()
    subject.code = (subject.code or "").strip()
    if not subject.name or not subject.code:
        raise HTTPException(status_code=400, detail="Subject name and code are required.")
    # Case-insensitive check if subject code already exists within that institution
    from sqlalchemy import func as _sql_func
    existing = db.query(models.Subject).filter(
        _sql_func.lower(models.Subject.code) == subject.code.lower(),
        models.Subject.institution_id == current_user.institution_id
    ).first()
    if existing:
        raise HTTPException(
            status_code=400,
            detail=f"Subject code '{subject.code}' is already registered ({existing.name})."
        )
    return crud.create_subject(db, subject, institution_id=current_user.institution_id)

@router.get("/subjects", response_model=List[schemas.SubjectResponse])
def read_subjects(
    branch: Optional[str] = None,
    semester: Optional[str] = None,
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
            if branch:
                db_subjects = [s for s in db_subjects if crud.departments_match(db, institution_id, s.department, branch)]
            sem_tok = crud._normalize_semester_token(semester)
            if sem_tok:
                db_subjects = [
                    s for s in db_subjects
                    if not (getattr(s, "semester", None) or "").strip()
                    or crud._normalize_semester_token(s.semester) == sem_tok
                ]
        else:  # admin
            db_subjects = crud.get_subjects(
                db,
                department=branch,
                institution_id=institution_id,
                semester=semester,
            )

    all_teachers = {
        u.id: u.name
        for u in db.query(models.User.id, models.User.name).filter(
            models.User.institution_id == institution_id,
            models.User.role.in_(["teacher", "admin"]),
        ).all()
    }
    tsa_rows = db.query(models.TeacherSubjectAssignment).filter(
        models.TeacherSubjectAssignment.institution_id == institution_id
    ).all()
    tsa_by_sub = {}
    for row in tsa_rows:
        tsa_by_sub.setdefault(row.subject_id, []).append({
            "teacher_id": row.teacher_id,
            "teacher_name": all_teachers.get(row.teacher_id, f"Teacher #{row.teacher_id}"),
        })

    res = []
    student_sem_tok = crud._normalize_semester_token(getattr(student, "semester", None)) if role == "student" and student else ""
    for s in db_subjects:
        if role == "student":
            if student.dep and (not s.department or not crud.departments_match(db, institution_id, s.department, student.dep)):
                continue
            subj_sem_tok = crud._normalize_semester_token(getattr(s, "semester", None))
            if student_sem_tok and subj_sem_tok and subj_sem_tok != student_sem_tok:
                continue
            if student_sem_tok and not subj_sem_tok:
                continue
        assigned_list = list(tsa_by_sub.get(s.id, []))
        if s.teacher_id and not any(a["teacher_id"] == s.teacher_id for a in assigned_list):
            assigned_list.insert(0, {
                "teacher_id": s.teacher_id,
                "teacher_name": all_teachers.get(s.teacher_id, "Assigned Teacher"),
            })
        teacher_name = ", ".join(a["teacher_name"] for a in assigned_list) if assigned_list else "Not Assigned"
        res.append({
            "id": s.id,
            "name": s.name,
            "code": s.code,
            "department": s.department,
            "semester": getattr(s, "semester", None),
            "teacher_id": s.teacher_id,
            "teacher_name": teacher_name,
            "assigned_teachers": assigned_list,
        })
    return res


@router.post("/teachers/assign-subjects")
def assign_subjects_to_teacher(
    payload: schemas.TeacherSubjectAssignRequest,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(security.get_current_user),
):
    """Assign one or more branch+semester subjects to a teacher (Admins only)."""
    if current_user.role != "admin":
        raise HTTPException(status_code=403, detail="Only administrators can assign subjects to teachers.")
    teacher = db.query(models.User).filter(
        models.User.id == payload.teacher_id,
        models.User.institution_id == current_user.institution_id,
    ).first()
    if not teacher:
        raise HTTPException(status_code=404, detail="Teacher not found in your institution.")
    assigned = []
    for sub_id in payload.subject_ids:
        sub = db.query(models.Subject).filter(
            models.Subject.id == sub_id,
            models.Subject.institution_id == current_user.institution_id,
        ).first()
        if not sub:
            continue
        other_mapping = db.query(models.TeacherSubjectAssignment).filter(
            models.TeacherSubjectAssignment.institution_id == current_user.institution_id,
            models.TeacherSubjectAssignment.subject_id == sub.id,
            models.TeacherSubjectAssignment.teacher_id != teacher.id,
        ).first()
        other_teacher_id = None
        if other_mapping:
            other_teacher_id = other_mapping.teacher_id
        elif sub.teacher_id and sub.teacher_id != teacher.id:
            other_teacher_id = sub.teacher_id
        if other_teacher_id is not None:
            other_user = db.query(models.User).filter(models.User.id == other_teacher_id).first()
            other_name = other_user.name if other_user else f"Teacher #{other_teacher_id}"
            raise HTTPException(
                status_code=400,
                detail=f"{sub.name} ({sub.code}) is already assigned to {other_name}. Unassign it first before assigning to another teacher.",
            )
        crud.assign_teacher_to_subject(db, current_user.institution_id, teacher.id, sub)
        assigned.append(sub.id)
    return {"status": "ok", "teacher_id": teacher.id, "assigned_subject_ids": assigned}


@router.delete("/teachers/{teacher_id}/assign-subjects/{subject_id}")
def unassign_subject_from_teacher(
    teacher_id: int,
    subject_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(security.get_current_user),
):
    """Remove a subject assignment from a teacher (Admins only)."""
    if current_user.role != "admin":
        raise HTTPException(status_code=403, detail="Only administrators can unassign subjects.")
    db.query(models.TeacherSubjectAssignment).filter(
        models.TeacherSubjectAssignment.institution_id == current_user.institution_id,
        models.TeacherSubjectAssignment.teacher_id == teacher_id,
        models.TeacherSubjectAssignment.subject_id == subject_id,
    ).delete(synchronize_session=False)
    sub = db.query(models.Subject).filter(
        models.Subject.id == subject_id,
        models.Subject.institution_id == current_user.institution_id,
        models.Subject.teacher_id == teacher_id,
    ).first()
    if sub:
        next_mapping = db.query(models.TeacherSubjectAssignment).filter(
            models.TeacherSubjectAssignment.institution_id == current_user.institution_id,
            models.TeacherSubjectAssignment.subject_id == subject_id,
        ).first()
        sub.teacher_id = next_mapping.teacher_id if next_mapping else None
    db.commit()
    return {"status": "removed", "teacher_id": teacher_id, "subject_id": subject_id}


@router.delete("/subjects/{subject_id}")
def delete_subject(
    subject_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(security.get_current_user),
):
    """Delete a subject and unlink its schedules/assignments safely (Admins only)."""
    if current_user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only administrators can delete subjects.",
        )
    subject = db.query(models.Subject).filter(
        models.Subject.id == subject_id,
        models.Subject.institution_id == current_user.institution_id,
    ).first()
    if not subject:
        raise HTTPException(status_code=404, detail="Subject not found.")

    db.query(models.TeacherSubjectAssignment).filter(
        models.TeacherSubjectAssignment.institution_id == current_user.institution_id,
        models.TeacherSubjectAssignment.subject_id == subject_id,
    ).delete(synchronize_session=False)
    db.query(models.Schedule).filter(
        models.Schedule.institution_id == current_user.institution_id,
        models.Schedule.subject_id == subject_id,
    ).delete(synchronize_session=False)
    db.query(models.AttendanceModel).filter(
        models.AttendanceModel.institution_id == current_user.institution_id,
        models.AttendanceModel.subject_id == subject_id,
    ).update({"subject_id": None}, synchronize_session=False)
    for model_cls in (models.LowConfidenceReview, models.AttendanceDispute, models.SubstituteAssignment):
        try:
            db.query(model_cls).filter(
                model_cls.institution_id == current_user.institution_id,
                model_cls.subject_id == subject_id,
            ).update({"subject_id": None}, synchronize_session=False)
        except Exception:
            pass
    db.delete(subject)
    db.commit()
    return {"status": "deleted", "id": subject_id}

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
    dup_slot = db.query(models.Schedule).filter(
        models.Schedule.institution_id == current_user.institution_id,
        models.Schedule.day_of_week == cleaned["day_of_week"],
        models.Schedule.start_time == cleaned["start_time"],
        models.Schedule.end_time == cleaned["end_time"],
        models.Schedule.slot_type == cleaned["slot_type"],
        models.Schedule.subject_id == cleaned["subject_id"],
    ).first()
    if dup_slot:
        raise HTTPException(status_code=400, detail="This timetable slot already exists.")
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
    student_sem_tok = ""
    if role == "student":
        st_rec = db.query(models.StudentModel).filter(
            models.StudentModel.email == identity.email,
            models.StudentModel.institution_id == identity.institution_id,
        ).first()
        if st_rec:
            student_sem_tok = crud._normalize_semester_token(getattr(st_rec, "semester", None))
            if not dep_aliases and st_rec.dep:
                dep_aliases = _student_department_aliases(db, identity.institution_id, st_rec.dep)
    res = []
    for sc in schedules:
        item = _serialize_schedule(db, sc, identity.institution_id)
        if role == "student" and item["slot_type"] != "recess":
            if dep_aliases:
                item_dep = (item.get("department") or "").strip().casefold()
                if not item_dep or item_dep not in dep_aliases:
                    continue
            if student_sem_tok:
                item_sem_tok = crud._normalize_semester_token(item.get("semester"))
                if not item_sem_tok or item_sem_tok != student_sem_tok:
                    continue
        res.append(item)
    res.sort(key=lambda r: (DAY_ORDER.get(r["day_of_week"], 99), r["start_time"], r["end_time"]))
    return res
