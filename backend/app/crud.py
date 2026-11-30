import threading
import time as _time
from sqlalchemy import String, cast
from sqlalchemy.orm import Session
from sqlalchemy.sql import func
from datetime import datetime, timedelta, date, timezone

IST = timezone(timedelta(hours=5, minutes=30))
_attendance_lock = threading.RLock()
_dept_aliases_cache = {}
_DEPT_CACHE_TTL_SECONDS = 30.0
from typing import Optional
from . import models, schemas, security

# --- Audit Log ---
def create_audit_log(db: Session, log: schemas.AuditLogCreate, institution_id: Optional[int] = None):
    db_log = models.AuditLog(
        user_email=log.user_email,
        action=log.action,
        role=log.role,
        entity_type=log.entity_type,
        entity_id=str(log.entity_id) if log.entity_id is not None else None,
        previous_value=log.previous_value,
        new_value=log.new_value,
        reason=log.reason,
        ip_address=log.ip_address,
        institution_id=institution_id
    )
    db.add(db_log)
    db.commit()
    db.refresh(db_log)
    return db_log


def _write_audit_log_async(payload_dict: dict, institution_id: Optional[int]):
    """Persist audit log on an independent session so HTTP handlers do not wait on an extra commit."""
    from .database import SessionLocal
    session = SessionLocal()
    try:
        db_log = models.AuditLog(
            user_email=payload_dict["user_email"],
            action=payload_dict["action"],
            role=payload_dict.get("role"),
            entity_type=payload_dict.get("entity_type"),
            entity_id=payload_dict.get("entity_id"),
            previous_value=payload_dict.get("previous_value"),
            new_value=payload_dict.get("new_value"),
            reason=payload_dict.get("reason"),
            ip_address=payload_dict.get("ip_address"),
            institution_id=institution_id,
        )
        session.add(db_log)
        session.commit()
    except Exception:
        try:
            session.rollback()
        except Exception:
            pass
    finally:
        session.close()


def schedule_audit_log(background_tasks, log: schemas.AuditLogCreate, institution_id: Optional[int] = None, db: Optional[Session] = None):
    """Queue audit log persistence in BackgroundTasks (falls back to sync write if background_tasks is absent)."""
    if background_tasks is not None:
        payload_dict = {
            "user_email": log.user_email,
            "action": log.action,
            "role": log.role,
            "entity_type": log.entity_type,
            "entity_id": str(log.entity_id) if log.entity_id is not None else None,
            "previous_value": log.previous_value,
            "new_value": log.new_value,
            "reason": log.reason,
            "ip_address": log.ip_address,
        }
        background_tasks.add_task(_write_audit_log_async, payload_dict, institution_id)
    elif db is not None:
        create_audit_log(db=db, log=log, institution_id=institution_id)

# --- User (Admins/Teachers) ---
def get_user_by_email(db: Session, email: str, institution_id: Optional[int] = None):
    from app.repositories.user_repository import UserRepository
    return UserRepository.get_user_by_email(db=db, email=email, institution_id=institution_id)

def create_user(db: Session, user: schemas.UserCreate, institution_id: Optional[int] = None):
    hashed_password = security.get_password_hash(user.password)
    db_user = models.User(
        email=user.email,
        name=user.name,
        password_hash=hashed_password,
        role=user.role,
        institution_id=institution_id
    )
    db.add(db_user)
    db.commit()
    db.refresh(db_user)
    return db_user

# --- Student ---
def get_students(db: Session, skip: int = 0, limit: int = 100, institution_id: Optional[int] = None):
    from app.repositories.user_repository import UserRepository
    return UserRepository.get_students(db=db, skip=skip, limit=limit, institution_id=institution_id)

def get_student_by_id(db: Session, student_id: int, institution_id: Optional[int] = None):
    from app.repositories.user_repository import UserRepository
    return UserRepository.get_student_by_id(db=db, student_id=student_id, institution_id=institution_id)

def get_student_by_email(db: Session, email: str, institution_id: Optional[int] = None):
    from app.repositories.user_repository import UserRepository
    return UserRepository.get_student_by_email(db=db, email=email, institution_id=institution_id)


def update_student_password(db: Session, student_id: int, new_password_plain: str, institution_id: Optional[int] = None):
    query = db.query(models.StudentModel).filter(models.StudentModel.id == student_id)
    if institution_id is not None:
        query = query.filter(models.StudentModel.institution_id == institution_id)
    student = query.first()
    if student:
        student.password_hash = security.get_password_hash(new_password_plain)
        db.commit()
        db.refresh(student)
        return student
    return None

