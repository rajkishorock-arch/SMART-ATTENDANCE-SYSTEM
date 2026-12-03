from fastapi import APIRouter, Depends, HTTPException, status, UploadFile, File, Query, Request
from fastapi.responses import FileResponse, Response
from sqlalchemy.orm import Session
from sqlalchemy import func
from typing import List, Optional
from datetime import datetime, timezone
import cv2
import numpy as np
import os
import base64

from . import crud, models, schemas, security, security_utils, cache_service
from .database import get_db
from .face_utils import preprocess_face
from .train_service import train_model

# Initialize Haar cascade face classifier without network downloads during import
app_dir = os.path.dirname(os.path.abspath(__file__))
backend_dir = os.path.dirname(app_dir)
root_dir = os.path.dirname(backend_dir)
_local_cascade = os.path.join(root_dir, "haarcascade_frontalface_default.xml")
_bundled_cascade = os.path.join(cv2.data.haarcascades, "haarcascade_frontalface_default.xml")
cascade_path = _local_cascade if os.path.exists(_local_cascade) else _bundled_cascade

face_classifier = cv2.CascadeClassifier(cascade_path)

router = APIRouter()

def verify_master_password(db: Session, request: Request, institution_id: int) -> bool:
    master_header = request.headers.get("x-master-password") or request.headers.get("X-Master-Password") or request.query_params.get("master_password")
    if not master_header:
        return False
    clean_key = master_header.strip()
    return security_utils.verify_master_key_for_system_action(db, clean_key, institution_id)

def check_duplicate_face(
    db: Session, 
    new_embedding: np.ndarray, 
    exclude_student_id: int = None, 
    exclude_email: str = None,
    exclude_roll: str = None,
    exclude_name: str = None,
    institution_id: int = None
) -> bool:
    """
    Checks if a face is already registered to another student within the same institution.
    Enforces strict tenant isolation; excludes records matching exclude_student_id, exclude_email, exclude_roll, or exclude_name.
    """
    if institution_id is None:
        return False

    import json
    from . import models
    from .face_utils import get_face_engines
    
    detector, recognizer = get_face_engines()
    
    # Query students within the same institution who have face embeddings registered
    query = db.query(models.StudentModel).filter(
        models.StudentModel.face_embedding != None,
        models.StudentModel.institution_id == institution_id
    )
    if exclude_student_id is not None:
        query = query.filter(models.StudentModel.id != exclude_student_id)
    if exclude_email:
        query = query.filter(models.StudentModel.email != exclude_email)
    if exclude_roll:
        query = query.filter(models.StudentModel.roll != exclude_roll)
    if exclude_name:
        query = query.filter(models.StudentModel.name != exclude_name)
        
    students = query.all()
    new_feat = new_embedding.reshape(1, -1).astype(np.float32)
    
    from .encryption_service import decrypt_embedding
    for s in students:
        try:
            decrypted = decrypt_embedding(s.face_embedding)
            emb = json.loads(decrypted)
            emb_np = np.array(emb, dtype=np.float32).reshape(1, -1)
            score = recognizer.match(new_feat, emb_np, cv2.FaceRecognizerSF_FR_COSINE)
            # A cosine similarity score of >= 0.40 indicates it is the same person's face
            if score >= 0.40:
                return True
        except Exception:
            continue
            
    return False

@router.post("", response_model=schemas.User, status_code=status.HTTP_201_CREATED, include_in_schema=False)
@router.post("/", response_model=schemas.User, status_code=status.HTTP_201_CREATED)
def create_new_user(
    user: schemas.UserCreate, 
    request: Request,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(security.get_current_user)
):
    if current_user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only administrators can register new teaching staff."
        )
    
    # Master key verification is required for default institution (ID 1) OR when registering an admin (role == "admin")
    if current_user.institution_id == 1 or user.role == "admin":
        if not verify_master_password(db, request, current_user.institution_id):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Invalid Master Password! Master key verification is required to register administrators."
            )
    
    db_user = crud.get_user_by_email(db, email=user.email, institution_id=current_user.institution_id)
    if db_user:
        raise HTTPException(status_code=400, detail="Email already registered under this institution")
    
    new_user = crud.create_user(db=db, user=user, institution_id=current_user.institution_id)
    
    # Map subject if details are provided for the teacher role
    if new_user.role == "teacher" and user.subject_name and user.subject_code:
        try:
            dept = user.subject_department or "General"
            existing_sub = db.query(models.Subject).filter(
                models.Subject.code == user.subject_code,
                models.Subject.institution_id == current_user.institution_id
            ).first()
            if existing_sub:
                existing_sub.name = user.subject_name
                existing_sub.department = dept
                existing_sub.teacher_id = new_user.id
                db.commit()
                db.refresh(existing_sub)
            else:
                db_sub = models.Subject(
                    name=user.subject_name,
                    code=user.subject_code,
                    department=dept,
                    teacher_id=new_user.id,
                    institution_id=current_user.institution_id
                )
                db.add(db_sub)
                db.commit()
                db.refresh(db_sub)
        except Exception as sub_err:
            db.rollback()
            print(f"Warning: Subject mapping for user {new_user.id} skipped: {sub_err}")
            
    # Attach subject properties for response serialization
    try:
        subject = db.query(models.Subject).filter(
            models.Subject.teacher_id == new_user.id,
            models.Subject.institution_id == current_user.institution_id
        ).first()
        new_user.subject_name = subject.name if subject else None
        new_user.subject_code = subject.code if subject else None
        new_user.subject_department = subject.department if subject else None
    except Exception:
        new_user.subject_name = user.subject_name
        new_user.subject_code = user.subject_code
        new_user.subject_department = user.subject_department

    try:
        crud.create_audit_log(
            db, 
            log=schemas.AuditLogCreate(user_email=current_user.email, action=f"Admin '{current_user.email}' created user '{new_user.email}'."),
            institution_id=current_user.institution_id
        )
    except Exception as audit_err:
        print(f"Warning: Audit log creation skipped: {audit_err}")

    return new_user

@router.post("/{id}/approve", response_model=schemas.User)
def approve_teacher_account(
    id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(security.get_current_user)
):
    """Approve a pending self-registered teacher account (Admin only)."""
    if current_user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only administrators can approve teacher accounts."
        )

    db_user = db.query(models.User).filter(
        models.User.id == id,
        models.User.institution_id == current_user.institution_id
    ).first()
    if not db_user:
        raise HTTPException(status_code=404, detail="User not found")

    if not db_user.is_active:
        db_user.is_active = True
        db.commit()
        db.refresh(db_user)
        try:
            crud.create_audit_log(
                db,
                log=schemas.AuditLogCreate(
                    user_email=current_user.email,
                    action=f"Approved pending teacher account '{db_user.email}' (ID #{db_user.id})"
                ),
                institution_id=current_user.institution_id
            )
        except Exception as audit_err:
            print(f"Warning: Audit log creation skipped: {audit_err}")

    return db_user

