from fastapi import APIRouter, Depends, HTTPException, status, Request, BackgroundTasks
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.orm import Session
from sqlalchemy import func
from jose import JWTError, jwt
from pydantic import BaseModel, EmailStr
from datetime import datetime, timedelta
from collections import defaultdict

from . import crud, schemas, security, models, security_utils, cache_service
from .database import get_db
from .core import config

router = APIRouter()

import time
from typing import Dict, Optional

# Dictionary to store active user heartbeats
# Key: email (str), Value: {"role": role, "last_seen": timestamp}
active_sessions: Dict[str, dict] = {}

def record_active_user(email: str, role: str):
    active_sessions[email] = {
        "role": role,
        "last_seen": time.time()
    }

MAX_LOGIN_ATTEMPTS = 8
LOGIN_WINDOW_SECONDS = 300
MAX_IP_LOGIN_ATTEMPTS = 30
IP_LOGIN_WINDOW_SECONDS = 60


def _check_rate_limit(rate_key: str, client_ip: Optional[str] = None):
    if client_ip:
        # B. Per client IP check (30 attempts / 60 seconds)
        ip_attempts = cache_service.rate_limit_get_attempts(f"auth:ip:{client_ip}", ttl=IP_LOGIN_WINDOW_SECONDS)
        if ip_attempts >= MAX_IP_LOGIN_ATTEMPTS:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many login attempts from this IP address. Please try again later.",
            )

        # A. Per username + client IP check (8 attempts / 300 seconds)
        user_ip_key = f"auth:user_ip:{rate_key}:{client_ip}"
        user_ip_attempts = cache_service.rate_limit_get_attempts(user_ip_key, ttl=LOGIN_WINDOW_SECONDS)
        if user_ip_attempts >= MAX_LOGIN_ATTEMPTS:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many login attempts. Please try again later.",
            )
    else:
        attempts = cache_service.rate_limit_get_attempts(rate_key, ttl=LOGIN_WINDOW_SECONDS)
        if attempts >= MAX_LOGIN_ATTEMPTS:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many login attempts. Please try again later.",
            )


def _record_failed_login(rate_key: str, client_ip: Optional[str] = None):
    cache_service.rate_limit_record_attempt(rate_key, ttl=LOGIN_WINDOW_SECONDS)
    if client_ip:
        user_ip_key = f"auth:user_ip:{rate_key}:{client_ip}"
        cache_service.rate_limit_record_attempt(user_ip_key, ttl=LOGIN_WINDOW_SECONDS)
        cache_service.rate_limit_record_attempt(f"auth:ip:{client_ip}", ttl=IP_LOGIN_WINDOW_SECONDS)


def _reset_login_attempts(rate_key: str, client_ip: Optional[str] = None):
    cache_service.rate_limit_reset(rate_key)
    if client_ip:
        user_ip_key = f"auth:user_ip:{rate_key}:{client_ip}"
        cache_service.rate_limit_reset(user_ip_key)


def _resolve_institution_by_code(db: Session, raw_code: str) -> Optional[models.Institution]:
    """Resolve an institution by slug, master key (case-insensitive), or name."""
    cleaned = (raw_code or "").strip()
    lowered = cleaned.lower()
    if not lowered:
        return None
    inst = db.query(models.Institution).filter(
        (func.lower(models.Institution.slug) == lowered) |
        (func.lower(models.Institution.master_key) == lowered)
    ).first()
    if not inst:
        inst = db.query(models.Institution).filter(
            func.lower(models.Institution.name) == lowered
        ).first()
    return inst


def _verify_student_password(db: Session, student: models.StudentModel, raw_password: str) -> bool:
    """Verify student password hash or legacy roll-number fallback and persist initial hash."""
    if not student.password_hash:
        if config.ALLOW_ROLL_PASSWORD and student.roll and raw_password == student.roll:
            student.password_hash = security.get_password_hash(raw_password)
            db.commit()
            return True
        return False
    return bool(security.verify_password(raw_password, student.password_hash))


def _build_user_session_payload(
    db: Session,
    user: models.User,
    effective_inst_id: int,
    inst_name: str,
    inst_slug: str,
) -> dict:
    """Build canonical User session profile including details/assigned subject."""
    subject = db.query(models.Subject).filter(models.Subject.teacher_id == user.id).first()
    return {
        "id": user.id,
        "role": user.role,
        "email": user.email,
        "name": user.name,
        "institution_id": effective_inst_id,
        "institution_name": inst_name,
        "institution_slug": inst_slug,
        "profile_pic": getattr(user, "profile_pic", None),
        "department": getattr(user, "department", None),
        "phone": getattr(user, "phone", None),
        "bio": getattr(user, "bio", None),
        "details": {
            "id": user.id,
            "role": user.role,
            "phone": getattr(user, "phone", None),
            "bio": getattr(user, "bio", None),
            "profile_pic": getattr(user, "profile_pic", None),
            "department": getattr(user, "department", None),
            "institution_name": inst_name,
            "institution_slug": inst_slug,
            "subject_name": subject.name if subject else None,
            "subject_code": subject.code if subject else None,
            "subject_department": subject.department if subject else None,
        },
    }