def get_all_user_details_for_recognition(db: Session, institution_id: Optional[int] = None):
    query = db.query(models.StudentModel)
    if institution_id is not None:
        query = query.filter(models.StudentModel.institution_id == institution_id)
    students = query.all()
    return {
        s.id: {
            "name": s.name,
            "roll": s.roll,
            "dep": s.dep,
            "course": s.course,
            "year": s.year,
            "semester": s.semester
        } for s in students
    }

def create_student(db: Session, student: schemas.StudentCreate, institution_id: Optional[int] = None):
    data = student.dict(exclude_none=True) if student.id is None else student.dict()
    if data.get("id") is None:
        data.pop("id", None)
    db_student = models.StudentModel(**data)
    db_student.institution_id = institution_id if institution_id is not None else 1
    if student.roll:
        db_student.password_hash = security.get_password_hash(student.roll.strip())
    db.add(db_student)
    db.commit()
    db.refresh(db_student)
    return db_student

def delete_student(db: Session, student_id: int, institution_id: Optional[int] = None):
    from sqlalchemy import or_
    query = db.query(models.StudentModel).filter(models.StudentModel.id == student_id)
    if institution_id is not None:
        query = query.filter(models.StudentModel.institution_id == institution_id)
    db_student = query.first()
    if db_student:
        target_inst_id = db_student.institution_id
        # Delete attendance logs strictly by student_id (never by roll, since different branches can share roll numbers)
        id_str = str(student_id)
        match_clauses = [
            models.AttendanceModel.id == id_str,
            models.AttendanceModel.id.like(f"{id_str}_%"),
        ]
        attn_query = db.query(models.AttendanceModel).filter(or_(*match_clauses))
        if target_inst_id is not None:
            attn_query = attn_query.filter(models.AttendanceModel.institution_id == target_inst_id)
        attn_query.delete(synchronize_session=False)
        for child_model, col_name in (
            (models.FaceEnrollmentSample, "student_id"),
            (models.ReEnrollmentRequest, "student_id"),
            (models.AttendanceIntervention, "student_id"),
            (models.LeaveRequest, "student_id"),
            (models.AttendanceDispute, "student_id"),
            (models.LowConfidenceReview, "candidate_student_id"),
        ):
            try:
                q = db.query(child_model).filter(getattr(child_model, col_name) == student_id)
                if target_inst_id is not None and hasattr(child_model, "institution_id"):
                    q = q.filter(child_model.institution_id == target_inst_id)
                q.delete(synchronize_session=False)
            except Exception:
                pass
        db.delete(db_student)
        db.commit()

        # Invalidate recognition and cached attendance telemetry for this institution
        try:
            from app.recognition_service import recognition_service
            from app import cache_service
            if target_inst_id is not None:
                recognition_service.invalidate_cache(target_inst_id)
                recognition_service.load_student_records(db, institution_id=target_inst_id)
                cache_service.cache_delete_pattern(f"stats:inst_{target_inst_id}")
                cache_service.cache_delete_pattern(f"sessions:inst_{target_inst_id}")
                cache_service.cache_delete_pattern(f"logs:inst_{target_inst_id}")
                cache_service.cache_delete_pattern(f"report:inst_{target_inst_id}")
        except Exception:
            pass

        return True
    return False

def _parse_attendance_sort_key(log):
    date_ord = 0
    raw_date = str(getattr(log, "date", "") or "").strip()
    for fmt in ("%d/%m/%Y", "%Y-%m-%d", "%d-%m-%Y"):
        try:
            date_ord = datetime.strptime(raw_date, fmt).date().toordinal()
            break
        except ValueError:
            continue

    time_sec = 0
    raw_time = str(getattr(log, "time", "") or "").strip()
    if raw_time.lower().startswith("period"):
        import re as _re
        m = _re.search(r"(\d+)", raw_time)
        if m:
            time_sec = (8 + int(m.group(1))) * 3600
    else:
        for fmt in ("%H:%M:%S", "%H:%M", "%I:%M:%S %p", "%I:%M %p"):
            try:
                parsed_t = datetime.strptime(raw_time, fmt)
                time_sec = parsed_t.hour * 3600 + parsed_t.minute * 60 + parsed_t.second
                break
            except ValueError:
                continue

    return (date_ord, time_sec, int(getattr(log, "record_id", 0) or 0))

