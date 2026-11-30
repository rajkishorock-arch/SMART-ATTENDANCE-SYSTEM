import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.main import app
from app.database import Base, get_db
from app import models, security

SQLALCHEMY_DATABASE_URL = "sqlite:///:memory:"

engine = create_engine(
    SQLALCHEMY_DATABASE_URL,
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

@pytest.fixture
def test_db():
    Base.metadata.create_all(bind=engine)
    db = TestingSessionLocal()

    inst = models.Institution(id=1, name="Apex Institute", slug="apex", is_active=True)
    admin = models.User(
        id=1, institution_id=1, name="Apex Admin", email="admin@apex.edu",
        password_hash=security.get_password_hash("admin123"), role="admin", is_active=True
    )
    student_user = models.User(
        id=2, institution_id=1, name="Apex Student", email="student@apex.edu",
        password_hash=security.get_password_hash("stud123"), role="student", is_active=True
    )
    db.add_all([inst, admin, student_user])
    db.commit()
    yield db
    db.close()
    Base.metadata.drop_all(bind=engine)


@pytest.fixture
def client(test_db):
    def override_get_db():
        try:
            yield test_db
        finally:
            pass
    app.dependency_overrides[get_db] = override_get_db
    yield TestClient(app)
    app.dependency_overrides.clear()


def test_security_headers_present(client):
    res = client.get("/")
    assert res.status_code == 200
    assert res.headers.get("X-Content-Type-Options") == "nosniff"
    assert res.headers.get("X-Frame-Options") == "DENY"
    assert "Strict-Transport-Security" in res.headers
    assert res.headers.get("Referrer-Policy") == "strict-origin-when-cross-origin"


def test_deep_health_check(client):
    res = client.get("/api/v1/health/deep")
    assert res.status_code == 200
    data = res.json()
    assert data.get("error") is None, f"Error details: {data}"
    assert data["status"] == "healthy"
    assert "subsystems" in data
    assert data["subsystems"]["database"]["status"] == "UP"
    assert data["subsystems"]["tenancy"]["status"] == "UP"
    assert data["subsystems"]["audit_engine"]["status"] == "UP"


def test_system_backup_endpoint(client):
    admin_token = security.create_access_token(
        data={"sub": "admin@apex.edu", "role": "admin", "institution_id": 1}
    )
    admin_headers = {"Authorization": f"Bearer {admin_token}"}

    student_token = security.create_access_token(
        data={"sub": "student@apex.edu", "role": "student", "institution_id": 1}
    )
    student_headers = {"Authorization": f"Bearer {student_token}"}

    # Student forbidden
    bad_res = client.post("/api/v1/system/backup", headers=student_headers)
    assert bad_res.status_code == 403

    # Admin allowed
    good_res = client.post("/api/v1/system/backup", headers=admin_headers)
    assert good_res.status_code == 200
    assert good_res.json()["success"] is True


def test_update_schema_idempotent():
    from app.core.lifecycle import update_schema
    # Must succeed cleanly without raising on repetitive runs (e.g. cold restart)
    update_schema()
    update_schema()


def test_mark_present_student_absent_and_restore(client, test_db):
    from datetime import datetime
    today_dmy = datetime.now().strftime("%d/%m/%Y")
    student = models.StudentModel(
        id=501, institution_id=1, name="Ravi Kumar", roll="R-501", dep="CSE",
        email="ravi501@apex.edu", photo="yes"
    )
    att = models.AttendanceModel(
        id="501", institution_id=1, roll="R-501", name="Ravi Kumar", department="CSE",
        time="09:12:00", date=today_dmy, attendance="Present", verification_method="FACE_MATCH"
    )
    test_db.add_all([student, att])
    test_db.commit()
    test_db.refresh(att)

    admin_token = security.create_access_token(
        data={"sub": "admin@apex.edu", "role": "admin", "institution_id": 1}
    )
    headers = {"Authorization": f"Bearer {admin_token}"}

    # Flip Present -> Late first
    res_late = client.put(
        "/api/v1/attendance/status",
        json={"record_id": att.record_id, "student_id": 501, "attendance_status": "Late"},
        headers=headers,
    )
    assert res_late.status_code == 200
    assert res_late.json()["attendance"] == "Late"

    # Mark Absent by record_id -> deletes the record completely from logs/history
    res_abs = client.put(
        "/api/v1/attendance/status",
        json={"record_id": att.record_id, "student_id": 501, "attendance_status": "Absent"},
        headers=headers,
    )
    assert res_abs.status_code == 200
    assert res_abs.json()["deleted"] is True
    assert res_abs.json()["attendance"] == "Absent"

    # Deleted record must not remain anywhere in /attendance/logs
    all_logs = client.get("/api/v1/attendance/logs", headers=headers).json()
    assert not any(l["record_id"] == att.record_id for l in all_logs)


def test_bulk_manual_attendance_and_fast_rehash(client, test_db):
    from datetime import datetime
    today_iso = datetime.now().strftime("%Y-%m-%d")
    sub = models.Subject(id=88, institution_id=1, name="Networks", code="CS-88", department="CSE", teacher_id=1)
    st1 = models.StudentModel(id=601, institution_id=1, name="Bulk One", roll="B-601", dep="CSE", photo="yes")
    st2 = models.StudentModel(id=602, institution_id=1, name="Bulk Two", roll="B-602", dep="CSE", photo="yes")
    test_db.add_all([sub, st1, st2])
    # Allow Sunday execution for automated CI runs on Sunday
    test_db.add(models.CampusSecurityPolicy(institution_id=1, allow_sunday_attendance=True))
    test_db.commit()

    admin_token = security.create_access_token(
        data={"sub": "admin@apex.edu", "role": "admin", "institution_id": 1}
    )
    res = client.post(
        "/api/v1/attendance/manual",
        json={
            "records": [
                {"student_id": 601, "attendance_status": "Present", "subject_id": 88, "custom_date": today_iso, "period": "Period 1"},
                {"student_id": 602, "attendance_status": "Absent", "subject_id": 88, "custom_date": today_iso, "period": "Period 1"},
            ]
        },
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["success_count"] == 2
    assert body["fail_count"] == 0

    # Student 601 (Present) exists; Student 602 (Absent) must not create a history row
    assert test_db.query(models.AttendanceModel).filter(models.AttendanceModel.id == 601).count() == 1
    assert test_db.query(models.AttendanceModel).filter(models.AttendanceModel.id == 602).count() == 0

    # Now mark Student 601 Absent via bulk /manual -> existing Present record must be deleted
    res_del = client.post(
        "/api/v1/attendance/manual",
        json={
            "records": [
                {"student_id": 601, "attendance_status": "Absent", "subject_id": 88, "custom_date": today_iso, "period": "Period 1"},
            ]
        },
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert res_del.status_code == 200
    assert test_db.query(models.AttendanceModel).filter(models.AttendanceModel.id == 601).count() == 0

    # Verify legacy 600k hash still validates and signals rehash to PBKDF2_ITERATIONS
    import hashlib
    salt = b"\x01" * 16
    legacy_key = hashlib.pbkdf2_hmac("sha256", b"secret123", salt, 600000)
    legacy_hash = f"pbkdf2_sha256$600000${salt.hex()}${legacy_key.hex()}"
    assert security.verify_password("secret123", legacy_hash) is True
    assert security.needs_rehash(legacy_hash) is True
    fast_hash = security.get_password_hash("secret123")
    assert security.needs_rehash(fast_hash) is False


def test_delete_department_with_reassign_and_force(client, test_db):
    ce = models.Department(id=10, institution_id=1, name="CE", code="283")
    cse = models.Department(id=11, institution_id=1, name="CSE(IOT)", code="101")
    st = models.StudentModel(id=701, institution_id=1, name="Branch Student", roll="C-701", dep="CE", photo="no")
    sub = models.Subject(id=99, institution_id=1, name="Physics", code="10244", department="CE")
    test_db.add_all([ce, cse, st, sub])
    test_db.commit()

    admin_token = security.create_access_token(
        data={"sub": "admin@apex.edu", "role": "admin", "institution_id": 1}
    )
    headers = {"Authorization": f"Bearer {admin_token}", "X-Master-Password": "master"}

    # Strict default still returns 409 without reassign_to or force
    blocked = client.delete("/api/v1/departments/10", headers=headers)
    assert blocked.status_code == 409

    # Reassign CE -> CSE(IOT) and delete CE cleanly
    reassigned = client.delete("/api/v1/departments/10?reassign_to=CSE(IOT)", headers=headers)
    assert reassigned.status_code == 200
    assert reassigned.json()["reassigned_to"] == "CSE(IOT)"
    test_db.expire_all()
    assert test_db.get(models.Department, 10) is None
    assert test_db.get(models.StudentModel, 701).dep == "CSE(IOT)"
    assert test_db.get(models.Subject, 99).department == "CSE(IOT)"

    # Force-delete remaining branch -> marks linked student/subject as Unassigned
    forced = client.delete("/api/v1/departments/11?force=true", headers=headers)
    assert forced.status_code == 200
    assert forced.json()["reassigned_to"] == "Unassigned"
    test_db.expire_all()
    assert test_db.get(models.Department, 11) is None
    assert test_db.get(models.StudentModel, 701).dep == "Unassigned"
    assert test_db.get(models.Subject, 99).department == "Unassigned"


def test_cross_role_signup_blocks_duplicate_email(client, test_db):
    inst = test_db.get(models.Institution, 1)
    teacher = models.User(
        institution_id=1,
        name="Babli Teacher",
        email="babli@gmail.com",
        password_hash=security.get_password_hash("Pass1234!"),
        role="teacher",
        department="CSE",
        is_active=True,
    )
    student = models.StudentModel(
        id=801,
        institution_id=1,
        name="Existing Student",
        email="onlystudent@apex.edu",
        roll="S-801",
        dep="CSE",
        photo="no",
    )
    test_db.add_all([teacher, student])
    test_db.commit()

    # Teacher email must NOT be allowed to register as a student
    res_st = client.post(
        "/api/v1/auth/register/student",
        json={
            "institution_code": inst.slug,
            "name": "Duplicate Student",
            "email": "Babli@gmail.com",
            "password": "Password123!",
            "roll": "S-802",
            "dep": "CSE",
            "course": "B.Tech",
            "year": "1st Year",
            "semester": "1st",
        },
    )
    assert res_st.status_code == 400
    assert test_db.query(models.StudentModel).filter(models.StudentModel.email == "babli@gmail.com").count() == 0

    # Student email must NOT be allowed to register as a teacher
    res_tc = client.post(
        "/api/v1/auth/register/teacher",
        json={
            "institution_code": inst.slug,
            "name": "Duplicate Teacher",
            "email": "onlystudent@apex.edu",
            "password": "Password123!",
            "department": "CSE",
        },
    )
    assert res_tc.status_code == 400
    assert test_db.query(models.User).filter(models.User.email == "onlystudent@apex.edu").count() == 0


def test_teacher_signup_requires_admin_approval(client, test_db):
    inst = test_db.get(models.Institution, 1)

    reg = client.post(
        "/api/v1/auth/register/teacher",
        json={
            "institution_code": inst.slug,
            "name": "Pending Teacher",
            "email": "pending.teacher@apex.edu",
            "password": "Password123!",
            "department": "CSE",
        },
    )
    assert reg.status_code == 201
    reg_body = reg.json()
    assert reg_body["pending_approval"] is True
    teacher_id = reg_body["user_id"]

    # Login before approval must fail with 403 pending approval
    login_before = client.post(
        "/api/v1/auth/token",
        data={"username": "pending.teacher@apex.edu", "password": "Password123!"},
        headers={"X-Tenant-Slug": inst.slug},
    )
    assert login_before.status_code == 403
    assert "pending administrator approval" in login_before.json()["detail"].lower()

    # Admin approves teacher account
    admin_token = security.create_access_token(
        data={"sub": "admin@apex.edu", "role": "admin", "institution_id": 1}
    )
    approve = client.post(
        f"/api/v1/users/{teacher_id}/approve",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert approve.status_code == 200
    assert approve.json()["is_active"] is True

    # Login after approval succeeds
    login_after = client.post(
        "/api/v1/auth/token",
        data={"username": "pending.teacher@apex.edu", "password": "Password123!"},
        headers={"X-Tenant-Slug": inst.slug},
    )
    assert login_after.status_code == 200
    assert "access_token" in login_after.json()


def test_teacher_student_directory_strict_branch_scoping(client, test_db):
    aiml_teacher = models.User(
        institution_id=1,
        name="AIML Teacher",
        email="aiml.teacher@apex.edu",
        password_hash=security.get_password_hash("Pass1234!"),
        role="teacher",
        department="CSE(AI&ML)",
        is_active=True,
    )
    mech_teacher = models.User(
        institution_id=1,
        name="MECH Teacher",
        email="mech.teacher@apex.edu",
        password_hash=security.get_password_hash("Pass1234!"),
        role="teacher",
        department="MECH",
        is_active=True,
    )
    st_aiml = models.StudentModel(id=901, institution_id=1, name="AIML Student", roll="AI-901", dep="CSE(AI&ML)", course="B.Tech", year="1st Year", semester="1st", email="aiml.st@apex.edu", photo="no")
    st_iot = models.StudentModel(id=902, institution_id=1, name="IOT Student", roll="IO-902", dep="CSE(IOT)", course="B.Tech", year="1st Year", semester="1st", email="iot.st@apex.edu", photo="no")
    test_db.add_all([aiml_teacher, mech_teacher, st_aiml, st_iot])
    test_db.commit()

    aiml_token = security.create_access_token(
        data={"sub": "aiml.teacher@apex.edu", "role": "teacher", "institution_id": 1}
    )
    res_aiml = client.get("/api/v1/users/students", headers={"Authorization": f"Bearer {aiml_token}"})
    assert res_aiml.status_code == 200
    names_aiml = [s["name"] for s in res_aiml.json()]
    assert "AIML Student" in names_aiml
    assert "IOT Student" not in names_aiml

    mech_token = security.create_access_token(
        data={"sub": "mech.teacher@apex.edu", "role": "teacher", "institution_id": 1}
    )
    res_mech = client.get("/api/v1/users/students", headers={"Authorization": f"Bearer {mech_token}"})
    assert res_mech.status_code == 200
    assert res_mech.json() == []