def _issue_user_login_response(
    db: Session,
    user: models.User,
    raw_password: str,
    rate_key: str,
    client_ip: Optional[str] = None,
    preloaded_inst: Optional[models.Institution] = None,
) -> dict:
    """Upgrade legacy password hash if needed and build User JWT login response."""
    if security.needs_rehash(user.password_hash):
        try:
            user.password_hash = security.get_password_hash(raw_password)
            db.commit()
        except Exception:
            db.rollback()

    _reset_login_attempts(rate_key, client_ip=client_ip)
    record_active_user(user.email, user.role)
    access_token = security.create_access_token(
        data={"sub": user.email, "role": user.role, "institution_id": user.institution_id}
    )
    inst = preloaded_inst if (preloaded_inst and preloaded_inst.id == user.institution_id) else db.query(models.Institution).filter(models.Institution.id == user.institution_id).first()
    inst_name = inst.name if inst else "Smart Attendance System"
    inst_slug = inst.slug if inst else "default"
    user_info = _build_user_session_payload(db, user, user.institution_id, inst_name, inst_slug)
    return {"access_token": access_token, "token_type": "bearer", "user": user_info}


def _issue_student_login_response(
    db: Session,
    student: models.StudentModel,
    raw_password: str,
    rate_key: str,
    client_ip: Optional[str] = None,
    preloaded_inst: Optional[models.Institution] = None,
) -> dict:
    """Upgrade legacy password hash if needed and build Student JWT login response."""
    if student.password_hash and security.needs_rehash(student.password_hash):
        try:
            student.password_hash = security.get_password_hash(raw_password)
            db.commit()
        except Exception:
            db.rollback()

    _reset_login_attempts(rate_key, client_ip=client_ip)
    record_active_user(student.email, "student")
    access_token = security.create_access_token(
        data={"sub": student.email, "role": "student", "institution_id": student.institution_id}
    )
    inst = preloaded_inst if (preloaded_inst and preloaded_inst.id == student.institution_id) else db.query(models.Institution).filter(models.Institution.id == student.institution_id).first()
    inst_name = inst.name if inst else "Smart Attendance System"
    inst_slug = inst.slug if inst else "default"
    student_info = {
        "role": "student",
        "email": student.email,
        "name": student.name,
        "institution_id": student.institution_id,
        "institution_name": inst_name,
        "institution_slug": inst_slug,
        "profile_pic": getattr(student, "profile_pic", None),
        "phone": getattr(student, "phone", None),
        "bio": getattr(student, "bio", None),
        "details": {
            "id": student.id,
            "roll": student.roll,
            "dep": student.dep,
            "course": student.course,
            "year": student.year,
            "semester": student.semester,
            "gender": student.gender,
            "dob": student.dob,
            "phone": student.phone,
            "address": student.address,
            "teacher": student.teacher,
            "photo": student.photo,
            "profile_pic": getattr(student, "profile_pic", None),
            "bio": getattr(student, "bio", None),
            "institution_name": inst_name,
            "institution_slug": inst_slug,
            "face_enrolled_at": student.face_enrolled_at.isoformat() if student.face_enrolled_at else None
        }
    }
    return {"access_token": access_token, "token_type": "bearer", "user": student_info}


def _find_non_default_user_match(
    db: Session,
    clean_username: str,
    raw_password: str,
) -> tuple[list[models.User], list[models.User]]:
    """Find active staff/admin users matching email across non-default active institutions."""
    candidates = (
        db.query(models.User)
        .join(models.Institution, models.User.institution_id == models.Institution.id)
        .filter(
            func.lower(models.User.email) == clean_username,
            models.User.is_active == True,
            models.Institution.is_active == True,
            models.User.institution_id != 1,
        )
        .all()
    )
    matched = [u for u in candidates if security.verify_password(raw_password, u.password_hash)]
    return candidates, matched


def _find_non_default_student_match(
    db: Session,
    clean_username: str,
    raw_password: str,
) -> tuple[list[models.StudentModel], list[models.StudentModel]]:
    """Find students matching email across non-default active institutions."""
    if "@" not in clean_username:
        return [], []
    candidates = (
        db.query(models.StudentModel)
        .join(models.Institution, models.StudentModel.institution_id == models.Institution.id)
        .filter(
            func.lower(models.StudentModel.email) == clean_username,
            models.Institution.is_active == True,
            models.StudentModel.institution_id != 1,
        )
        .all()
    )
    matched = [s for s in candidates if _verify_student_password(db, s, raw_password)]
    return candidates, matched