# --- Attendance ---
def get_attendance_logs(
    db: Session, 
    date_str: Optional[str] = None, 
    department: Optional[str] = None, 
    departments: Optional[list] = None,
    attendance_status: Optional[str] = None, 
    skip: int = 0, 
    limit: int = 200,
    subject_ids: Optional[list] = None,
    institution_id: Optional[int] = None
):
    from sqlalchemy import or_, and_
    query = db.query(models.AttendanceModel)
    if institution_id is not None:
        query = query.filter(models.AttendanceModel.institution_id == institution_id)
    if date_str:
        query = query.filter(models.AttendanceModel.date == date_str)
    if department:
        query = query.filter(models.AttendanceModel.department == department)
    elif departments:
        query = query.filter(models.AttendanceModel.department.in_(departments))
    if attendance_status:
        query = query.filter(models.AttendanceModel.attendance == attendance_status)
    if subject_ids is not None:
        if departments:
            # Teacher view: match teacher's subjects OR null-subject records within teacher's department
            query = query.filter(
                or_(
                    models.AttendanceModel.subject_id.in_(subject_ids),
                    and_(
                        models.AttendanceModel.subject_id == None,
                        models.AttendanceModel.department.in_(departments)
                    )
                )
            )
        else:
            query = query.filter(
                or_(
                    models.AttendanceModel.subject_id.in_(subject_ids),
                    models.AttendanceModel.subject_id == None
                )
            )
    rows = query.order_by(models.AttendanceModel.record_id.desc()).all()

    # Exclude orphaned logs belonging to deleted students while retaining active students
    student_q = db.query(models.StudentModel.id, models.StudentModel.roll)
    if institution_id is not None:
        student_q = student_q.filter(models.StudentModel.institution_id == institution_id)
    active_students = student_q.all()
    active_ids = {str(s[0]) for s in active_students}
    active_rolls = {str(s[1]).strip().casefold() for s in active_students if s[1] and str(s[1]).strip()}

    filtered_rows = []
    for row in rows:
        raw_id = str(row.id or "").strip()
        base_id = raw_id.split("_", 1)[0]
        roll_cf = str(row.roll or "").strip().casefold()
        if raw_id in active_ids or base_id in active_ids or (roll_cf and roll_cf in active_rolls):
            filtered_rows.append(row)

    filtered_rows.sort(key=_parse_attendance_sort_key, reverse=True)
    return filtered_rows[skip:skip + limit]

def get_dashboard_stats(
    db: Session, 
    institution_id: Optional[int] = None,
    department: Optional[str] = None,
    departments: Optional[list] = None,
    subject_ids: Optional[list] = None
):
    from sqlalchemy import or_
    today_str = datetime.now(IST).strftime("%d/%m/%Y")
    today_dash = datetime.now(IST).strftime("%Y-%m-%d")
    
    student_query = db.query(models.StudentModel)
    attn_query = db.query(models.AttendanceModel)
    
    if institution_id is not None:
        if institution_id == 1:
            student_query = student_query.filter(
                or_(
                    models.StudentModel.institution_id == 1,
                    models.StudentModel.institution_id.is_(None)
                )
            )
            attn_query = attn_query.filter(
                or_(
                    models.AttendanceModel.institution_id == 1,
                    models.AttendanceModel.institution_id.is_(None)
                )
            )
        else:
            student_query = student_query.filter(models.StudentModel.institution_id == institution_id)
            attn_query = attn_query.filter(models.AttendanceModel.institution_id == institution_id)
        
    active_depts = []
    if department:
        active_depts.append(department)
    if departments:
        for d in departments:
            if d and d not in active_depts:
                active_depts.append(d)
                
    if active_depts:
        student_query = student_query.filter(models.StudentModel.dep.in_(active_depts))
        if subject_ids:
            attn_query = attn_query.filter(
                or_(
                    models.AttendanceModel.department.in_(active_depts),
                    models.AttendanceModel.subject_id.in_(subject_ids)
                )
            )
        else:
            attn_query = attn_query.filter(models.AttendanceModel.department.in_(active_depts))
    elif subject_ids:
        attn_query = attn_query.filter(models.AttendanceModel.subject_id.in_(subject_ids))
        
    total_students = student_query.count()
    
    today_logs_count = attn_query.filter(
        or_(
            models.AttendanceModel.date == today_str,
            models.AttendanceModel.date == today_dash
        )
    ).count()

    present_students = attn_query.filter(
        models.AttendanceModel.attendance.in_(("Present", "Late")),
        models.AttendanceModel.id.in_(student_query.with_entities(cast(models.StudentModel.id, String)))
    )
    today_present = present_students.filter(models.AttendanceModel.date.in_((today_str, today_dash)))
    total_present_today = today_present.with_entities(models.AttendanceModel.id).distinct().count()
    total_absent_today = total_students - total_present_today if today_logs_count else 0
    avg_rate = total_present_today * 100.0 / total_students if total_students else 0.0

    q = today_present.with_entities(
        models.AttendanceModel.department,
        func.count(func.distinct(models.AttendanceModel.id))
    )
    dept_counts = q.group_by(models.AttendanceModel.department).all()
    department_stats = {dept or "Unknown": count for dept, count in dept_counts}
    
    # Weekly trends
    weekly_trends = []
    for i in range(6, -1, -1):
        day = datetime.now(IST) - timedelta(days=i)
        day_str = day.strftime("%d/%m/%Y")
        day_dash_item = day.strftime("%Y-%m-%d")
        day_label = day.strftime("%a")
        
        count = present_students.filter(
            models.AttendanceModel.date.in_((day_str, day_dash_item))
        ).with_entities(models.AttendanceModel.id).distinct().count()

        weekly_trends.append({
            "date": day_str,
            "day": day_label,
            "present": count
        })
        
    return {
        "total_students": total_students,
        "total_present_today": total_present_today,
        "total_absent_today": total_absent_today,
        "average_attendance_rate": round(avg_rate, 2),
        "department_stats": department_stats,
        "weekly_trends": weekly_trends
    }