@router.put("/{id}", response_model=schemas.User)
def update_user_details(
    id: int,
    user_data: schemas.UserUpdate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(security.get_current_user)
):
    if current_user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only administrators can edit user profiles."
        )
    
    db_user = db.query(models.User).filter(
        models.User.id == id,
        models.User.institution_id == current_user.institution_id
    ).first()
    if not db_user:
        raise HTTPException(status_code=404, detail="User not found")

    # Verify master password header if actually changing active status or role
    changing_active = (user_data.is_active is not None and user_data.is_active != db_user.is_active)
    changing_role = (user_data.role is not None and user_data.role != db_user.role)
    
    if changing_active or changing_role:
        if not verify_master_password(db, request, current_user.institution_id):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Invalid Master Password! Access Denied."
            )
        
    if user_data.name is not None:
        db_user.name = user_data.name
    if user_data.email is not None:
        existing = db.query(models.User).filter(models.User.email == user_data.email, models.User.id != id).first()
        if existing:
            raise HTTPException(status_code=400, detail="Email already in use.")
        db_user.email = user_data.email
    if user_data.password is not None and user_data.password != "":
        db_user.password_hash = security.get_password_hash(user_data.password)
    if user_data.role is not None:
        db_user.role = user_data.role
    if user_data.is_active is not None:
        db_user.is_active = user_data.is_active
        
    # Map/Update subject if provided for the teacher role
    if db_user.role == "teacher":
        if user_data.subject_name or user_data.subject_code or user_data.subject_department:
            subject = db.query(models.Subject).filter(
                models.Subject.teacher_id == id,
                models.Subject.institution_id == current_user.institution_id
            ).first()
            if subject:
                if user_data.subject_name is not None:
                    subject.name = user_data.subject_name
                if user_data.subject_department is not None:
                    subject.department = user_data.subject_department
                if user_data.subject_code is not None:
                    existing_sub = db.query(models.Subject).filter(
                        models.Subject.code == user_data.subject_code,
                        models.Subject.institution_id == current_user.institution_id,
                        models.Subject.id != subject.id
                    ).first()
                    if existing_sub:
                        raise HTTPException(status_code=400, detail="Subject code already in use by another subject.")
                    subject.code = user_data.subject_code
                db.commit()
                db.refresh(subject)
            else:
                sub_name = user_data.subject_name or "New Subject"
                sub_code = user_data.subject_code or f"SUB-{id}"
                sub_dept = user_data.subject_department or "CSE(IOT)"
                
                existing_sub = db.query(models.Subject).filter(
                    models.Subject.code == sub_code,
                    models.Subject.institution_id == current_user.institution_id
                ).first()
                if existing_sub:
                    existing_sub.teacher_id = id
                    existing_sub.name = sub_name
                    existing_sub.department = sub_dept
                    db.commit()
                    db.refresh(existing_sub)
                else:
                    db_sub = models.Subject(
                        name=sub_name,
                        code=sub_code,
                        department=sub_dept,
                        teacher_id=id,
                        institution_id=current_user.institution_id
                    )
                    db.add(db_sub)
                    db.commit()
                    db.refresh(db_sub)

    db.commit()
    db.refresh(db_user)
    
    # Attach subject properties for response serialization
    subject = db.query(models.Subject).filter(
        models.Subject.teacher_id == db_user.id,
        models.Subject.institution_id == current_user.institution_id
    ).first()
    db_user.subject_name = subject.name if subject else None
    db_user.subject_code = subject.code if subject else None
    db_user.subject_department = subject.department if subject else None

    crud.create_audit_log(
        db, 
        log=schemas.AuditLogCreate(user_email=current_user.email, action=f"Admin updated user profile: {db_user.email}"),
        institution_id=current_user.institution_id
    )
    return db_user

@router.delete("/{id}", status_code=status.HTTP_200_OK)
def delete_user(
    id: int,
    request: Request,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(security.get_current_user)
):
    if current_user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only administrators can delete user accounts."
        )
        
    if not verify_master_password(db, request, current_user.institution_id):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid Master Password! Access Denied."
        )
    
    db_user = db.query(models.User).filter(
        models.User.id == id,
        models.User.institution_id == current_user.institution_id
    ).first()
    if not db_user:
        raise HTTPException(status_code=404, detail="User not found")
        
    if db_user.email == "admin@face.com":
        raise HTTPException(status_code=400, detail="Cannot delete default system admin.")
        
    # Permanently unlink subjects & delete teacher-subject assignments before deleting user
    db.query(models.TeacherSubjectAssignment).filter(
        models.TeacherSubjectAssignment.teacher_id == id,
        models.TeacherSubjectAssignment.institution_id == current_user.institution_id
    ).delete(synchronize_session=False)
    db.query(models.Subject).filter(
        models.Subject.teacher_id == id,
        models.Subject.institution_id == current_user.institution_id
    ).update({models.Subject.teacher_id: None})
    db.delete(db_user)
    db.commit()
    crud.create_audit_log(
        db, 
        log=schemas.AuditLogCreate(user_email=current_user.email, action=f"Admin deleted user: {db_user.email}"),
        institution_id=current_user.institution_id
    )
    return {"message": "User account deleted successfully."}


# --- Self Profile & Credential Management ---

@router.put("/profile/me")
def update_my_profile(
    payload: schemas.ProfileUpdatePayload,
    db: Session = Depends(get_db),
    token: str = Depends(security.oauth2_scheme)
):
    """
    Self-service profile editing for logged-in user (admin, teacher, hod, or student).
    Allows updating full name, phone number, bio, department, and profile picture.
    """
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    from jose import jwt, JWTError
    from app.core import config
    try:
        token_payload = jwt.decode(token, config.JWT_SECRET_KEY, algorithms=[config.ALGORITHM])
        email: str = token_payload.get("sub")
        role: str = token_payload.get("role")
        institution_id: Optional[int] = token_payload.get("institution_id")
        if not email or not role:
            raise credentials_exception
    except JWTError:
        raise credentials_exception

    if role == "student":
        student = crud.get_student_by_email(db, email=email, institution_id=institution_id)
        if not student:
            student = db.query(models.StudentModel).filter(
                func.lower(models.StudentModel.email) == email.strip().lower()
            ).first()
        if not student:
            raise HTTPException(status_code=404, detail="Student profile not found")
        if payload.name:
            student.name = payload.name.strip()
        if payload.phone is not None:
            student.phone = payload.phone.strip()
        if payload.bio is not None:
            student.bio = payload.bio.strip()
        if payload.address is not None:
            student.address = payload.address.strip()
        if payload.dob is not None:
            student.dob = payload.dob.strip()
        if payload.gender is not None:
            student.gender = payload.gender.strip()
        if payload.profile_pic is not None:
            student.profile_pic = payload.profile_pic
            student.photo = "yes"
        db.commit()
        db.refresh(student)

        effective_inst_id = student.institution_id or institution_id or 1
        inst = db.query(models.Institution).filter(models.Institution.id == effective_inst_id).first()
        inst_name = inst.name if inst else "Smart Attendance System"
        inst_slug = inst.slug if inst else "default"

        return {
            "message": "Profile updated successfully",
            "name": student.name,
            "phone": student.phone,
            "bio": student.bio,
            "profile_pic": student.profile_pic,
            "institution_id": effective_inst_id,
            "institution_name": inst_name,
            "institution_slug": inst_slug
        }

    user = crud.get_user_by_email(db, email=email, institution_id=institution_id)
    if not user:
        user = db.query(models.User).filter(
            func.lower(models.User.email) == email.strip().lower(),
            models.User.is_active == True
        ).first()
    if not user:
        raise HTTPException(status_code=404, detail="User profile not found")
    if payload.name:
        user.name = payload.name.strip()
    if payload.phone is not None:
        user.phone = payload.phone.strip()
    if payload.bio is not None:
        user.bio = payload.bio.strip()
    if payload.department is not None:
        user.department = payload.department.strip()
    if payload.profile_pic is not None:
        user.profile_pic = payload.profile_pic

    db.commit()
    db.refresh(user)

    effective_inst_id = user.institution_id or institution_id or 1
    inst = db.query(models.Institution).filter(models.Institution.id == effective_inst_id).first()
    inst_name = inst.name if inst else "Smart Attendance System"
    inst_slug = inst.slug if inst else "default"

    return {
        "message": "Profile updated successfully",
        "name": user.name,
        "phone": user.phone,
        "bio": user.bio,
        "department": user.department,
        "profile_pic": user.profile_pic,
        "institution_id": effective_inst_id,
        "institution_name": inst_name,
        "institution_slug": inst_slug
    }


@router.post("/profile/photo")
async def upload_profile_photo(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    token: str = Depends(security.oauth2_scheme)
):
    """
    Upload and save user profile picture avatar.
    """
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    from jose import jwt, JWTError
    from app.core import config
    import base64
    try:
        token_payload = jwt.decode(token, config.JWT_SECRET_KEY, algorithms=[config.ALGORITHM])
        email: str = token_payload.get("sub")
        role: str = token_payload.get("role")
        institution_id: int = token_payload.get("institution_id")
        if not email or not role or institution_id is None:
            raise credentials_exception
    except JWTError:
        raise credentials_exception

    contents = await file.read()
    if len(contents) > 5 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Image size exceeds 5MB limit.")

    content_type = file.content_type or "image/jpeg"
    b64_str = base64.b64encode(contents).decode("utf-8")
    data_url = f"data:{content_type};base64,{b64_str}"

    if role == "student":
        student = crud.get_student_by_email(db, email=email, institution_id=institution_id)
        if not student:
            raise HTTPException(status_code=404, detail="Student profile not found")
        student.profile_pic = data_url
        student.photo = "yes"
        db.commit()
        return {"message": "Profile picture updated successfully", "profile_pic": data_url}

    user = crud.get_user_by_email(db, email=email, institution_id=institution_id)
    if not user:
        raise HTTPException(status_code=404, detail="User profile not found")
    user.profile_pic = data_url
    db.commit()
    return {"message": "Profile picture updated successfully", "profile_pic": data_url}