@router.post("/token", response_model=schemas.Token)
def login_for_access_token(
    request: Request,
    db: Session = Depends(get_db),
    form_data: OAuth2PasswordRequestForm = Depends()
):
    from sqlalchemy import or_

    rate_key = form_data.username.strip().lower()
    client_ip = security_utils.get_client_ip(request, config.TRUST_PROXY_HEADERS)
    user_ip_key = f"auth:user_ip:{rate_key}:{client_ip}"
    system_owner_email = (config.SYSTEM_OWNER_EMAIL or "").strip().lower()

    try:
        with cache_service.rate_limit_user_lock(user_ip_key):
            _check_rate_limit(rate_key, client_ip=client_ip)

            raw_tenant_slug = request.headers.get("X-Tenant-Slug", "default")
            tenant_slug = (raw_tenant_slug or "").strip().lower()
            is_explicit_tenant = bool(tenant_slug and tenant_slug != "default")

            if is_explicit_tenant:
                inst = _resolve_institution_by_code(db, raw_tenant_slug)
                if not inst:
                    raise HTTPException(
                        status_code=status.HTTP_404_NOT_FOUND,
                        detail=f"Institution with code '{tenant_slug}' does not exist. Please check your institution code."
                    )
                if not inst.is_active:
                    raise HTTPException(
                        status_code=status.HTTP_403_FORBIDDEN,
                        detail=f"Institution '{inst.name}' is currently inactive."
                    )
                institution_id = inst.id
            else:
                inst = None
                institution_id = 1

            # For Default/System institution (id==1):
            # - ADMIN logins are restricted to System Owner only
            # - TEACHERS and STUDENTS of this institution CAN login normally
            _is_default_inst = (institution_id == 1)

            # 2. Try Admin/Teacher Login (Strictly Scoped to institution_id)
            clean_username = form_data.username.strip().lower()
            user = db.query(models.User).filter(
                func.lower(models.User.email) == clean_username,
                models.User.institution_id == institution_id,
            ).first()

            if user:
                if not user.is_active:
                    if security.verify_password(form_data.password, user.password_hash):
                        raise HTTPException(
                            status_code=status.HTTP_403_FORBIDDEN,
                            detail="Your account is pending administrator approval. Please wait for an admin to approve your access."
                        )
                    _record_failed_login(rate_key, client_ip=client_ip)
                    raise HTTPException(
                        status_code=status.HTTP_401_UNAUTHORIZED,
                        detail="Incorrect email or password",
                        headers={"WWW-Authenticate": "Bearer"},
                    )

                is_restricted_default_admin = (
                    _is_default_inst
                    and user.role in ("admin",)
                    and user.email.strip().lower() != system_owner_email
                )

                if not is_restricted_default_admin and security.verify_password(form_data.password, user.password_hash):
                    return _issue_user_login_response(
                        db, user, form_data.password, rate_key, client_ip=client_ip, preloaded_inst=inst
                    )

                # When no explicit tenant code was supplied, fall back to a matching active tenant account
                # (handles newly registered institution admins leaving Institution Code blank).
                if not is_explicit_tenant:
                    _, matched_users = _find_non_default_user_match(db, clean_username, form_data.password)
                    if len(matched_users) == 1:
                        return _issue_user_login_response(
                            db, matched_users[0], form_data.password, rate_key, client_ip=client_ip
                        )
                    if len(matched_users) > 1:
                        raise HTTPException(
                            status_code=status.HTTP_401_UNAUTHORIZED,
                            detail="Multiple institutions match this email. Please enter your Institution Code to sign in.",
                            headers={"WWW-Authenticate": "Bearer"},
                        )

                if is_restricted_default_admin:
                    raise HTTPException(
                        status_code=status.HTTP_403_FORBIDDEN,
                        detail="Default Institution admin access is restricted to the System Owner only."
                    )

                _record_failed_login(rate_key, client_ip=client_ip)
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Incorrect email or password",
                    headers={"WWW-Authenticate": "Bearer"},
                )

            # 3. Try Student Login (Strictly Scoped to institution_id)
            student_lookup_filters = [
                func.lower(models.StudentModel.email) == clean_username,
                func.lower(models.StudentModel.roll) == clean_username,
            ]
            if clean_username.isdigit():
                student_lookup_filters.append(models.StudentModel.id == int(clean_username))
            student = db.query(models.StudentModel).filter(
                models.StudentModel.institution_id == institution_id,
                or_(*student_lookup_filters),
            ).first()

            if student:
                if _verify_student_password(db, student, form_data.password):
                    return _issue_student_login_response(
                        db, student, form_data.password, rate_key, client_ip=client_ip, preloaded_inst=inst
                    )

                if not is_explicit_tenant:
                    _, matched_students = _find_non_default_student_match(db, clean_username, form_data.password)
                    if len(matched_students) == 1:
                        return _issue_student_login_response(
                            db, matched_students[0], form_data.password, rate_key, client_ip=client_ip
                        )

                _record_failed_login(rate_key, client_ip=client_ip)
                if not student.password_hash:
                    raise HTTPException(
                        status_code=status.HTTP_401_UNAUTHORIZED,
                        detail="Your student password is not set yet. Check your email for the 'Set Your Password' link, or click 'Forgot password?' to receive one.",
                        headers={"WWW-Authenticate": "Bearer"},
                    )
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Incorrect email or password",
                    headers={"WWW-Authenticate": "Bearer"},
                )

            # 4. When no explicit Institution Code was provided, auto-resolve active tenant accounts by email
            if not is_explicit_tenant:
                candidate_users, matched_users = _find_non_default_user_match(db, clean_username, form_data.password)
                if len(matched_users) == 1:
                    return _issue_user_login_response(
                        db, matched_users[0], form_data.password, rate_key, client_ip=client_ip
                    )
                if len(matched_users) > 1:
                    raise HTTPException(
                        status_code=status.HTTP_401_UNAUTHORIZED,
                        detail="Multiple institutions match this email. Please enter your Institution Code to sign in.",
                        headers={"WWW-Authenticate": "Bearer"},
                    )
                if candidate_users:
                    _record_failed_login(rate_key, client_ip=client_ip)
                    raise HTTPException(
                        status_code=status.HTTP_401_UNAUTHORIZED,
                        detail="Incorrect email or password",
                        headers={"WWW-Authenticate": "Bearer"},
                    )

                candidate_students, matched_students = _find_non_default_student_match(
                    db, clean_username, form_data.password
                )
                if len(matched_students) == 1:
                    return _issue_student_login_response(
                        db, matched_students[0], form_data.password, rate_key, client_ip=client_ip
                    )
                if len(matched_students) > 1:
                    raise HTTPException(
                        status_code=status.HTTP_401_UNAUTHORIZED,
                        detail="Multiple institutions match this email. Please enter your Institution Code to sign in.",
                        headers={"WWW-Authenticate": "Bearer"},
                    )
                if candidate_students:
                    _record_failed_login(rate_key, client_ip=client_ip)
                    raise HTTPException(
                        status_code=status.HTTP_401_UNAUTHORIZED,
                        detail="Incorrect email or password",
                        headers={"WWW-Authenticate": "Bearer"},
                    )

            # Neither User nor Student found in this institution
            _record_failed_login(rate_key, client_ip=client_ip)
            if is_explicit_tenant:
                inst_label = inst.name if inst else tenant_slug
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail=f"Account '{clean_username}' is not registered under institution '{inst_label}'. Please verify your institution code or register an account.",
                    headers={"WWW-Authenticate": "Bearer"},
                )
            else:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Incorrect email, roll number, or password.",
                    headers={"WWW-Authenticate": "Bearer"},
                )
    except cache_service.LockAcquisitionError as err:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=str(err) or "Account login is currently processing another request. Please try again.",
        )