def mark_student_attendance(
    db: Session, 
    student_id: int, 
    name: str, 
    roll: str, 
    dep: str, 
    subject_id: Optional[int] = None,
    custom_date: Optional[str] = None,
    custom_time: Optional[str] = None,
    institution_id: Optional[int] = None,
    commit: bool = True
):
    """Delegates to canonical AttendanceService while maintaining 100% signature compatibility."""
    from app.services.attendance_service import AttendanceService
    return AttendanceService.mark_attendance(
        db=db,
        student_id=student_id,
        name=name,
        roll=roll,
        dep=dep,
        subject_id=subject_id,
        custom_date=custom_date,
        custom_time=custom_time,
        institution_id=institution_id,
        commit=commit
    )



def get_attendance_report(
    db: Session,
    start_date_str: Optional[str] = None,
    end_date_str: Optional[str] = None,
    department: Optional[str] = None,
    subject_id: Optional[int] = None,
    institution_id: Optional[int] = None
):
    from collections import defaultdict

    if subject_id is not None and not department:
        subj_q = db.query(models.Subject).filter(models.Subject.id == subject_id)
        if institution_id is not None:
            subj_q = subj_q.filter(models.Subject.institution_id == institution_id)
        subject = subj_q.first()
        if subject:
            department = subject.department

    def parse_date_str(d_str: Optional[str]) -> Optional[date]:
        if not d_str:
            return None
        s = str(d_str).strip()
        for fmt in ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y"):
            try:
                return datetime.strptime(s, fmt).date()
            except ValueError:
                pass
        return None

    start_date = parse_date_str(start_date_str)
    end_date = parse_date_str(end_date_str)

    dept_aliases = get_department_aliases(db, institution_id, department) if department else set()

    # Fetch non-cancelled attendance logs cleanly in a single query
    attendance_query = db.query(models.AttendanceModel).filter(
        models.AttendanceModel.attendance.in_(["Present", "Late", "Excused", "Absent"])
    )
    if institution_id is not None:
        attendance_query = attendance_query.filter(models.AttendanceModel.institution_id == institution_id)
    if subject_id is not None:
        attendance_query = attendance_query.filter(models.AttendanceModel.subject_id == subject_id)

    all_logs = attendance_query.all()

    system_dates = set()
    presents_dates_by_key = defaultdict(set)
    attended_statuses = {"Present", "Late", "Excused"}

    for log in all_logs:
        if subject_id is None and dept_aliases:
            if (log.department or "").strip().casefold() not in dept_aliases:
                continue
        log_date = parse_date_str(log.date)
        if not log_date:
            continue
        if start_date and log_date < start_date:
            continue
        if end_date and log_date > end_date:
            continue
        iso_key = log_date.isoformat()
        system_dates.add(iso_key)
        if log.attendance in attended_statuses:
            if log.roll:
                presents_dates_by_key[f"roll:{str(log.roll).strip().casefold()}"].add(iso_key)
            if log.id:
                raw_id = str(log.id).strip()
                presents_dates_by_key[f"id:{raw_id}"].add(iso_key)
                if "_" in raw_id:
                    presents_dates_by_key[f"id:{raw_id.split('_', 1)[0]}"].add(iso_key)

    total_working_days = len(system_dates)

    # Fetch active students matching department aliases accurately
    student_query = db.query(models.StudentModel)
    if institution_id is not None:
        student_query = student_query.filter(models.StudentModel.institution_id == institution_id)
    all_students = student_query.all()

    if dept_aliases:
        students = [s for s in all_students if (s.dep or "").strip().casefold() in dept_aliases]
        if not students and subject_id is not None:
            logged_ids = {
                str(log.id).strip().split("_", 1)[0]
                for log in all_logs
                if log.id and str(log.id).strip().split("_", 1)[0].isdigit()
            }
            if logged_ids:
                students = [s for s in all_students if str(s.id) in logged_ids]
    else:
        students = all_students

    student_reports = []
    for s in students:
        id_dates = presents_dates_by_key.get(f"id:{s.id}", set())
        roll_dates = (
            presents_dates_by_key.get(f"roll:{str(s.roll).strip().casefold()}", set())
            if s.roll
            else set()
        )
        present_days = len(id_dates | roll_dates)
        effective_total = max(total_working_days, present_days)
        raw_percentage = (present_days / effective_total * 100.0) if effective_total > 0 else 0.0
        percentage = min(100.0, max(0.0, round(raw_percentage, 2)))
        low_attendance = percentage < 75.0 and effective_total > 0

        student_reports.append({
            "id": s.id,
            "roll": s.roll,
            "name": s.name,
            "dep": s.dep,
            "email": s.email,
            "phone": s.phone,
            "present_days": present_days,
            "total_days": effective_total,
            "percentage": percentage,
            "low_attendance": low_attendance,
        })

    # Sort: low attendance shortage first, then percentage ascending, then name
    sorted_reports = sorted(
        student_reports,
        key=lambda x: (not x["low_attendance"], x["percentage"], (x["name"] or "").lower()),
    )

    return {
        "total_working_days": total_working_days,
        "students": sorted_reports,
    }