@router.post("/profile/change-password")
def change_my_password(
    payload: schemas.UserChangePassword,
    db: Session = Depends(get_db),
    token: str = Depends(security.oauth2_scheme)
):
    """
    Self-service password update for logged in user.
    """
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    from jose import jwt, JWTError
    from app.core import config
    try:
        token_payload = jwt.decode(token, config.JWT_SECRET_KEY, algorithms=[config.ALGORITHM])
        email: str = token_payload.get("sub")
        role: str = token_payload.get("role")
        institution_id: int = token_payload.get("institution_id")
        if not email or not role or institution_id is None:
            raise credentials_exception
    except JWTError:
        raise credentials_exception

    if len(payload.new_password) < 6:
        raise HTTPException(status_code=400, detail="New password must be at least 6 characters long.")

    if role == "student":
        student = crud.get_student_by_email(db, email=email, institution_id=institution_id)
        if not student:
            raise HTTPException(status_code=404, detail="Student profile not found")
        is_valid = False
        if not student.password_hash:
            if student.roll and payload.old_password == student.roll:
                is_valid = True
        elif security.verify_password(payload.old_password, student.password_hash):
            is_valid = True
        if not is_valid:
            raise HTTPException(status_code=400, detail="Current password is incorrect.")
        student.password_hash = security.get_password_hash(payload.new_password)
        db.commit()
        return {"message": "Password changed successfully."}

    user = crud.get_user_by_email(db, email=email, institution_id=institution_id)
    if not user:
        raise HTTPException(status_code=404, detail="User profile not found")
    if not security.verify_password(payload.old_password, user.password_hash):
        raise HTTPException(status_code=400, detail="Current password is incorrect.")
    user.password_hash = security.get_password_hash(payload.new_password)
    db.commit()
    return {"message": "Password changed successfully."}


@router.get("", response_model=List[schemas.User], include_in_schema=False)
@router.get("/", response_model=List[schemas.User])
def read_all_users(
    role: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(security.get_current_user)
):
    if current_user.role not in ("admin", "hod"):
        # Allow teachers to list fellow teachers for Substitute Faculty Delegation
        if not (current_user.role == "teacher" and role == "teacher"):
            raise HTTPException(status_code=403, detail="Only admins can list users.")

    user_q = db.query(models.User).filter(models.User.institution_id == current_user.institution_id)
    if role:
        user_q = user_q.filter(models.User.role == role)
    users = user_q.all()
    user_ids = [u.id for u in users]
    subjects = db.query(models.Subject).filter(
        models.Subject.teacher_id.in_(user_ids),
        models.Subject.institution_id == current_user.institution_id
    ).all() if user_ids else []
    subject_map = {s.teacher_id: s for s in subjects}
    for u in users:
        subject = subject_map.get(u.id)
        u.subject_name = subject.name if subject else None
        u.subject_code = subject.code if subject else None
        u.subject_department = subject.department if subject else None
    return users

@router.get("/me", response_model=schemas.User)
def read_users_me(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(security.get_current_user)
):
    subject = db.query(models.Subject).filter(
        models.Subject.teacher_id == current_user.id,
        models.Subject.institution_id == current_user.institution_id
    ).first()
    current_user.subject_name = subject.name if subject else None
    current_user.subject_code = subject.code if subject else None
    current_user.subject_department = subject.department if subject else None
    return current_user

# --- Student Self-Service Routes ---
@router.get("/students/me", response_model=schemas.Student)
def read_student_me(current_student: models.StudentModel = Depends(security.get_current_student)):
    """
    Get current logged in student's profile.
    """
    return current_student

@router.put("/students/me", response_model=schemas.Student)
def update_student_me(
    student_data: schemas.StudentUpdate,
    db: Session = Depends(get_db),
    current_student: models.StudentModel = Depends(security.get_current_student)
):
    """
    Update logged in student's own profile details (self-service).
    """
    # Only allow editing specific personal fields: name, phone, address, gender, dob.
    allowed_updates = ["name", "phone", "address", "gender", "dob"]
    
    update_dict = student_data.dict(exclude_unset=True)
    for key, value in update_dict.items():
        if key in allowed_updates:
            setattr(current_student, key, value)
            
    db.commit()
    db.refresh(current_student)
    crud.create_audit_log(
        db, 
        log=schemas.AuditLogCreate(
            user_email=current_student.email, 
            action=f"Student '{current_student.email}' updated their own profile details: {update_dict.keys()}."
        ),
        institution_id=current_student.institution_id
    )
    return current_student


@router.get("/students/me/attendance", response_model=List[schemas.Attendance])
def read_student_attendance(
    current_student: models.StudentModel = Depends(security.get_current_student),
    db: Session = Depends(get_db)
):
    """
    Get current logged in student's attendance history logs with enriched subject & period details.
    """
    from sqlalchemy import or_, and_
    from .period_utils import resolve_period_name, get_period_slot_label

    student_roll = str(current_student.roll).strip() if current_student.roll else None
    student_name = str(current_student.name).strip() if current_student.name else None

    student_match_conditions = [
        models.AttendanceModel.id.like(f"{current_student.id}_%")
    ]
    if student_roll:
        student_match_conditions.append(models.AttendanceModel.roll == student_roll)
        student_match_conditions.append(models.AttendanceModel.id.like(f"{student_roll}_%"))

    if student_name and student_roll:
        student_match_conditions.append(
            and_(
                models.AttendanceModel.id == str(current_student.id),
                or_(
                    models.AttendanceModel.roll == student_roll,
                    models.AttendanceModel.name.ilike(student_name)
                )
            )
        )
        student_match_conditions.append(
            and_(
                models.AttendanceModel.name.ilike(student_name),
                models.AttendanceModel.roll == student_roll
            )
        )
    elif student_roll:
        student_match_conditions.append(models.AttendanceModel.roll == student_roll)
    elif student_name:
        student_match_conditions.append(models.AttendanceModel.name.ilike(student_name))
    else:
        student_match_conditions.append(models.AttendanceModel.id == str(current_student.id))

    logs = db.query(models.AttendanceModel).filter(
        models.AttendanceModel.institution_id == current_student.institution_id,
        or_(*student_match_conditions)
    ).order_by(models.AttendanceModel.id.desc()).all()

    inst_subjects = db.query(models.Subject).filter(models.Subject.institution_id == current_student.institution_id).all()
    sub_map = {s.id: f"{s.name} ({s.code})" if s.code else s.name for s in inst_subjects}

    output_logs = []
    for log in logs:
        p_name = resolve_period_name(log.time)
        p_label = get_period_slot_label(p_name)
        s_name = sub_map.get(log.subject_id, "General Attendance" if not log.subject_id else f"Subject #{log.subject_id}")

        output_logs.append(schemas.Attendance(
            id=str(log.id),
            roll=log.roll or current_student.roll or "",
            name=log.name or current_student.name or "",
            department=log.department or current_student.dep or "",
            time=log.time or "",
            date=log.date or "",
            attendance=log.attendance or "Present",
            subject_id=log.subject_id,
            subject_name=s_name,
            period=p_name,
            period_label=p_label,
            remarks=getattr(log, "fallback_reason", None) or getattr(log, "remarks", None),
            marked_by=getattr(log, "verification_method", None)
        ))

    return output_logs

@router.post("/students/me/change-password", response_model=schemas.Student)
def change_student_password(
    data: schemas.StudentChangePassword,
    current_student: models.StudentModel = Depends(security.get_current_student),
    db: Session = Depends(get_db)
):
    """
    Change current logged in student's password.
    """
    rate_key = f"pwd_change:student:{current_student.id}"
    attempts = cache_service.rate_limit_get_attempts(rate_key, ttl=300)
    if attempts >= 5:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many failed password change attempts. Please try again in 5 minutes."
        )

    # Verify old password
    is_valid = False
    if not current_student.password_hash:
        # Fallback to roll number
        if current_student.roll and data.old_password == current_student.roll:
            is_valid = True
    else:
        if security.verify_password(data.old_password, current_student.password_hash):
            is_valid = True
            
    if not is_valid:
        cache_service.rate_limit_record_attempt(rate_key, ttl=300)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Incorrect current password"
        )

    cache_service.rate_limit_reset(rate_key)
    updated = crud.update_student_password(db, student_id=current_student.id, new_password_plain=data.new_password, institution_id=current_student.institution_id)
    if not updated:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to update password"
        )
    return updated