@router.get("/me")
def get_current_session_info(db: Session = Depends(get_db), token: str = Depends(security.oauth2_scheme)):
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = jwt.decode(token, config.JWT_SECRET_KEY, algorithms=[config.ALGORITHM])
        email: str = payload.get("sub")
        role: str = payload.get("role")
        institution_id: Optional[int] = payload.get("institution_id")
        if email is None or not role:
            raise credentials_exception
        record_active_user(email, role)
    except JWTError:
        raise credentials_exception

    if role == "student":
        student = crud.get_student_by_email(db, email=email, institution_id=institution_id)
        if not student:
            student = db.query(models.StudentModel).filter(
                func.lower(models.StudentModel.email) == email.strip().lower()
            ).first()
        if not student:
            raise credentials_exception

        effective_inst_id = student.institution_id or institution_id or 1
        inst = db.query(models.Institution).filter(models.Institution.id == effective_inst_id).first()
        inst_name = inst.name if inst else "Smart Attendance System"
        inst_slug = inst.slug if inst else "default"

        return {
            "role": "student",
            "email": student.email,
            "name": student.name,
            "institution_id": effective_inst_id,
            "institution_name": inst_name,
            "institution_slug": inst_slug,
            "profile_pic": getattr(student, "profile_pic", None),
            "phone": getattr(student, "phone", None),
            "bio": getattr(student, "bio", None),
            "details": {
                "id": student.id,
                "roll": student.roll,
                "dep": student.dep,
                "course": student.course,
                "year": student.year,
                "semester": student.semester,
                "gender": student.gender,
                "dob": student.dob,
                "phone": student.phone,
                "address": student.address,
                "teacher": student.teacher,
                "photo": student.photo,
                "profile_pic": getattr(student, "profile_pic", None),
                "bio": getattr(student, "bio", None),
                "institution_name": inst_name,
                "institution_slug": inst_slug,
                "face_enrolled_at": student.face_enrolled_at.isoformat() if student.face_enrolled_at else None
            }
        }

    if role == "parent":
        jwt_student_id = payload.get("student_id")
        if jwt_student_id is None:
            raise credentials_exception
        parent = db.query(models.ParentAccount).filter(
            models.ParentAccount.email == email,
            models.ParentAccount.institution_id == institution_id,
            models.ParentAccount.student_id == jwt_student_id,
        ).first()
        if not parent:
            raise credentials_exception
        student = db.query(models.StudentModel).filter(
            models.StudentModel.id == parent.student_id,
        ).first()
        effective_inst_id = parent.institution_id or (student.institution_id if student else None) or 1
        inst = db.query(models.Institution).filter(models.Institution.id == effective_inst_id).first()
        inst_name = inst.name if inst else "Smart Attendance System"
        inst_slug = inst.slug if inst else "default"
        return {
            "role": "parent",
            "email": parent.email,
            "name": parent.name,
            "institution_id": effective_inst_id,
            "institution_name": inst_name,
            "institution_slug": inst_slug,
            "details": {
                "id": parent.id,
                "student_id": parent.student_id,
                "student_name": student.name if student else None,
                "student_roll": student.roll if student else None,
                "phone": parent.phone,
                "institution_name": inst_name,
                "institution_slug": inst_slug,
            }
        }

    user = crud.get_user_by_email(db, email=email, institution_id=institution_id)
    if not user:
        user = db.query(models.User).filter(
            func.lower(models.User.email) == email.strip().lower(),
            models.User.is_active == True
        ).first()
    if not user or not user.is_active or user.role != role:
        raise credentials_exception

    effective_inst_id = user.institution_id or institution_id or 1
    inst = db.query(models.Institution).filter(models.Institution.id == effective_inst_id).first()
    inst_name = inst.name if inst else "Smart Attendance System"
    inst_slug = inst.slug if inst else "default"

    return _build_user_session_payload(db, user, effective_inst_id, inst_name, inst_slug)