def get_system_settings(db: Session, institution_id: Optional[int] = None) -> models.SystemSettings:
    """
    Get system settings. Creates a default row if it does not exist.
    """
    from app.repositories.settings_repository import SettingsRepository
    return SettingsRepository.get_system_settings(db=db, institution_id=institution_id)


def get_system_settings_cached(db: Session, institution_id: Optional[int] = None):
    """Return read-only 20s-cached system settings snapshot for hot attendance endpoints."""
    from app.repositories.settings_repository import SettingsRepository
    return SettingsRepository.get_system_settings_readonly(db=db, institution_id=institution_id)

def update_system_settings(db: Session, update_data: schemas.SystemSettingsUpdate, institution_id: Optional[int] = None) -> models.SystemSettings:
    """
    Updates the system settings row.
    """
    from app.repositories.settings_repository import SettingsRepository
    return SettingsRepository.update_system_settings(db=db, settings_in=update_data, institution_id=institution_id)


def _normalize_semester_token(raw_sem: Optional[str]) -> str:
    s = (raw_sem or "").strip().casefold()
    if not s or s in ("all", "all semesters"):
        return ""
    import re as _re
    m = _re.search(r"(\d+)", s)
    return m.group(1) if m else s


def create_subject(db: Session, subject: schemas.SubjectCreate, institution_id: Optional[int] = None) -> models.Subject:
    clean_sem = (getattr(subject, "semester", None) or "").strip() or None
    db_subject = models.Subject(
        name=subject.name,
        code=subject.code,
        department=subject.department,
        semester=clean_sem,
        teacher_id=subject.teacher_id,
        institution_id=institution_id
    )
    db.add(db_subject)
    db.commit()
    db.refresh(db_subject)
    if subject.teacher_id and institution_id is not None:
        assign_teacher_to_subject(db, institution_id, subject.teacher_id, db_subject)
    return db_subject