@router.post("/students/me/upload-selfie", response_model=schemas.Student)
async def upload_student_selfie(
    request: Request,
    file: UploadFile = File(...),
    current_student: models.StudentModel = Depends(security.get_current_student),
    db: Session = Depends(get_db)
):
    """
    Allows a logged-in student to upload a selfie to register or update their own face credentials.
    Runs automated quality checks (Face count, Blurriness, and Brightness) first.
    """
    # 1. Read and decode the image (with EXIF auto-rotation and auto-resize)
    contents = await file.read()
    from . import face_utils
    
    img = face_utils.correct_exif_orientation(contents)
    if img is None:
        nparr = np.frombuffer(contents, np.uint8)
        img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
    
    if img is None:
        raise HTTPException(status_code=400, detail="Invalid image file provided.")

    img = face_utils.resize_large_image(img)
    h_img, w_img = img.shape[:2]

    # 2. Check face count using YuNet detector
    from . import face_utils
    try:
        detector, recognizer = face_utils.get_face_engines(score_threshold=0.35)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to load face detection engine: {e}")

    detector.setInputSize((w_img, h_img))
    retval, faces = detector.detect(img)
    if not retval or faces is None or len(faces) == 0:
        # Retry fallback with contrast enhancement
        lab = cv2.cvtColor(img, cv2.COLOR_BGR2LAB)
        l, a, b = cv2.split(lab)
        clahe = cv2.createCLAHE(clipLimit=2.5, tileGridSize=(8, 8))
        cl = clahe.apply(l)
        limg = cv2.merge((cl, a, b))
        enhanced_img = cv2.cvtColor(limg, cv2.COLOR_LAB2BGR)
        
        detector_fb, _ = face_utils.get_face_engines(score_threshold=0.25)
        detector_fb.setInputSize((w_img, h_img))
        retval, faces = detector_fb.detect(enhanced_img)
        if retval and faces is not None and len(faces) > 0:
            img = enhanced_img
    
    if not retval or faces is None or len(faces) == 0:
        raise HTTPException(
            status_code=422,
            detail="Quality Check Failed: No face detected. Please face the camera directly in a clear, well-lit environment."
        )
    if len(faces) > 1:
        raise HTTPException(
            status_code=422,
            detail="Quality Check Failed: Multiple faces detected. Please ensure only you are in the frame."
        )
        
    best_face = faces[0]
    x, y, w, h = best_face[0:4]

    # 3. Check Brightness of the face region
    x_start = max(0, int(x))
    y_start = max(0, int(y))
    x_end = min(w_img, int(x + w))
    y_end = min(h_img, int(y + h))
    
    face_roi = img[y_start:y_end, x_start:x_end]
    if face_roi.size > 0:
        gray_face = cv2.cvtColor(face_roi, cv2.COLOR_BGR2GRAY)
        avg_brightness = np.mean(gray_face)
        if avg_brightness < 50.0:
            raise HTTPException(
                status_code=422,
                detail=f"Quality Check Failed: Image is too dark (average brightness: {int(avg_brightness)}). Please stand in a well-lit area."
            )
        if avg_brightness > 240.0:
            raise HTTPException(
                status_code=422,
                detail=f"Quality Check Failed: Image is too bright/washed out (average brightness: {int(avg_brightness)}). Please avoid direct glare."
            )

    # 4. Check Blurriness of the entire image
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    variance = cv2.Laplacian(gray, cv2.CV_64F).var()
    if variance < 15.0:
        raise HTTPException(
            status_code=422,
            detail=f"Quality Check Failed: Image is blurry (blur score: {round(variance, 1)}). Please hold your camera steady."
        )

    # 5. Extract SFace 128-D embedding vector
    try:
        aligned_face = recognizer.alignCrop(img, best_face)
        feature = recognizer.feature(aligned_face) # shape: (1, 128)
        embedding = feature[0]
    except Exception as e:
        raise HTTPException(status_code=422, detail=f"Failed to align face or extract feature: {e}")

    if embedding is None:
        raise HTTPException(status_code=422, detail="Failed to generate face embedding from your selfie.")

    # 5b. Check if this face is already registered to someone else (unless master password is used)
    is_master = verify_master_password(db, request, current_student.institution_id)
    if not is_master and check_duplicate_face(
        db, 
        embedding, 
        exclude_student_id=current_student.id, 
        exclude_email=current_student.email, 
        exclude_roll=current_student.roll, 
        exclude_name=current_student.name,
        institution_id=current_student.institution_id
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This face is already registered to another student's account. Please register using your actual face."
        )

    # Convert embedding numpy array to serializable Python list
    import json
    embedding_json = json.dumps(embedding.tolist())

    # 6. Save face embedding & update photo flag
    from .encryption_service import encrypt_embedding
    current_student.face_embedding = encrypt_embedding(embedding_json)
    current_student.photo = "yes"
    current_student.face_enrolled_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(current_student)

    try:
        from .recognition_service import recognition_service
        recognition_service.invalidate_cache(current_student.institution_id)
        recognition_service.load_student_records(db, institution_id=current_student.institution_id)
    except Exception as e:
        print(f"Failed to refresh recognition cache: {e}")

    # 8. Save a copy of the face image for reference
    try:
        base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        data_dir = os.path.join(base_dir, "data", f"tenant_{current_student.institution_id}")
        os.makedirs(data_dir, exist_ok=True)
        file_name = f"user.{current_student.id}.1.jpg"
        file_path = os.path.join(data_dir, file_name)
        cv2.imwrite(file_path, aligned_face)
    except Exception as img_err:
        print(f"Failed to save reference face image to disk: {img_err}")

    # Log the selfie update event
    crud.create_audit_log(
        db, 
        log=schemas.AuditLogCreate(
            user_email=current_student.email, 
            action=f"Student '{current_student.name}' (ID: {current_student.id}) successfully updated their face selfie profile."
        ),
        institution_id=current_student.institution_id
    )

    return current_student

# --- Student Management ---

@router.get("/students", response_model=List[schemas.Student])
def list_students(
    skip: int = Query(0, ge=0, description="Offset for pagination"),
    limit: int = Query(100, ge=1, le=500, description="Max number of students to return (max 500)"),
    subject_id: Optional[int] = Query(None, description="Optional subject ID to strictly scope students by branch and semester"),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(security.get_current_user)
):
    """
    List all students registered in the system (Admins & Teachers only).
    """
    if current_user.role not in ["admin", "teacher"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only teachers or administrators can view the student list."
        )
    if subject_id is not None:
        target_subject = db.query(models.Subject).filter(
            models.Subject.id == subject_id,
            models.Subject.institution_id == current_user.institution_id,
        ).first()
        if not target_subject:
            raise HTTPException(status_code=404, detail="Subject not found.")
        if current_user.role == "teacher" and not crud.teacher_can_access_subject(db, current_user, target_subject):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied: this subject is not assigned to you."
            )
        subj_aliases = crud.get_department_aliases(db, current_user.institution_id, target_subject.department)
        sem_tok = crud._normalize_semester_token(getattr(target_subject, "semester", None))
        all_inst_students = crud.get_students(db, skip=0, limit=max(limit, 500), institution_id=current_user.institution_id)
        filtered = []
        for st in all_inst_students:
            if subj_aliases and (st.dep or "").strip().casefold() not in subj_aliases:
                continue
            if sem_tok and (st.semester or "").strip():
                if crud._normalize_semester_token(st.semester) != sem_tok:
                    continue
            filtered.append(st)
        return filtered[skip:skip + limit]

    if current_user.role == "teacher":
        teacher_subjects = crud.get_teacher_accessible_subjects(db, current_user)
        subject_scopes = []
        for s in teacher_subjects:
            aliases = crud.get_department_aliases(db, current_user.institution_id, s.department) if s.department else set()
            sem_tok = crud._normalize_semester_token(getattr(s, "semester", None))
            subject_scopes.append((aliases, sem_tok))

        # Only if teacher has zero assigned subjects yet, fall back to their registered branch
        if not subject_scopes:
            if not current_user.department:
                return []
            aliases = crud.get_department_aliases(db, current_user.institution_id, current_user.department)
            if not aliases:
                return []
            subject_scopes.append((aliases, ""))

        all_inst_students = crud.get_students(db, skip=0, limit=max(limit, 500), institution_id=current_user.institution_id)
        students = []
        for st in all_inst_students:
            st_dep = (st.dep or "").strip().casefold()
            st_sem = crud._normalize_semester_token(st.semester) if (st.semester or "").strip() else ""
            for aliases, sem_tok in subject_scopes:
                dep_ok = (not aliases) or (st_dep in aliases)
                sem_ok = (not sem_tok) or (not st_sem) or (st_sem == sem_tok)
                if dep_ok and sem_ok:
                    students.append(st)
                    break
        students = students[skip:skip + limit]
        return students
        
    return crud.get_students(db, skip=skip, limit=limit, institution_id=current_user.institution_id)