@router.post("/heartbeat", status_code=status.HTTP_200_OK)
def user_heartbeat(
    user_info: dict = Depends(get_current_session_info)
):
    """
    Register a heartbeat ping from the logged-in user to mark them active.
    """
    record_active_user(user_info["email"], user_info["role"])
    return {"status": "ok"}


@router.api_route("/active-users", methods=["GET", "POST"])
def get_active_users_count(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(security.get_current_user)
):
    """
    Get the counts of active users by role. Only accessible to Admins.
    """
    if current_user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only administrators can view active users."
        )
        
    # Clean up stale sessions (older than 90 seconds, i.e., 1.5 minutes)
    now = time.time()
    stale_keys = [k for k, v in active_sessions.items() if now - v["last_seen"] > 90]
    for k in stale_keys:
        active_sessions.pop(k, None)
        
    # Compute counts
    total = 0
    students_count = 0
    teachers_count = 0
    admins_count = 0
    
    for email, session in active_sessions.items():
        total += 1
        role = session["role"]
        if role == "student":
            students_count += 1
        elif role == "teacher":
            teachers_count += 1
        elif role == "admin":
            admins_count += 1
            
    return {
        "total_active": total,
        "students": students_count,
        "teachers": teachers_count,
        "admins": admins_count
    }


def _ensure_email_unique_across_roles(db: Session, institution_id: int, email_clean: str) -> None:
    """Reject registration if an email is already bound to any role (admin/teacher/student/parent)."""
    existing_user = db.query(models.User).filter(
        func.lower(models.User.email) == email_clean
    ).first()
    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"This email is already registered as a {existing_user.role}. One email cannot be used for multiple accounts."
        )

    existing_student = db.query(models.StudentModel).filter(
        models.StudentModel.institution_id == institution_id,
        func.lower(models.StudentModel.email) == email_clean
    ).first()
    if existing_student:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This email is already registered as a student under this institution."
        )

    existing_parent = db.query(models.ParentAccount).filter(
        models.ParentAccount.institution_id == institution_id,
        func.lower(models.ParentAccount.email) == email_clean
    ).first()
    if existing_parent:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This email is already registered as a parent under this institution."
        )


def _normalize_sem_token(val: str) -> str:
    import re
    raw = (val or "").strip().lower()
    m = re.search(r"(\d+)", raw)
    return m.group(1) if m else raw


def _compute_next_roll(existing_rolls: list[str]) -> str:
    max_num = 0
    for r in existing_rolls:
        s = (r or "").strip()
        if s.isdigit():
            max_num = max(max_num, int(s))
    return str(max_num + 1)


@router.get("/check-student-roll")
def check_student_roll_availability(
    institution_code: str,
    dep: str,
    semester: str,
    roll: str = "",
    db: Session = Depends(get_db),
):
    """Public pre-check for student signup: verifies (institution, branch, semester, roll) uniqueness."""
    inst = _resolve_institution_by_code(db, institution_code)
    if not inst:
        return {
            "institution_found": False,
            "available": False,
            "enrolled_count": 0,
            "next_available_roll": "1",
            "message": "Invalid Institution Code.",
        }

    dep_clean = (dep or "").strip().lower()
    sem_tok = _normalize_sem_token(semester)
    roll_clean = (roll or "").strip().lower()

    branch_students = (
        db.query(models.StudentModel)
        .filter(
            models.StudentModel.institution_id == inst.id,
            func.lower(func.trim(models.StudentModel.dep)) == dep_clean,
        )
        .all()
    )
    scoped_students = [
        s for s in branch_students if _normalize_sem_token(s.semester or "") == sem_tok
    ]
    existing_rolls = [s.roll or "" for s in scoped_students]
    next_roll = _compute_next_roll(existing_rolls)

    if not roll_clean:
        return {
            "institution_found": True,
            "available": True,
            "enrolled_count": len(scoped_students),
            "next_available_roll": next_roll,
            "message": f"{len(scoped_students)} student(s) in {dep.strip()} ({semester.strip()}). Suggested Roll: {next_roll}",
        }

    taken = any((r or "").strip().lower() == roll_clean for r in existing_rolls)
    if taken:
        return {
            "institution_found": True,
            "available": False,
            "enrolled_count": len(scoped_students),
            "next_available_roll": next_roll,
            "message": f"Roll '{roll.strip()}' is already registered in {dep.strip()} ({semester.strip()}). Next available: {next_roll}",
        }

    return {
        "institution_found": True,
        "available": True,
        "enrolled_count": len(scoped_students),
        "next_available_roll": next_roll,
        "message": f"Roll '{roll.strip()}' is available in {dep.strip()} ({semester.strip()}).",
    }