def assign_teacher_to_subject(
    db: Session,
    institution_id: int,
    teacher_id: int,
    subject: models.Subject,
) -> models.TeacherSubjectAssignment:
    existing = db.query(models.TeacherSubjectAssignment).filter(
        models.TeacherSubjectAssignment.institution_id == institution_id,
        models.TeacherSubjectAssignment.teacher_id == teacher_id,
        models.TeacherSubjectAssignment.subject_id == subject.id,
    ).first()
    if existing:
        return existing
    mapping = models.TeacherSubjectAssignment(
        institution_id=institution_id,
        teacher_id=teacher_id,
        subject_id=subject.id,
        branch=subject.department,
        semester=subject.semester,
    )
    db.add(mapping)
    if not subject.teacher_id:
        subject.teacher_id = teacher_id
    db.commit()
    db.refresh(mapping)
    return mapping

def _get_institution_department_pairs(db: Session, institution_id: int):
    """Return cached (name, code) branch pairs scoped by DB engine & institution for 30s."""
    try:
        bind_id = id(db.get_bind())
    except Exception:
        bind_id = 0
    cache_key = (bind_id, institution_id)
    now = _time.monotonic()
    entry = _dept_aliases_cache.get(cache_key)
    if entry and entry[1] > now:
        return entry[0]
    branches = db.query(models.Department.name, models.Department.code).filter_by(
        institution_id=institution_id
    ).all()
    _dept_aliases_cache[cache_key] = (branches, now + _DEPT_CACHE_TTL_SECONDS)
    return branches


def get_department_aliases(db: Session, institution_id: Optional[int], value: Optional[str]) -> set:
    """Return normalized casefolded aliases (name and code) for a branch/department value."""
    norm = (value or "").strip().casefold()
    if not norm:
        return set()
    aliases = {norm}
    if institution_id is not None:
        branches = _get_institution_department_pairs(db, institution_id)
        for b_name, b_code in branches:
            pair = [a.strip().casefold() for a in (b_name, b_code) if a and a.strip()]
            if norm in pair:
                aliases.update(pair)
    return aliases


def departments_match(
    db: Session,
    institution_id: Optional[int],
    dept_a: Optional[str],
    dept_b: Optional[str],
) -> bool:
    """True when two branch/department strings match directly or via Department name/code alias."""
    norm_a = (dept_a or "").strip().casefold()
    norm_b = (dept_b or "").strip().casefold()
    if not norm_a or not norm_b:
        return False
    if norm_a == norm_b:
        return True
    return bool(get_department_aliases(db, institution_id, norm_a) & get_department_aliases(db, institution_id, norm_b))


def validate_department(db, institution_id, value):
    from fastapi import HTTPException
    branches = db.query(models.Department.name, models.Department.code).filter_by(institution_id=institution_id).all()
    if branches and not any((value or "").strip().casefold() == alias.strip().casefold()
                            for branch in branches for alias in branch if alias):
        raise HTTPException(422, "Choose a registered branch from this institution.")


def get_teacher_substitute_subject_ids(
    db: Session,
    user: models.User,
    target_date: Optional[str] = None,
) -> set:
    from .period_utils import normalize_date_str
    norm_target = normalize_date_str(target_date) if target_date else None
    inst_id = user.institution_id
    sub_ids = set()

    cal_q = db.query(models.CalendarEvent).filter(
        models.CalendarEvent.event_type.in_(["TEACHER_SUBSTITUTION", "SUBSTITUTE_CLASS"]),
        models.CalendarEvent.status == "ACTIVE",
        models.CalendarEvent.substitute_teacher_id == user.id,
        models.CalendarEvent.subject_id.isnot(None),
    )
    if inst_id is not None:
        cal_q = cal_q.filter(models.CalendarEvent.institution_id == inst_id)
    for ev in cal_q.all():
        if norm_target is None or normalize_date_str(ev.start_date) == norm_target:
            sub_ids.add(ev.subject_id)

    assign_q = db.query(models.SubstituteAssignment).filter(
        models.SubstituteAssignment.is_active == True,
        models.SubstituteAssignment.substitute_email == user.email,
        models.SubstituteAssignment.subject_id.isnot(None),
    )
    if inst_id is not None:
        assign_q = assign_q.filter(models.SubstituteAssignment.institution_id == inst_id)
    for sa in assign_q.all():
        if norm_target is None or normalize_date_str(sa.date_str) == norm_target:
            sub_ids.add(sa.subject_id)

    return sub_ids