@router.post("/students", response_model=schemas.Student, status_code=status.HTTP_201_CREATED)
def add_student(
    request: Request,
    student: schemas.StudentCreate, 
    db: Session = Depends(get_db),
    current_user: models.User = Depends(security.get_current_user)
):
    """
    Register a new student (Admins & Teachers only).
    """
    if current_user.role not in ["admin", "teacher"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only teachers or administrators can register new students."
        )
    crud.validate_department(db, current_user.institution_id, student.dep)
    student.roll = (student.roll or "").strip()
    student.dep = (student.dep or "").strip()
    student.semester = (student.semester or "1st").strip()
    if not student.roll or not student.name.strip():
        raise HTTPException(status_code=400, detail="Student Name and Roll Number are required.")

    if student.id is not None:
        db_student_same_inst = crud.get_student_by_id(db, student_id=student.id, institution_id=current_user.institution_id)
        if db_student_same_inst:
            raise HTTPException(status_code=400, detail=f"Student with ID #{student.id} already exists.")
        # If ID is taken globally by another institution, auto-assign a fresh ID instead of throwing a false roll error
        global_id_taken = db.query(models.StudentModel.id).filter(models.StudentModel.id == student.id).first()
        if global_id_taken:
            student.id = None

    # Enforce roll uniqueness per (institution, branch, semester)
    from sqlalchemy import func as _sql_func
    existing_roll = db.query(models.StudentModel).filter(
        models.StudentModel.institution_id == current_user.institution_id,
        _sql_func.lower(models.StudentModel.dep) == student.dep.lower(),
        _sql_func.lower(models.StudentModel.semester) == student.semester.lower(),
        _sql_func.lower(models.StudentModel.roll) == student.roll.lower(),
    ).first()
    if existing_roll:
        raise HTTPException(
            status_code=400,
            detail=f"Roll Number '{student.roll}' is already registered in {student.dep} (Sem {student.semester})."
        )
    
    clean_email = student.email.strip().lower() if student.email else ""
    if clean_email:
        existing_student_email = crud.get_student_by_email(db, email=clean_email, institution_id=current_user.institution_id)
        if existing_student_email:
            raise HTTPException(status_code=400, detail=f"Privacy Error: A student with email '{student.email}' already exists in this institution.")
        existing_user_email = crud.get_user_by_email(db, email=clean_email, institution_id=current_user.institution_id)
        if existing_user_email:
            raise HTTPException(status_code=400, detail=f"Privacy Error: An admin or teacher account with email '{student.email}' already exists.")

    from sqlalchemy.exc import IntegrityError
    try:
        new_s = crud.create_student(db, student=student, institution_id=current_user.institution_id)
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=400, detail="Student with this Roll Number or Email already exists in this institution.")
        
    crud.create_audit_log(
        db, 
        log=schemas.AuditLogCreate(user_email=current_user.email, action=f"Student '{new_s.name}' registered by {current_user.email}."),
        institution_id=current_user.institution_id
    )

    if clean_email:
        try:
            import os
            import secrets
            import threading
            from datetime import datetime, timedelta, timezone
            from jose import jwt
            from .core import config
            from . import cache_service, email_service

            exp = datetime.now(timezone.utc) + timedelta(hours=24)
            setup_token = jwt.encode(
                {
                    "sub": clean_email,
                    "purpose": "password_reset",
                    "account_type": "student",
                    "institution_id": current_user.institution_id,
                    "exp": exp,
                },
                config.JWT_SECRET_KEY,
                algorithm=config.ALGORITHM,
            )
            setup_code = str(secrets.randbelow(900000) + 100000)
            try:
                cache_service.cache_set(f"pw_setup_code:{setup_code}", {"token": setup_token}, ttl=86400)
            except Exception:
                pass
            origin = (request.headers.get("origin") or os.getenv("FRONTEND_URL") or "https://rajattendence.vercel.app").rstrip("/")
            setup_link = f"{origin}/#/?reset_token={setup_token}"
            html_body = (
                "<div style='margin:0;padding:24px 12px;background:#f5f2eb;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#25231f;'>"
                "<div style='max-width:540px;margin:0 auto;background:#ffffff;border:1px solid #e4dccb;border-radius:18px;overflow:hidden;box-shadow:0 10px 30px rgba(89,64,25,0.08);'>"
                "<div style='background:linear-gradient(135deg,#785927 0%,#5c4218 100%);padding:20px 24px;color:#ffffff;'>"
                "<div style='font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;opacity:0.85;'>Smart Attendance</div>"
                "<div style='font-size:20px;font-weight:800;margin-top:4px;'>Welcome, " + str(new_s.name) + "</div>"
                "</div>"
                "<div style='padding:24px;'>"
                "<p style='margin:0 0 14px;font-size:14px;line-height:1.6;color:#46423b;'>Your student account has been registered. For your privacy, no default password was set — please create your own private password within 24 hours.</p>"
                "<div style='background:#faf7f0;border:1px solid #ebe2cf;border-radius:12px;padding:12px 16px;margin-bottom:20px;font-size:13px;color:#5c4d34;'>"
                "<div><strong>Roll Number:</strong> " + str(new_s.roll) + "</div>"
                "<div style='margin-top:4px;'><strong>Branch:</strong> " + str(new_s.dep) + "</div>"
                "</div>"
                "<div style='text-align:center;margin:22px 0;'>"
                f"<a href='{setup_link}' style='display:inline-block;padding:13px 28px;background:linear-gradient(145deg,#2563eb 0%,#1d4ed8 100%);color:#ffffff;text-decoration:none;border-radius:12px;font-weight:700;font-size:14px;box-shadow:0 6px 18px rgba(37,99,235,0.3);'>Set My Password</a>"
                "</div>"
                "<div style='border-top:1px solid #f0e9db;padding-top:16px;margin-top:18px;text-align:center;'>"
                "<div style='font-size:12px;color:#696358;margin-bottom:8px;'>Or enter this 6-digit setup code in <strong>Forgot password?</strong> on the sign-in page:</div>"
                f"<div style='display:inline-block;padding:8px 18px;background:#faf7f0;border:1px solid #dfd3b8;border-radius:10px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:18px;font-weight:800;letter-spacing:4px;color:#25231f;'>{setup_code}</div>"
                "</div>"
                "</div>"
                "<div style='padding:14px 24px;background:#faf7f0;border-top:1px solid #efe7d6;font-size:11px;color:#8c8374;text-align:center;'>"
                "This link and code expire in 24 hours. If you did not expect this email, you can safely ignore it."
                "</div>"
                "</div>"
                "</div>"
            )
            threading.Thread(
                target=email_service._execute_send_email,
                args=(clean_email, "Smart Attendance — Set Your Student Password", html_body),
                daemon=True,
            ).start()
        except Exception:
            pass

    return new_s

@router.put("/students/{id}", response_model=schemas.Student)
def update_student_details(
    id: int,
    student_data: schemas.StudentUpdate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(security.get_current_user)
):
    """
    Update a student's profile details (Admins & Teachers only).
    """
    if current_user.role not in ["admin", "teacher"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only teachers or administrators can edit student records."
        )
        
    db_student = crud.get_student_by_id(db, student_id=id, institution_id=current_user.institution_id)
    if not db_student:
        raise HTTPException(status_code=404, detail="Student not found.")
        
    if student_data.email:
        clean_email = student_data.email.strip().lower()
        if clean_email != (db_student.email or "").strip().lower():
            existing_s = crud.get_student_by_email(db, email=clean_email, institution_id=current_user.institution_id)
            if existing_s and existing_s.id != id:
                raise HTTPException(status_code=400, detail=f"Privacy Error: Email '{student_data.email}' is already registered to another student.")
            existing_u = crud.get_user_by_email(db, email=clean_email, institution_id=current_user.institution_id)
            if existing_u:
                raise HTTPException(status_code=400, detail=f"Privacy Error: Email '{student_data.email}' is already registered to an admin/teacher account.")

    # Update fields
    for key, value in student_data.dict(exclude_unset=True).items():
        if key == "password":
            if value and value != "":
                db_student.password_hash = security.get_password_hash(value)
        else:
            setattr(db_student, key, value)
            
    db.commit()
    db.refresh(db_student)
    crud.create_audit_log(
        db, 
        log=schemas.AuditLogCreate(user_email=current_user.email, action=f"Student ID {id} details updated by {current_user.email}."),
        institution_id=current_user.institution_id
    )
    return db_student