@router.post("/register/student", status_code=status.HTTP_201_CREATED)
def register_student_self(
    payload: schemas.StudentPublicRegister,
    db: Session = Depends(get_db)
):
    # Resolve institution by slug, master_key, or name
    inst = _resolve_institution_by_code(db, payload.institution_code)
    
    if not inst:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid Institution Code or Slug! Please check the code provided by your college."
        )

    dep_val = (payload.dep or "").strip()
    sem_val = (payload.semester or "").strip()
    roll_val = (payload.roll or "").strip()
    if not dep_val or not sem_val or not roll_val:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Branch, Semester, and Roll Number are all required."
        )
        
    # Check if email already registered across any role
    email_clean = payload.email.strip().lower()
    _ensure_email_unique_across_roles(db, inst.id, email_clean)
        
    # Check composite uniqueness: (institution_id, dep, semester, roll)
    dep_clean = dep_val.lower()
    sem_tok = _normalize_sem_token(sem_val)
    roll_clean = roll_val.lower()
    branch_students = db.query(models.StudentModel).filter(
        models.StudentModel.institution_id == inst.id,
        func.lower(func.trim(models.StudentModel.dep)) == dep_clean,
    ).all()
    scoped_students = [
        s for s in branch_students if _normalize_sem_token(s.semester or "") == sem_tok
    ]
    existing_student_roll = next(
        (s for s in scoped_students if (s.roll or "").strip().lower() == roll_clean),
        None,
    )
    
    if existing_student_roll:
        next_roll = _compute_next_roll([s.roll or "" for s in scoped_students])
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Roll Number '{roll_val}' is already registered in {dep_val} ({sem_val}). Next available roll: {next_roll}."
        )
        
    hashed_pw = security.get_password_hash(payload.password)
    db_student = models.StudentModel(
        institution_id=inst.id,
        name=payload.name.strip(),
        email=email_clean,
        roll=payload.roll.strip(),
        password_hash=hashed_pw,
        dep=payload.dep.strip(),
        course=payload.course.strip(),
        year=payload.year.strip(),
        semester=payload.semester.strip(),
        gender=payload.gender,
        dob=payload.dob,
        phone=payload.phone,
        address=payload.address,
        parent_name=payload.parent_name,
        parent_email=payload.parent_email,
        parent_phone=payload.parent_phone
    )
    
    db.add(db_student)
    db.commit()
    db.refresh(db_student)
    
    # Audit log
    crud.create_audit_log(
        db,
        log=schemas.AuditLogCreate(
            user_email=email_clean,
            action=f"Student registered themselves under institution '{inst.name}'"
        ),
        institution_id=inst.id
    )
    
    return {"message": "Registration successful! You can now log in.", "student_id": db_student.id}


@router.post("/register/teacher", status_code=status.HTTP_201_CREATED)
def register_teacher_self(
    payload: schemas.TeacherPublicRegister,
    db: Session = Depends(get_db)
):
    # Resolve institution by slug, master_key, or name
    inst = _resolve_institution_by_code(db, payload.institution_code)
    
    if not inst:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid Institution Code or Slug! Please check the code provided by your college."
        )
        
    # Check if email already registered across any role
    email_clean = payload.email.strip().lower()
    _ensure_email_unique_across_roles(db, inst.id, email_clean)
        
    hashed_pw = security.get_password_hash(payload.password)
    db_user = models.User(
        institution_id=inst.id,
        name=payload.name.strip(),
        email=email_clean,
        password_hash=hashed_pw,
        role="teacher",
        department=payload.department.strip(),
        is_active=False
    )
    
    db.add(db_user)
    db.commit()
    db.refresh(db_user)
    
    # Audit log
    crud.create_audit_log(
        db,
        log=schemas.AuditLogCreate(
            user_email=email_clean,
            action=f"Teacher registered themselves under institution '{inst.name}' (pending admin approval)"
        ),
        institution_id=inst.id
    )
    
    return {
        "message": "Registration submitted! Your teacher account is pending administrator approval.",
        "user_id": db_user.id,
        "pending_approval": True,
    }