def get_teacher_accessible_subjects(
    db: Session,
    user: models.User,
    target_date: Optional[str] = None,
) -> list:
    inst_id = user.institution_id
    owned = get_subjects(db, teacher_id=user.id, institution_id=inst_id)
    mapped_ids = {
        row.subject_id
        for row in db.query(models.TeacherSubjectAssignment.subject_id).filter(
            models.TeacherSubjectAssignment.institution_id == inst_id,
            models.TeacherSubjectAssignment.teacher_id == user.id,
        ).all()
    }
    sub_ids = get_teacher_substitute_subject_ids(db, user, target_date=target_date)
    extra_ids = (mapped_ids | sub_ids) - {s.id for s in owned}
    if not extra_ids:
        return owned
    all_inst_subjects = get_subjects(db, institution_id=inst_id)
    return owned + [s for s in all_inst_subjects if s.id in extra_ids]


def teacher_can_access_subject(
    db: Session,
    user: models.User,
    subject: Optional[models.Subject],
    target_date: Optional[str] = None,
) -> bool:
    if not subject:
        return False
    if user.role in ("admin", "hod"):
        return user.institution_id is None or subject.institution_id == user.institution_id
    if user.institution_id is not None and subject.institution_id != user.institution_id:
        return False
    if subject.teacher_id == user.id:
        return True
    has_mapping = db.query(models.TeacherSubjectAssignment.id).filter(
        models.TeacherSubjectAssignment.institution_id == subject.institution_id,
        models.TeacherSubjectAssignment.teacher_id == user.id,
        models.TeacherSubjectAssignment.subject_id == subject.id,
    ).first()
    if has_mapping:
        return True
    return subject.id in get_teacher_substitute_subject_ids(db, user, target_date=target_date)


def get_subjects(
    db: Session,
    department: str = None,
    teacher_id: int = None,
    institution_id: Optional[int] = None,
    semester: str = None,
):
    query = db.query(models.Subject)
    if institution_id is not None:
        query = query.filter(models.Subject.institution_id == institution_id)
    if teacher_id:
        query = query.filter(models.Subject.teacher_id == teacher_id)
    subjects = query.all()
    if department:
        subjects = [
            s for s in subjects
            if departments_match(db, institution_id, s.department, department)
        ]
    sem_tok = _normalize_semester_token(semester)
    if sem_tok:
        subjects = [
            s for s in subjects
            if not (s.semester or "").strip() or _normalize_semester_token(s.semester) == sem_tok
        ]
    return subjects

def create_schedule(db: Session, schedule: schemas.ScheduleCreate, institution_id: Optional[int] = None) -> models.Schedule:
    slot_type = (getattr(schedule, "slot_type", None) or "class").strip().lower()
    if slot_type not in ("class", "recess"):
        slot_type = "class"
    title = (getattr(schedule, "title", None) or "").strip() or None
    subject_id = None if slot_type == "recess" else schedule.subject_id
    db_schedule = models.Schedule(
        subject_id=subject_id,
        day_of_week=schedule.day_of_week,
        start_time=schedule.start_time,
        end_time=schedule.end_time,
        slot_type=slot_type,
        title=title or ("Recess / Break" if slot_type == "recess" else None),
        institution_id=institution_id
    )
    db.add(db_schedule)
    db.commit()
    db.refresh(db_schedule)
    return db_schedule


def update_schedule(
    db: Session,
    db_schedule: models.Schedule,
    payload: schemas.ScheduleUpdate,
) -> models.Schedule:
    data = payload.model_dump(exclude_unset=True)
    if "slot_type" in data and data["slot_type"] is not None:
        st = data["slot_type"].strip().lower()
        data["slot_type"] = st if st in ("class", "recess") else "class"
    for field in ("subject_id", "day_of_week", "start_time", "end_time", "slot_type", "title"):
        if field in data:
            setattr(db_schedule, field, data[field])
    if (db_schedule.slot_type or "class") == "recess":
        db_schedule.subject_id = None
        db_schedule.title = (db_schedule.title or "").strip() or "Recess / Break"
    db.add(db_schedule)
    db.commit()
    db.refresh(db_schedule)
    return db_schedule


def delete_schedule(db: Session, db_schedule: models.Schedule) -> None:
    db.delete(db_schedule)
    db.commit()


def get_schedules(db: Session, institution_id: Optional[int] = None):
    query = db.query(models.Schedule)
    if institution_id is not None:
        query = query.filter(models.Schedule.institution_id == institution_id)
    return query.all()