@router.delete("/students/{id}", status_code=status.HTTP_200_OK)
def delete_student(
    id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(security.get_current_user)
):
    """
    Delete a student record (Admins & Teachers only).
    """
    if current_user.role not in ["admin", "teacher"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only teachers or administrators can delete student records."
        )
        
    deleted = crud.delete_student(db, student_id=id, institution_id=current_user.institution_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Student not found.")

    crud.create_audit_log(
        db,
        log=schemas.AuditLogCreate(user_email=current_user.email, action=f"Student ID {id} deleted by {current_user.email}."),
        institution_id=current_user.institution_id
    )
    return {"message": f"Student with ID {id} has been deleted successfully."}

@router.post("/students/{id}/upload-sample", status_code=status.HTTP_200_OK)
async def upload_student_face_sample(
    id: int,
    request: Request,
    sample_num: int = Query(1, ge=1, le=100),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(security.get_current_user)
):
    """
    Receives a single student face image, runs SFace to extract the 128D embedding,
    and saves it in the database for instant, training-free face recognition (Admins & Teachers only).
    """
    if current_user.role not in ["admin", "teacher"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only teachers or administrators can register student face photos."
        )

    # 1. Read and decode the uploaded image file (with EXIF auto-rotation)
    contents = await file.read()
    from . import face_utils
    
    img = face_utils.correct_exif_orientation(contents)
    if img is None:
        nparr = np.frombuffer(contents, np.uint8)
        img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
    
    if img is None:
        raise HTTPException(status_code=400, detail="Invalid image file provided.")

    # 2. Extract 128D Face Embedding using SFace
    from . import face_utils
    embedding = face_utils.get_face_embedding(img)
    if embedding is None:
        raise HTTPException(
            status_code=422, 
            detail="No face detected or face image is unclear. Please look straight at the camera and try again."
        )

    # Fetch target student record
    db_student = crud.get_student_by_id(db, student_id=id, institution_id=current_user.institution_id)
    if not db_student:
        raise HTTPException(status_code=404, detail="Student not found.")

    # 2b. Check if this face is already registered to another student
    if check_duplicate_face(
        db, 
        embedding, 
        exclude_student_id=db_student.id, 
        exclude_email=db_student.email, 
        exclude_roll=db_student.roll, 
        exclude_name=db_student.name,
        institution_id=current_user.institution_id
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Biometric Privacy Error: This face is already registered to another student in this institution. Duplicate face registration is not allowed."
        )

    # Convert embedding numpy array to a serializable Python list
    embedding_list = embedding.tolist()
    import json
    embedding_json = json.dumps(embedding_list)

    # 3. Save the serialized embedding in DB
    from .encryption_service import encrypt_embedding
    db_student.face_embedding = encrypt_embedding(embedding_json)
    db_student.photo = "yes"
    db_student.face_enrolled_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(db_student)

    # 4. Refresh recognition service cache instantly
    try:
        from .recognition_service import recognition_service
        recognition_service.invalidate_cache(current_user.institution_id)
        recognition_service.load_student_records(db, institution_id=current_user.institution_id)
    except Exception as e:
        print(f"Failed to refresh recognition cache: {e}")

    # Optional: Save a copy of the face image for reference
    try:
        base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        data_dir = os.path.join(base_dir, "data", f"tenant_{current_user.institution_id}")
        os.makedirs(data_dir, exist_ok=True)
        file_name = f"user.{id}.1.jpg"
        file_path = os.path.join(data_dir, file_name)
        
        # Detect and crop aligned face to save a clear reference photo
        detector, recognizer = face_utils.get_face_engines()
        h, w = img.shape[:2]
        detector.setInputSize((w, h))
        retval, faces = detector.detect(img)
        if retval and faces is not None and len(faces) > 0:
            best_face = faces[np.argmax(faces[:, 14])] if len(faces) > 1 else faces[0]
            aligned_face = recognizer.alignCrop(img, best_face)
            cv2.imwrite(file_path, aligned_face)
    except Exception as img_err:
        print(f"Failed to save reference face image to disk: {img_err}")

    crud.create_audit_log(
        db, 
        log=schemas.AuditLogCreate(user_email=current_user.email, action=f"Face registered for student ID {id} by {current_user.email}."),
        institution_id=current_user.institution_id
    )
    return {"message": "Face registered successfully.", "filename": f"user.{id}.1.jpg"}

@router.get("/students/{id}/photo")
def get_student_photo(
    id: int,
    token: Optional[str] = Query(None),
    request: Request = None,
    db: Session = Depends(get_db)
):
    """Returns the registered biometric face photo or profile picture of the student."""
    student = db.query(models.StudentModel).filter(models.StudentModel.id == id).first()
    if not student:
        raise HTTPException(status_code=404, detail="Student not found.")

    # 1. Base64 profile_pic
    if student.profile_pic and student.profile_pic.startswith("data:image"):
        try:
            header, encoded = student.profile_pic.split(",", 1)
            mime = header.split(";")[0].split(":")[1]
            data = base64.b64decode(encoded)
            return Response(content=data, media_type=mime)
        except Exception:
            pass

    # 2. Check disk file for registered face crop
    base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    inst_id = student.institution_id or 1
    photo_path = os.path.join(base_dir, "data", f"tenant_{inst_id}", f"user.{id}.1.jpg")
    if os.path.exists(photo_path):
        return FileResponse(photo_path, media_type="image/jpeg")

    # 3. Fallback scan in all tenant directories
    data_dir = os.path.join(base_dir, "data")
    if os.path.exists(data_dir):
        for root, dirs, files in os.walk(data_dir):
            if f"user.{id}.1.jpg" in files:
                return FileResponse(os.path.join(root, f"user.{id}.1.jpg"), media_type="image/jpeg")

    raise HTTPException(status_code=404, detail="Student photo not found.")

@router.post("/students/train", status_code=status.HTTP_200_OK)
def trigger_training(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(security.get_current_user)
):
    """
    Model training is obsolete. Face recognition now runs instantly using Deep Learning SFace.
    """
    if current_user.role not in ["admin", "teacher"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Unauthorized access."
        )
    try:
        crud.create_audit_log(
            db, 
            log=schemas.AuditLogCreate(
                user_email=current_user.email, 
                action=f"Obsolete model training trigger checked by {current_user.email}."
            ),
            institution_id=current_user.institution_id
        )
        return {
            "message": "Deep Learning models are updated instantly on registration. No training required!",
            "total_samples": 1,
            "total_students": 1
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Training check failed: {str(e)}")

# --- User Self-Service Profile & Password ---
@router.put("/me", response_model=schemas.User)
def update_user_me(
    user_data: schemas.UserUpdate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(security.get_current_user)
):
    """
    Update current logged in user's own profile details (Admins/Teachers).
    """
    db_user = current_user
    
    if user_data.name is not None:
        db_user.name = user_data.name
    if user_data.email is not None:
        existing = db.query(models.User).filter(models.User.email == user_data.email, models.User.id != db_user.id).first()
        if existing:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Email already in use.")
        db_user.email = user_data.email
        
    # Map/Update subject if provided for the teacher role
    if db_user.role == "teacher":
        if user_data.subject_name or user_data.subject_code or user_data.subject_department:
            subject = db.query(models.Subject).filter(
                models.Subject.teacher_id == db_user.id,
                models.Subject.institution_id == db_user.institution_id
            ).first()
            if subject:
                if user_data.subject_name is not None:
                    subject.name = user_data.subject_name
                if user_data.subject_department is not None:
                    subject.department = user_data.subject_department
                if user_data.subject_code is not None:
                    existing_sub = db.query(models.Subject).filter(
                        models.Subject.code == user_data.subject_code,
                        models.Subject.institution_id == db_user.institution_id,
                        models.Subject.id != subject.id
                    ).first()
                    if existing_sub:
                        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Subject code already in use by another subject.")
                    subject.code = user_data.subject_code
                db.commit()
                db.refresh(subject)
            else:
                sub_name = user_data.subject_name or "New Subject"
                sub_code = user_data.subject_code or f"SUB-{db_user.id}"
                sub_dept = user_data.subject_department or "CSE"
                
                existing_sub = db.query(models.Subject).filter(
                    models.Subject.code == sub_code,
                    models.Subject.institution_id == db_user.institution_id
                ).first()
                if existing_sub:
                    existing_sub.teacher_id = db_user.id
                    existing_sub.name = sub_name
                    existing_sub.department = sub_dept
                    db.commit()
                    db.refresh(existing_sub)
                else:
                    db_sub = models.Subject(
                        name=sub_name,
                        code=sub_code,
                        department=sub_dept,
                        teacher_id=db_user.id,
                        institution_id=db_user.institution_id
                    )
                    db.add(db_sub)
                    db.commit()
                    db.refresh(db_sub)

    db.commit()
    db.refresh(db_user)
    
    # Attach subject properties for response serialization
    subject = db.query(models.Subject).filter(
        models.Subject.teacher_id == db_user.id,
        models.Subject.institution_id == db_user.institution_id
    ).first()
    db_user.subject_name = subject.name if subject else None
    db_user.subject_code = subject.code if subject else None
    db_user.subject_department = subject.department if subject else None

    crud.create_audit_log(
        db, 
        log=schemas.AuditLogCreate(user_email=db_user.email, action=f"User updated their own profile: {db_user.email}"),
        institution_id=db_user.institution_id
    )
    return db_user

@router.post("/me/change-password", response_model=schemas.User)
def change_user_password(
    data: schemas.UserChangePassword,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(security.get_current_user)
):
    """
    Change current logged in user's (Admin/Teacher) password.
    """
    rate_key = f"pwd_change:{current_user.role}:{current_user.id}"
    attempts = cache_service.rate_limit_get_attempts(rate_key, ttl=300)
    if attempts >= 5:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many failed password change attempts. Please try again in 5 minutes."
        )

    if not security.verify_password(data.old_password, current_user.password_hash):
        cache_service.rate_limit_record_attempt(rate_key, ttl=300)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Incorrect current password"
        )

    cache_service.rate_limit_reset(rate_key)
    current_user.password_hash = security.get_password_hash(data.new_password)
    db.commit()
    db.refresh(current_user)
    
    subject = db.query(models.Subject).filter(
        models.Subject.teacher_id == current_user.id,
        models.Subject.institution_id == current_user.institution_id
    ).first()
    current_user.subject_name = subject.name if subject else None
    current_user.subject_code = subject.code if subject else None
    current_user.subject_department = subject.department if subject else None
    
    crud.create_audit_log(
        db, 
        log=schemas.AuditLogCreate(user_email=current_user.email, action=f"User '{current_user.email}' changed their password."),
        institution_id=current_user.institution_id
    )
    return current_user