@router.post("/register/institution", status_code=status.HTTP_201_CREATED)
def register_institution_public(
    payload: schemas.InstitutionCreate,
    background_tasks: BackgroundTasks,
    request: Request,
    db: Session = Depends(get_db)
):
    """
    Public self-serve registration for schools, colleges, and corporate organizations.
    Generates a dedicated multi-tenant institution, master key, default departments,
    system settings, and assigns the primary Administrator account.
    """
    import re
    import secrets
    import string

    # 1. Clean and validate institution name
    inst_name = payload.name.strip()
    if len(inst_name) < 3:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Institution Name must be at least 3 characters long."
        )

    # 2. Clean and validate slug (subdomain identifier)
    raw_slug = payload.slug.strip().lower() if payload.slug else inst_name.lower()
    slug_clean = re.sub(r'[^a-z0-9_-]', '-', raw_slug).strip('-')
    if len(slug_clean) < 2:
        slug_clean = f"inst-{secrets.token_hex(3)}"

    # 3. Check for uniqueness of slug (reserve 'default' for system default institution)
    if slug_clean == "default":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The identifier 'default' is reserved. Please choose a unique Institution Code."
        )
    existing_slug = db.query(models.Institution).filter(func.lower(models.Institution.slug) == slug_clean).first()
    if existing_slug:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"The institution identifier '{slug_clean}' is already in use. Please choose a different slug or code."
        )

    # 4. Check for uniqueness of institution name
    existing_name = db.query(models.Institution).filter(
        func.lower(models.Institution.name) == inst_name.lower()
    ).first()
    if existing_name:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"An institution named '{inst_name}' is already registered."
        )

    # 5. Validate Admin Credentials
    admin_name_clean = payload.admin_name.strip()
    if len(admin_name_clean) < 2:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please provide a valid Administrator Full Name."
        )

    admin_email_clean = str(payload.admin_email).strip().lower()
    if len(payload.admin_password) < 6:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Admin Password must be at least 6 characters long."
        )

    # Check if admin email already exists in the system under another admin role
    existing_admin = db.query(models.User).filter(
        func.lower(models.User.email) == admin_email_clean,
        models.User.role == "admin"
    ).first()
    if existing_admin:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="An administrator with this email is already registered. Please sign in or use another email."
        )

    # 6. Generate secure Institution Master Key / Join Code
    alphabet = string.ascii_uppercase + string.digits
    part1 = ''.join(secrets.choice(alphabet) for _ in range(4))
    part2 = ''.join(secrets.choice(alphabet) for _ in range(4))
    generated_master_key = f"MK-{part1}-{part2}"

    # 7. Create the Institution record (flush so admin/settings/departments commit atomically)
    new_inst = models.Institution(
        name=inst_name,
        slug=slug_clean,
        primary_color=payload.primary_color or "#0284c7",
        secondary_color=payload.secondary_color or "#0ea5e9",
        logo_url=payload.logo_url or "",
        app_name=payload.app_name or inst_name,
        is_active=True,
        master_key=generated_master_key,
        subscription_plan=payload.subscription_plan or "free",
        subscription_status="active",
        student_limit=payload.student_limit or 500
    )
    db.add(new_inst)
    db.flush()

    # 8. Create the Primary Administrator Account
    hashed_pw = security.get_password_hash(payload.admin_password)
    new_admin = models.User(
        institution_id=new_inst.id,
        name=admin_name_clean,
        email=admin_email_clean,
        password_hash=hashed_pw,
        role="admin",
        is_active=True
    )
    db.add(new_admin)

    # 9. Create Default System Settings for the institution
    new_settings = models.SystemSettings(
        institution_id=new_inst.id,
        geofencing_enabled=False,
        center_latitude=28.6139,
        center_longitude=77.2090,
        allowed_radius_meters=150.0,
        ip_restriction_enabled=False,
        allowed_ip_ranges="127.0.0.1,192.168.1.0/24"
    )
    db.add(new_settings)

    # 10. Seed standard default departments
    default_depts = [
        models.Department(institution_id=new_inst.id, name="Computer Science", code="CS"),
        models.Department(institution_id=new_inst.id, name="Information Technology", code="IT"),
        models.Department(institution_id=new_inst.id, name="General Administration", code="ADMIN")
    ]
    db.add_all(default_depts)
    db.commit()
    db.refresh(new_inst)
    db.refresh(new_admin)

    # 11. Queue Welcome Email
    try:
        from . import email_service
        background_tasks.add_task(
            email_service.send_welcome_email,
            admin_email=admin_email_clean,
            admin_name=admin_name_clean,
            institution_name=inst_name,
            slug=slug_clean,
            raw_password=payload.admin_password,
            master_key=generated_master_key
        )
    except Exception:
        pass

    # 12. Audit Trail
    crud.create_audit_log(
        db,
        log=schemas.AuditLogCreate(
            user_email=admin_email_clean,
            action=f"Self-registered organization '{inst_name}' (Slug: {slug_clean}, Code: {generated_master_key})"
        ),
        institution_id=new_inst.id
    )

    return {
        "message": "Institution registered successfully! You can now log in as Administrator.",
        "institution_id": new_inst.id,
        "institution_name": new_inst.name,
        "institution_code": slug_clean,
        "master_key": generated_master_key,
        "admin_email": admin_email_clean
    }


