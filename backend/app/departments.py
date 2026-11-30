from fastapi import APIRouter, Depends, HTTPException, status, Request
from sqlalchemy.orm import Session
from typing import List, Optional

from . import models, schemas, security
from .database import get_db
from .users import verify_master_password

router = APIRouter()


@router.get("/public")
def list_public_departments(
    slug: str = "default",
    db: Session = Depends(get_db),
):
    """Publicly list registered branches/departments for an active institution slug during signup."""
    clean_slug = (slug or "default").strip().lower()
    if not clean_slug:
        return {
            "found": False,
            "institution_name": None,
            "slug": "",
            "departments": [],
        }

    inst = (
        db.query(models.Institution)
        .filter(
            models.Institution.slug.ilike(clean_slug),
            models.Institution.is_active == True,
        )
        .first()
    )
    if not inst:
        return {
            "found": False,
            "institution_name": None,
            "slug": clean_slug,
            "departments": [],
        }

    depts = (
        db.query(models.Department)
        .filter(models.Department.institution_id == inst.id)
        .order_by(models.Department.name.asc())
        .all()
    )
    return {
        "found": True,
        "institution_name": inst.app_name or inst.name,
        "slug": inst.slug,
        "departments": [
            {"id": d.id, "name": d.name, "code": d.code or ""}
            for d in depts
        ],
    }


@router.get("/", response_model=List[schemas.Department])
def list_departments(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(security.get_current_user)
):
    """
    List all departments registered for the current admin's institution.
    """
    return db.query(models.Department).filter(
        models.Department.institution_id == current_user.institution_id
    ).order_by(models.Department.name.asc()).all()

@router.post("/", response_model=schemas.Department, status_code=status.HTTP_201_CREATED)
def create_department(
    payload: schemas.DepartmentCreate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(security.get_current_user)
):
    """
    Add a new department. Requires master password verification.
    """
    if current_user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only administrators can manage departments."
        )
        
    # Verify master password (matches college master password or developer key)
    if not verify_master_password(db, request, current_user.institution_id):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid Master Password! Verification is required to add departments."
        )
        
    name_clean = payload.name.strip()
    if not name_clean:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Department name cannot be empty."
        )
        
    # Check for duplicate name
    existing = db.query(models.Department).filter(
        models.Department.institution_id == current_user.institution_id,
        models.Department.name.ilike(name_clean)
    ).first()
    
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Department '{name_clean}' already exists."
        )

    code_clean = payload.code.strip() if payload.code else None
    if code_clean:
        existing_code = db.query(models.Department).filter(
            models.Department.institution_id == current_user.institution_id,
            models.Department.code.ilike(code_clean)
        ).first()
        if existing_code:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Department code '{code_clean}' is already used by '{existing_code.name}'."
            )

    new_dept = models.Department(
        institution_id=current_user.institution_id,
        name=name_clean,
        code=code_clean
    )
    db.add(new_dept)
    db.commit()
    db.refresh(new_dept)
    return new_dept

@router.delete("/{id}", status_code=status.HTTP_200_OK)
def delete_department(
    id: int,
    request: Request,
    reassign_to: Optional[str] = None,
    force: bool = False,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(security.get_current_user)
):
    """
    Remove a department. Requires master password verification.
    Supports `reassign_to=<branch>` to move linked students/subjects to another branch,
    or `force=true` to mark linked students/subjects as 'Unassigned'.
    """
    if current_user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only administrators can manage departments."
        )
        
    # Verify master password
    if not verify_master_password(db, request, current_user.institution_id):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid Master Password! Verification is required to delete departments."
        )
        
    dept = db.query(models.Department).filter(
        models.Department.id == id,
        models.Department.institution_id == current_user.institution_id
    ).first()
    
    if not dept:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Department not found."
        )
        
    aliases = [name for name in (dept.name, dept.code) if name]
    has_students = bool(aliases and db.query(models.StudentModel.id).filter(
        models.StudentModel.institution_id == current_user.institution_id,
        models.StudentModel.dep.in_(aliases)
    ).first())
    has_subjects = bool(aliases and db.query(models.Subject.id).filter(
        models.Subject.institution_id == current_user.institution_id,
        models.Subject.department.in_(aliases)
    ).first())

    final_target = None
    if has_students or has_subjects:
        if reassign_to and reassign_to.strip():
            target_clean = reassign_to.strip()
            all_other_depts = db.query(models.Department).filter(
                models.Department.institution_id == current_user.institution_id,
                models.Department.id != id
            ).all()
            matched_target = next(
                (
                    d for d in all_other_depts
                    if (d.name or "").strip().casefold() == target_clean.casefold()
                    or (d.code or "").strip().casefold() == target_clean.casefold()
                ),
                None,
            )
            if not matched_target:
                raise HTTPException(400, f"Target branch '{target_clean}' was not found in this institution.")
            final_target = matched_target.name
        elif force:
            final_target = "Unassigned"
        else:
            raise HTTPException(409, "Reassign this branch's students and subjects before removing it.")

        if has_students:
            db.query(models.StudentModel).filter(
                models.StudentModel.institution_id == current_user.institution_id,
                models.StudentModel.dep.in_(aliases)
            ).update({models.StudentModel.dep: final_target}, synchronize_session=False)
        if has_subjects:
            db.query(models.Subject).filter(
                models.Subject.institution_id == current_user.institution_id,
                models.Subject.department.in_(aliases)
            ).update({models.Subject.department: final_target}, synchronize_session=False)

    db.delete(dept)
    db.commit()

    try:
        from . import crud, cache_service
        from .recognition_service import recognition_service
        crud._dept_aliases_cache.clear()
        recognition_service.invalidate_cache(current_user.institution_id)
        cache_service.cache_delete_pattern(f"stats:inst_{current_user.institution_id}")
        cache_service.cache_delete_pattern(f"logs:inst_{current_user.institution_id}")
        cache_service.cache_delete_pattern(f"sessions:inst_{current_user.institution_id}")
    except Exception:
        pass

    return {
        "message": "Department deleted successfully.",
        "reassigned_to": final_target,
    }