@router.post("/students/me/consent")
def record_student_consent(
    db: Session = Depends(get_db),
    current_student: models.StudentModel = Depends(security.get_current_student),
):
    current_student.consent_given = True
    current_student.consent_at = datetime.now(timezone.utc)
    db.commit()
    return {"message": "Consent recorded", "consent_at": current_student.consent_at.isoformat()}
@router.post("/students/me/revoke-consent")
def revoke_student_consent(
    db: Session = Depends(get_db),
    current_student: models.StudentModel = Depends(security.get_current_student),
):
    """GDPR/DPDP: Revoke biometric consent and delete face registration data, but keep student account."""
    institution_id = current_student.institution_id
    current_student.face_embedding = None
    current_student.photo = "no"
    current_student.consent_given = False
    current_student.consent_at = None
    db.commit()

    # Try to delete face reference image file
    try:
        base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        data_dir = os.path.join(base_dir, "data", f"tenant_{institution_id}")
        file_name = f"user.{current_student.id}.1.jpg"
        file_path = os.path.join(data_dir, file_name)
        if os.path.exists(file_path):
            os.remove(file_path)
    except Exception as e:
        print(f"Failed to delete reference face image file: {e}")

    from .recognition_service import recognition_service
    recognition_service.invalidate_cache(institution_id)
    try:
        recognition_service.load_student_records(db, institution_id=institution_id)
    except Exception as cache_err:
        print(f"Failed to reload student records cache: {cache_err}")

    crud.create_audit_log(
        db, 
        log=schemas.AuditLogCreate(
            user_email=current_student.email, 
            action=f"Student '{current_student.name}' (ID: {current_student.id}) revoked biometric consent and deleted their face profile."
        ),
        institution_id=institution_id
    )
    return {"message": "Biometric consent revoked and face data deleted successfully."}


@router.delete("/students/me/account")
def delete_student_account(
    db: Session = Depends(get_db),
    current_student: models.StudentModel = Depends(security.get_current_student),
):
    """GDPR/DPDP: delete student account and face data."""
    student_id = current_student.id
    institution_id = current_student.institution_id
    db.query(models.AttendanceModel).filter(
        models.AttendanceModel.id == str(student_id),
        models.AttendanceModel.institution_id == institution_id,
    ).delete()
    db.query(models.ParentAccount).filter(
        models.ParentAccount.student_id == student_id,
    ).delete()
    crud.delete_student(db, student_id, institution_id=institution_id)
    from .recognition_service import recognition_service
    recognition_service.invalidate_cache(institution_id)
    return {"message": "Account and biometric data deleted"}


# --- Leave Requests & Dynamic QR code ---

@router.post("/students/me/leave-requests", response_model=schemas.LeaveRequestResponse, status_code=status.HTTP_201_CREATED)
def apply_leave_request(
    payload: schemas.LeaveRequestCreate,
    db: Session = Depends(get_db),
    current_student: models.StudentModel = Depends(security.get_current_student)
):
    """Student applies for a new leave request."""
    now_utc = datetime.now(timezone.utc)
    new_leave = None
    try:
        new_leave = models.LeaveRequest(
            institution_id=current_student.institution_id,
            student_id=current_student.id,
            user_email=current_student.email,
            applicant_name=current_student.name,
            role="student",
            subject_id=payload.subject_id,
            start_date=payload.start_date,
            end_date=payload.end_date,
            leave_type=payload.leave_type or "Medical",
            reason=payload.reason,
            status="Pending",
            created_at=now_utc
        )
        db.add(new_leave)
        db.commit()
        db.refresh(new_leave)
    except Exception as col_err:
        db.rollback()
        # Fallback if DB table has not migrated new columns yet
        try:
            new_leave = models.LeaveRequest(
                institution_id=current_student.institution_id,
                student_id=current_student.id,
                subject_id=payload.subject_id,
                start_date=payload.start_date,
                end_date=payload.end_date,
                leave_type=payload.leave_type or "Medical",
                reason=payload.reason,
                status="Pending"
            )
            db.add(new_leave)
            db.commit()
            db.refresh(new_leave)
        except Exception as e:
            db.rollback()
            raise HTTPException(status_code=500, detail=f"Failed to submit leave request: {str(e)}")
    
    subject = db.query(models.Subject).filter(models.Subject.id == new_leave.subject_id).first() if new_leave.subject_id else None
    
    try:
        from .notifications import create_notification
        # 1. Notify Admins in institution
        create_notification(
            db=db,
            institution_id=current_student.institution_id,
            recipient_role="admin",
            category="LEAVE",
            title=f"New Student Leave Request #{new_leave.id}",
            message=f"{current_student.name} (Roll: {current_student.roll}) applied for leave ({payload.start_date} to {payload.end_date})",
            action_url="/#/leave-management"
        )
        
        # 2. Notify Relevant Subject / Department Teacher
        target_teacher_email = None
        if payload.subject_id and subject and subject.teacher_id:
            t = db.query(models.User).filter(models.User.id == subject.teacher_id).first()
            if t:
                target_teacher_email = t.email

        if not target_teacher_email and current_student.dep:
            dept_teacher = db.query(models.User).filter(
                models.User.institution_id == current_student.institution_id,
                models.User.role.in_(["teacher", "hod"]),
                models.User.department == current_student.dep
            ).first()
            if dept_teacher:
                target_teacher_email = dept_teacher.email

        create_notification(
            db=db,
            institution_id=current_student.institution_id,
            recipient_role="teacher",
            recipient_email=target_teacher_email,
            category="LEAVE",
            title=f"New Student Leave Request #{new_leave.id}",
            message=f"{current_student.name} (Roll: {current_student.roll}) applied for leave ({payload.start_date} to {payload.end_date})",
            action_url="/#/leave-management"
        )
    except Exception as n_err:
        logger.warn(f"Failed to create leave submission notifications: {n_err}")

    return schemas.LeaveRequestResponse(
        id=new_leave.id,
        student_id=new_leave.student_id,
        student_name=current_student.name,
        student_roll=current_student.roll,
        student_dep=current_student.dep,
        subject_id=new_leave.subject_id,
        subject_name=subject.name if subject else None,
        subject_code=subject.code if subject else None,
        start_date=new_leave.start_date,
        end_date=new_leave.end_date,
        leave_type=new_leave.leave_type or "Medical",
        reason=new_leave.reason,
        status=new_leave.status or "Pending",
        created_at=new_leave.created_at or now_utc
    )