# --- Feedback ---
def create_feedback(db: Session, feedback: schemas.FeedbackCreate, user_email: str, role: str, user_id: Optional[int] = None, institution_id: Optional[int] = None):
    db_feedback = models.Feedback(
        user_id=user_id,
        user_email=user_email,
        role=role,
        type=feedback.type,
        message=feedback.message,
        rating=feedback.rating,
        institution_id=institution_id
    )
    db.add(db_feedback)
    db.commit()
    db.refresh(db_feedback)
    
    # Create audit log so it shows up in real-time logs
    create_audit_log(
        db,
        log=schemas.AuditLogCreate(
            user_email=user_email,
            action=f"Submitted Feedback (ID: {user_id}, {feedback.type.upper()}, Rating: {feedback.rating}/5): {feedback.message}"
        ),
        institution_id=institution_id
    )
    return db_feedback

# --- Leave Management ---
def create_leave_request(db: Session, leave_request: schemas.LeaveRequestCreate, institution_id: int):
    db_leave = models.LeaveRequest(**leave_request.dict(), institution_id=institution_id)
    db.add(db_leave)
    db.commit()
    db.refresh(db_leave)
    return db_leave

def get_all_leave_requests(db: Session, institution_id: int):
    return db.query(models.LeaveRequest).filter(models.LeaveRequest.institution_id == institution_id).all()

def get_leave_requests_by_student(db: Session, student_id: int):
    # In a real multi-tenant app, you'd also filter by institution_id
    return db.query(models.LeaveRequest).filter(models.LeaveRequest.student_id == student_id).all()

def update_leave_request_status(db: Session, leave_request_id: int, status: str):
    db_leave = db.query(models.LeaveRequest).filter(models.LeaveRequest.id == leave_request_id).first()
    if db_leave:
        db_leave.status = status
        db.commit()
        db.refresh(db_leave)
    return db_leave

def update_attendance_status(
    db: Session,
    student_id: Optional[int],
    date_str: str,
    time_str: str,
    status: str,
    subject_id: Optional[int] = None,
    institution_id: Optional[int] = None,
    record_id: Optional[int] = None,
    remarks: Optional[str] = None,
):
    from .period_utils import resolve_period_name, generate_session_key

    existing = None
    if record_id is not None:
        rec_q = db.query(models.AttendanceModel).filter(
            models.AttendanceModel.record_id == record_id
        )
        if institution_id is not None:
            rec_q = rec_q.filter(models.AttendanceModel.institution_id == institution_id)
        existing = rec_q.first()
        if not existing:
            raise ValueError("Attendance record not found")
    else:
        if student_id is None:
            raise ValueError("student_id or record_id is required")
        base_q = db.query(models.AttendanceModel).filter(
            models.AttendanceModel.id == str(student_id),
            models.AttendanceModel.date == date_str,
        )
        if institution_id is not None:
            base_q = base_q.filter(models.AttendanceModel.institution_id == institution_id)
        if subject_id is not None:
            base_q = base_q.filter(models.AttendanceModel.subject_id == subject_id)
        else:
            base_q = base_q.filter(models.AttendanceModel.subject_id == None)

        candidates = base_q.all()
        existing = next((c for c in candidates if (c.time or "") == time_str), None)
        if not existing and candidates:
            target_period = resolve_period_name(time_str)
            existing = next(
                (c for c in candidates if resolve_period_name(c.time or "") == target_period),
                None,
            )

    if status == "Absent":
        if existing:
            db.delete(existing)
            db.commit()
        return None

    if existing:
        existing.attendance = status
        existing.verification_method = "MANUAL_STAFF"
        if remarks is not None:
            existing.fallback_reason = remarks
        db.commit()
        db.refresh(existing)
        return existing

    if student_id is None:
        raise ValueError("Student not found")

    student_q = db.query(models.StudentModel).filter(
        models.StudentModel.id == student_id
    )
    if institution_id is not None:
        student_q = student_q.filter(models.StudentModel.institution_id == institution_id)
    student = student_q.first()
    if not student:
        raise ValueError("Student not found")

    p_name = resolve_period_name(time_str)
    s_key = generate_session_key(institution_id, str(student_id), date_str, p_name, subject_id)
    db_attendance = models.AttendanceModel(
        id=str(student_id),
        roll=student.roll,
        name=student.name,
        department=student.dep,
        time=time_str,
        date=date_str,
        attendance=status,
        subject_id=subject_id,
        institution_id=institution_id,
        verification_method="MANUAL_STAFF",
        fallback_reason=remarks,
        session_key=s_key,
    )
    db.add(db_attendance)
    db.commit()
    db.refresh(db_attendance)
    return db_attendance