class ForgotPasswordRequest(BaseModel):
    email: EmailStr
    institution_code: Optional[str] = None


class ResetPasswordRequest(BaseModel):
    token: str
    new_password: str


@router.post("/forgot-password")
def request_password_reset(payload: ForgotPasswordRequest, db: Session = Depends(get_db)):
    """
    Initiates server-side password recovery for Staff/Admin or Student accounts.
    Returns a non-enumerating generic response and dispatches a signed 15-minute
    reset token via email when SMTP/Brevo is configured.
    """
    email_clean = payload.email.strip().lower()
    target_inst = _resolve_institution_by_code(db, payload.institution_code) if payload.institution_code else None

    user_q = db.query(models.User).filter(func.lower(models.User.email) == email_clean)
    if target_inst:
        user_q = user_q.filter(models.User.institution_id == target_inst.id)
    account = user_q.first()
    account_type = "user"

    if not account:
        st_q = db.query(models.StudentModel).filter(func.lower(models.StudentModel.email) == email_clean)
        if target_inst:
            st_q = st_q.filter(models.StudentModel.institution_id == target_inst.id)
        account = st_q.first()
        account_type = "student"

    if account:
        from datetime import datetime, timedelta, timezone
        from jose import jwt
        import threading
        from .core import config
        from . import email_service

        exp = datetime.now(timezone.utc) + timedelta(minutes=15)
        reset_token = jwt.encode(
            {
                "sub": email_clean,
                "purpose": "password_reset",
                "account_type": account_type,
                "institution_id": account.institution_id,
                "exp": exp,
            },
            config.JWT_SECRET_KEY,
            algorithm=config.ALGORITHM,
        )
        html_body = (
            f"<h3>Password Reset Request</h3>"
            f"<p>A password reset was requested for <strong>{email_clean}</strong>.</p>"
            f"<p>Use this 15-minute recovery token in the app's <strong>Password Recovery</strong> dialog:</p>"
            f"<pre style='padding:10px;background:#f4f4f5;border-radius:8px;word-break:break-all;'>{reset_token}</pre>"
            f"<p>If you did not request this, you can safely ignore this email.</p>"
        )
        threading.Thread(
            target=email_service._execute_send_email,
            args=(email_clean, "Smart Attendance — Password Recovery Token", html_body),
            daemon=True,
        ).start()

        crud.create_audit_log(
            db,
            log=schemas.AuditLogCreate(
                user_email=email_clean,
                action="Password reset requested",
            ),
            institution_id=account.institution_id,
        )

    return {
        "status": "ok",
        "message": "If an account exists for that email, a password recovery token has been sent.",
    }


@router.post("/reset-password")
def complete_password_reset(payload: ResetPasswordRequest, db: Session = Depends(get_db)):
    """Validates a signed password-reset JWT and updates the user's password."""
    from jose import jwt, JWTError
    from .core import config

    new_pw = (payload.new_password or "").strip()
    if len(new_pw) < 6:
        raise HTTPException(status_code=400, detail="New password must be at least 6 characters.")

    raw_token = (payload.token or "").strip()
    used_setup_code = None
    if len(raw_token) == 6 and raw_token.isdigit():
        cached_setup = cache_service.cache_get(f"pw_setup_code:{raw_token}")
        if not cached_setup or not cached_setup.get("token"):
            raise HTTPException(status_code=400, detail="Invalid or expired 6-digit setup code.")
        used_setup_code = raw_token
        raw_token = cached_setup["token"]

    try:
        claims = jwt.decode(raw_token, config.JWT_SECRET_KEY, algorithms=[config.ALGORITHM])
    except JWTError:
        raise HTTPException(status_code=400, detail="Invalid or expired password reset token.")

    if claims.get("purpose") != "password_reset" or not claims.get("sub"):
        raise HTTPException(status_code=400, detail="Invalid password reset token.")

    email_clean = claims["sub"].strip().lower()
    inst_id = claims.get("institution_id")
    account_type = claims.get("account_type", "user")
    hashed_pw = security.get_password_hash(new_pw)

    if account_type == "student":
        st = db.query(models.StudentModel).filter(
            func.lower(models.StudentModel.email) == email_clean,
            models.StudentModel.institution_id == inst_id,
        ).first()
        if not st:
            raise HTTPException(status_code=404, detail="Account not found.")
        st.password_hash = hashed_pw
        db.commit()
    else:
        usr = db.query(models.User).filter(
            func.lower(models.User.email) == email_clean,
            models.User.institution_id == inst_id,
        ).first()
        if not usr:
            raise HTTPException(status_code=404, detail="Account not found.")
        usr.hashed_password = hashed_pw
        db.commit()

    crud.create_audit_log(
        db,
        log=schemas.AuditLogCreate(
            user_email=email_clean,
            action="Password reset completed via recovery token",
        ),
        institution_id=inst_id,
    )
    if used_setup_code:
        try:
            cache_service.cache_delete(f"pw_setup_code:{used_setup_code}")
        except Exception:
            pass
    return {"status": "ok", "message": "Password updated successfully. You can now sign in."}