@router.get("/students/me/leave-requests", response_model=List[schemas.LeaveRequestResponse])
def list_student_my_leaves(
    db: Session = Depends(get_db),
    current_student: models.StudentModel = Depends(security.get_current_student)
):
    """List leave requests applied by the current student."""
    leaves = db.query(models.LeaveRequest).filter(
        models.LeaveRequest.student_id == current_student.id,
        models.LeaveRequest.institution_id == current_student.institution_id
    ).order_by(models.LeaveRequest.created_at.desc()).all()
    
    subject_ids = [l.subject_id for l in leaves if l.subject_id]
    subjects = db.query(models.Subject).filter(
        models.Subject.id.in_(subject_ids)
    ).all() if subject_ids else []
    subject_map = {s.id: s for s in subjects}

    res = []
    for l in leaves:
        subject = subject_map.get(l.subject_id) if l.subject_id else None
        res.append(schemas.LeaveRequestResponse(
            id=l.id,
            student_id=l.student_id,
            student_name=current_student.name,
            student_roll=current_student.roll,
            student_dep=current_student.dep,
            subject_id=l.subject_id,
            subject_name=subject.name if subject else None,
            subject_code=subject.code if subject else None,
            start_date=l.start_date,
            end_date=l.end_date,
            leave_type=l.leave_type,
            reason=l.reason,
            status=l.status,
            reviewed_by=l.reviewed_by,
            reviewed_at=l.reviewed_at,
            created_at=l.created_at
        ))
    return res

@router.get("/leaves", response_model=List[schemas.LeaveRequestResponse])
def list_institution_leaves(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(security.get_current_user)
):
    """Admins & Teachers: List all leave requests for the institution."""
    if current_user.role not in ["admin", "teacher"]:
        raise HTTPException(status_code=403, detail="Not authorized.")
        
    if current_user.role == "teacher":
        teacher_subjects = db.query(models.Subject).filter(
            models.Subject.teacher_id == current_user.id,
            models.Subject.institution_id == current_user.institution_id
        ).all()
        teacher_subject_ids = [s.id for s in teacher_subjects]
        
        leaves = db.query(models.LeaveRequest).filter(
            models.LeaveRequest.institution_id == current_user.institution_id,
            models.LeaveRequest.subject_id.in_(teacher_subject_ids)
        ).order_by(models.LeaveRequest.status.desc(), models.LeaveRequest.created_at.desc()).all()
    else: # admin
        leaves = db.query(models.LeaveRequest).filter(
            models.LeaveRequest.institution_id == current_user.institution_id
        ).order_by(models.LeaveRequest.status.desc(), models.LeaveRequest.created_at.desc()).all()
    
    if not leaves:
        return []

    student_ids = list(set([l.student_id for l in leaves if l.student_id]))
    subject_ids = list(set([l.subject_id for l in leaves if l.subject_id]))

    students_map = {
        s.id: s for s in db.query(models.StudentModel).filter(models.StudentModel.id.in_(student_ids)).all()
    } if student_ids else {}

    subjects_map = {
        sub.id: sub for sub in db.query(models.Subject).filter(models.Subject.id.in_(subject_ids)).all()
    } if subject_ids else {}

    res = []
    for l in leaves:
        student = students_map.get(l.student_id)
        subject = subjects_map.get(l.subject_id)
        res.append(schemas.LeaveRequestResponse(
            id=l.id,
            student_id=l.student_id,
            student_name=student.name if student else "Unknown",
            student_roll=student.roll if student else "N/A",
            student_dep=student.dep if student else "N/A",
            subject_id=l.subject_id,
            subject_name=subject.name if subject else None,
            subject_code=subject.code if subject else None,
            start_date=l.start_date,
            end_date=l.end_date,
            leave_type=l.leave_type,
            reason=l.reason,
            status=l.status,
            reviewed_by=l.reviewed_by,
            reviewed_at=l.reviewed_at,
            created_at=l.created_at
        ))
    return res

@router.put("/leaves/{id}/review", response_model=schemas.LeaveRequestResponse)
def review_leave_request(
    id: int,
    payload: schemas.LeaveStatusUpdate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(security.get_current_user)
):
    """Admins & Teachers: Approve or Reject a student's leave request."""
    if current_user.role not in ["admin", "teacher"]:
        raise HTTPException(status_code=403, detail="Not authorized.")
        
    leave = db.query(models.LeaveRequest).filter(
        models.LeaveRequest.id == id,
        models.LeaveRequest.institution_id == current_user.institution_id
    ).first()
    if not leave:
        raise HTTPException(status_code=404, detail="Leave request not found.")
        
    decision = payload.status.strip().capitalize()
    if decision not in {"Approved", "Rejected"}:
        raise HTTPException(status_code=422, detail="Choose Approved or Rejected.")
    changed = db.query(models.LeaveRequest).filter_by(
        id=leave.id, institution_id=current_user.institution_id, status="Pending"
    ).update(dict(status=decision, reviewed_by=current_user.id,
                  reviewed_at=datetime.now(timezone.utc)), synchronize_session=False)
    db.refresh(leave)
    if not changed and leave.status != decision:
        raise HTTPException(status_code=409, detail="This leave request has already been reviewed.")
    
    student = db.query(models.StudentModel).filter(models.StudentModel.id == leave.student_id).first()
    if changed and student:
        from .notifications import create_notification
        create_notification(db=db, institution_id=leave.institution_id,
                            recipient_role="student", recipient_id=student.id,
                            recipient_email=student.email, category="LEAVE",
                            title=f"Leave request #{leave.id} {decision.lower()}",
                            message=f"Your leave for {leave.start_date} to {leave.end_date} was {decision.lower()}.",
                            action_url="/#/leave-management")
    db.commit()
    return schemas.LeaveRequestResponse(
        id=leave.id,
        student_id=leave.student_id,
        student_name=student.name if student else "Unknown",
        student_roll=student.roll if student else "N/A",
        student_dep=student.dep if student else "N/A",
        start_date=leave.start_date,
        end_date=leave.end_date,
        leave_type=leave.leave_type,
        reason=leave.reason,
        status=leave.status,
        reviewed_by=leave.reviewed_by,
        reviewed_at=leave.reviewed_at,
        created_at=leave.created_at
    )

@router.get("/students/me/qr-result")
def latest_qr_result(db: Session = Depends(get_db), current_student: models.StudentModel = Depends(security.get_current_student)):
    result = db.query(models.NotificationModel).filter_by(institution_id=current_student.institution_id,
        recipient_role="student", recipient_id=current_student.id, category="QR_CHECKIN"
    ).order_by(models.NotificationModel.id.desc()).first()
    return {"id": result.id, "title": result.title, "message": result.message} if result else {"id": 0}


@router.get("/students/me/qr-token")
def generate_student_qr_token(
    db: Session = Depends(get_db),
    current_student: models.StudentModel = Depends(security.get_current_student)
):
    """
    Generates a secure, single-use signed check-in token valid for 45 seconds with UUID4 jti,
    plus a rolling queue of upcoming single-use tokens for instant client auto-rotation.
    """
    from jose import jwt
    from .core import config
    import time, uuid

    now = int(time.time())
    ttl = 45

    def _mint(iat_ts: int, exp_ts: int) -> str:
        return jwt.encode({
            "jti": str(uuid.uuid4()),
            "iat": iat_ts,
            "exp": exp_ts,
            "student_id": current_student.id,
            "roll": current_student.roll,
            "name": current_student.name,
            "institution_id": current_student.institution_id,
            "purpose": "qr_checkin",
            "type": "qr_checkin"
        }, config.JWT_SECRET_KEY, algorithm=config.ALGORITHM)

    token = _mint(now, now + ttl)
    upcoming = [
        {
            "token": _mint(now + step * ttl, now + (step + 1) * ttl),
            "expires_in": (step + 1) * ttl,
            "ttl": ttl,
        }
        for step in range(1, 13)
    ]
    return {
        "token": token,
        "expires_in": ttl,
        "result_cursor": latest_qr_result(db, current_student)["id"],
        "upcoming": upcoming,
    }
