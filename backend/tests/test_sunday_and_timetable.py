"""Tests for Sunday Holiday Attendance Policy and 7-Day/Recess/Student Timetable."""
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
import pytest

from app import database, models, security
from app.database import Base, get_db
from app.main import app


SQLALCHEMY_DATABASE_URL = "sqlite:///:memory:"
engine = create_engine(
    SQLALCHEMY_DATABASE_URL,
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


@pytest.fixture
def sunday_timetable_client(monkeypatch):
    monkeypatch.setattr(database, "engine", engine)
    monkeypatch.setattr(database, "SessionLocal", TestingSessionLocal)

    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    db = TestingSessionLocal()

    inst = models.Institution(id=1, name="Golden Gate Tech", slug="ggt", is_active=True)
    db.add(inst)
    db.add(models.Department(id=1, institution_id=1, name="Civil Engineering", code="CE"))
    db.add(models.Department(id=2, institution_id=1, name="Computer Science", code="CSE"))

    admin = models.User(
        id=1, institution_id=1, name="Admin One", email="admin@ggt.edu",
        password_hash=security.get_password_hash("Admin@123"), role="admin", is_active=True
    )
    teacher = models.User(
        id=2, institution_id=1, name="Prof. Roy", email="roy@ggt.edu",
        password_hash=security.get_password_hash("Teacher@123"), role="teacher",
        department="Civil Engineering", is_active=True
    )
    student_ce = models.StudentModel(
        id=101, institution_id=1, name="Aarav Civil", email="aarav@ggt.edu",
        roll="CE01", dep="Civil Engineering"
    )
    sub_ce = models.Subject(
        id=10, institution_id=1, name="Structural Analysis", code="CE301",
        department="Civil Engineering", teacher_id=2
    )
    sub_cse = models.Subject(
        id=11, institution_id=1, name="Operating Systems", code="CS301",
        department="Computer Science", teacher_id=2
    )
    db.add_all([admin, teacher, student_ce, sub_ce, sub_cse])
    db.commit()

    def override_get_db():
        s = TestingSessionLocal()
        try:
            yield s
        finally:
            s.close()

    app.dependency_overrides[get_db] = override_get_db
    client = TestClient(app)

    tokens = {
        "admin": security.create_access_token({"sub": "admin@ggt.edu", "role": "admin", "institution_id": 1}),
        "teacher": security.create_access_token({"sub": "roy@ggt.edu", "role": "teacher", "institution_id": 1}),
        "student": security.create_access_token({"sub": "aarav@ggt.edu", "role": "student", "institution_id": 1}),
    }
    yield client, tokens, db
    app.dependency_overrides.clear()
    db.close()
    Base.metadata.drop_all(bind=engine)


def test_sunday_attendance_blocked_by_default_and_toggled_by_admin(sunday_timetable_client):
    client, tokens, _ = sunday_timetable_client
    h_admin = {"Authorization": f"Bearer {tokens['admin']}"}
    h_teacher = {"Authorization": f"Bearer {tokens['teacher']}"}
    h_student = {"Authorization": f"Bearer {tokens['student']}"}

    # 1. Policy defaults to allow_sunday_attendance=False for all roles
    pol_student = client.get("/api/v1/settings/campus-policy", headers=h_student)
    assert pol_student.status_code == 200
    assert pol_student.json()["allow_sunday_attendance"] is False

    # 2. Sunday manual attendance (2026-11-29 is Sunday) is rejected with 403
    sunday_payload = {
        "records": [{
            "student_id": 101,
            "attendance_status": "Present",
            "subject_id": 10,
            "custom_date": "2026-11-29",
        }]
    }
    blocked_res = client.post("/api/v1/attendance/manual", json=sunday_payload, headers=h_teacher)
    assert blocked_res.status_code == 403
    assert "Sunday" in blocked_res.json()["detail"]

    # 3. Weekday attendance (2026-11-26 is Thursday) succeeds while Sunday stays closed
    weekday_res = client.post(
        "/api/v1/attendance/manual",
        json={
            "records": [{
                "student_id": 101,
                "attendance_status": "Present",
                "subject_id": 10,
                "custom_date": "2026-11-26",
            }]
        },
        headers=h_teacher,
    )
    assert weekday_res.status_code == 200
    assert weekday_res.json()["success_count"] == 1

    # 4. Non-admin cannot toggle Emergency Sunday Attendance
    forbidden_toggle = client.put(
        "/api/v1/settings/campus-policy",
        json={"allow_sunday_attendance": True},
        headers=h_teacher,
    )
    assert forbidden_toggle.status_code == 403

    # 5. Admin enables Emergency Sunday Attendance -> Sunday attendance works
    enable_res = client.put(
        "/api/v1/settings/campus-policy",
        json={"allow_sunday_attendance": True},
        headers=h_admin,
    )
    assert enable_res.status_code == 200
    assert enable_res.json()["allow_sunday_attendance"] is True

    allowed_res = client.post("/api/v1/attendance/manual", json=sunday_payload, headers=h_admin)
    assert allowed_res.status_code == 200
    assert allowed_res.json()["success_count"] == 1

    # 6. Admin restores Sunday Holiday lock -> blocked again
    lock_res = client.put(
        "/api/v1/settings/campus-policy",
        json={"allow_sunday_attendance": False},
        headers=h_admin,
    )
    assert lock_res.status_code == 200
    assert lock_res.json()["allow_sunday_attendance"] is False

    reblocked_res = client.post("/api/v1/attendance/manual", json=sunday_payload, headers=h_admin)
    assert reblocked_res.status_code == 403


def test_seven_day_recess_custom_time_edit_delete_and_student_visibility(sunday_timetable_client):
    client, tokens, _ = sunday_timetable_client
    h_admin = {"Authorization": f"Bearer {tokens['admin']}"}
    h_student = {"Authorization": f"Bearer {tokens['student']}"}

    # 1. Create custom 10:00-17:00 class on Saturday for Civil Engineering
    sat_res = client.post(
        "/api/v1/schedules",
        json={
            "slot_type": "class",
            "subject_id": 10,
            "day_of_week": "Saturday",
            "start_time": "10:00",
            "end_time": "17:00",
        },
        headers=h_admin,
    )
    assert sat_res.status_code == 201, sat_res.text
    sat_data = sat_res.json()
    assert sat_data["day_of_week"] == "Saturday"
    assert sat_data["start_time"] == "10:00"
    assert sat_data["end_time"] == "17:00"

    # 2. Create a Recess / Break slot on Sunday (no subject_id needed)
    recess_res = client.post(
        "/api/v1/schedules",
        json={
            "slot_type": "recess",
            "title": "Lunch Recess",
            "day_of_week": "Sunday",
            "start_time": "13:00",
            "end_time": "14:00",
        },
        headers=h_admin,
    )
    assert recess_res.status_code == 201, recess_res.text
    recess_data = recess_res.json()
    assert recess_data["slot_type"] == "recess"
    assert recess_data["subject_id"] is None
    assert recess_data["subject_name"] == "Lunch Recess"

    # 3. Create CSE class on Monday (should NOT appear for Civil student)
    cse_res = client.post(
        "/api/v1/schedules",
        json={
            "slot_type": "class",
            "subject_id": 11,
            "day_of_week": "Monday",
            "start_time": "15:00",
            "end_time": "17:00",
        },
        headers=h_admin,
    )
    assert cse_res.status_code == 201

    # 4. Edit Saturday schedule timing & update title
    upd_res = client.put(
        f"/api/v1/schedules/{sat_data['id']}",
        json={"start_time": "10:30", "end_time": "16:30"},
        headers=h_admin,
    )
    assert upd_res.status_code == 200, upd_res.text
    assert upd_res.json()["start_time"] == "10:30"
    assert upd_res.json()["end_time"] == "16:30"

    # 5. Student fetches timetable -> sees Civil class + Campus Recess, NOT CSE class
    stu_list = client.get("/api/v1/schedules", headers=h_student)
    assert stu_list.status_code == 200, stu_list.text
    items = stu_list.json()
    ids = {item["id"] for item in items}
    assert sat_data["id"] in ids
    assert recess_data["id"] in ids
    assert cse_res.json()["id"] not in ids

    # 6. Admin deletes a slot cleanly
    del_res = client.delete(f"/api/v1/schedules/{cse_res.json()['id']}", headers=h_admin)
    assert del_res.status_code == 200
    admin_after = client.get("/api/v1/schedules", headers=h_admin).json()
    assert all(item["id"] != cse_res.json()["id"] for item in admin_after)
