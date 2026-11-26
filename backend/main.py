import re
import secrets
import sqlite3
from contextlib import asynccontextmanager
from typing import Any

from fastapi import Depends, FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

from auth import get_current_user, require_admin, verify_firebase_google_token
from database import (
    create_attendance_log,
    create_otp_code,
    create_registered_user,
    create_session,
    create_student,
    delete_registered_user,
    delete_session,
    delete_student,
    find_duplicate_student,
    get_all_students,
    get_attendance_logs,
    get_registered_user_by_user_id,
    get_student_count,
    init_db,
    list_registered_users,
    verify_otp_code,
)
from face_engine import (
    extract_averaged_embedding,
    init_face_engine,
    match_classroom_photos,
)
from whatsapp_otp import (
    is_whatsapp_api_configured,
    normalize_whatsapp_digits,
    send_whatsapp_otp,
)

MAX_STUDENTS = 10


@asynccontextmanager
async def lifespan(_: FastAPI):
    """Initialize SQLite schema and InsightFace model once on server startup."""
    init_db()
    init_face_engine()
    yield


app = FastAPI(
    title="AI Classroom Attendance Test System",
    version="1.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "https://rohit-x5.github.io",
    ],
    allow_origin_regex=r"https://.*\.ngrok-free\.(dev|app)",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class AdminLoginRequest(BaseModel):
    id_token: str = Field(..., min_length=10)


class CreateUserRequest(BaseModel):
    user_id: str = Field(..., min_length=2, max_length=40)
    whatsapp_no: str = Field(..., min_length=8, max_length=24)
    name: str = Field(default="", max_length=80)


class OtpRequestPayload(BaseModel):
    user_id: str = Field(..., min_length=2, max_length=40)


class OtpVerifyPayload(BaseModel):
    user_id: str = Field(..., min_length=2, max_length=40)
    otp: str = Field(..., min_length=4, max_length=10)


class AttendanceSaveRequest(BaseModel):
    subject: str = Field(..., min_length=1, max_length=120)
    faculty_email: str | None = Field(default=None, max_length=254)
    present_roll_nos: list[str]
    absent_roll_nos: list[str]
    date: str | None = None


@app.get("/api/health")
def health_check():
    return {"status": "ok"}


# ---------------------------------------------------------------------------
# Authentication Routes (Admin Google Login + User WhatsApp OTP Login)
# ---------------------------------------------------------------------------


@app.post("/api/auth/admin-login")
def admin_login(payload: AdminLoginRequest):
    fb_user = verify_firebase_google_token(payload.id_token)
    email = fb_user["email"]
    return create_session(
        role="admin",
        owner_id=email,
        user_id=email,
        display_name=fb_user["name"],
        contact=email,
    )


@app.post("/api/auth/user/request-otp")
def request_user_otp(payload: OtpRequestPayload):
    user = get_registered_user_by_user_id(payload.user_id)
    if not user:
        raise HTTPException(
            status_code=404,
            detail="User ID not found. Ask your Admin to register your ID first.",
        )

    otp = f"{secrets.randbelow(900000) + 100000}"
    create_otp_code(user["user_id"], otp, ttl_minutes=5)

    try:
        delivery = send_whatsapp_otp(
            whatsapp_no=user["whatsapp_no"],
            user_id=user["user_id"],
            otp=otp,
        )
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    return {
        "message": f"OTP generated for {user['user_id']}.",
        "user_id": user["user_id"],
        **delivery,
    }


@app.post("/api/auth/user/verify-otp")
def verify_user_otp(payload: OtpVerifyPayload):
    user = get_registered_user_by_user_id(payload.user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User ID not found.")

    ok, err_msg = verify_otp_code(user["user_id"], payload.otp)
    if not ok:
        raise HTTPException(status_code=400, detail=err_msg)

    return create_session(
        role="user",
        owner_id=f"user:{user['user_id']}",
        user_id=user["user_id"],
        display_name=user["name"] or user["user_id"],
        contact=user["whatsapp_no"],
    )


@app.get("/api/auth/me")
def get_me(current_user: dict[str, Any] = Depends(get_current_user)):
    return {"user": current_user}


@app.post("/api/auth/logout")
def logout(current_user: dict[str, Any] = Depends(get_current_user)):
    delete_session(current_user["token"])
    return {"logged_out": True}


# ---------------------------------------------------------------------------
# Admin User Management Routes
# ---------------------------------------------------------------------------


@app.get("/api/admin/users")
def admin_list_users(_: dict[str, Any] = Depends(require_admin)):
    return {
        "users": list_registered_users(),
        "whatsapp_configured": is_whatsapp_api_configured(),
    }


@app.post("/api/admin/users")
def admin_create_user(
    payload: CreateUserRequest,
    admin: dict[str, Any] = Depends(require_admin),
):
    clean_id = payload.user_id.strip()
    if not re.match(r"^[A-Za-z0-9._-]+$", clean_id):
        raise HTTPException(
            status_code=400,
            detail="User ID can only contain letters, numbers, dots, hyphens, and underscores.",
        )

    digits = normalize_whatsapp_digits(payload.whatsapp_no)
    if len(digits) < 10 or len(digits) > 15:
        raise HTTPException(
            status_code=400,
            detail="Enter a valid WhatsApp number with country code (10–15 digits, e.g., +919876543210).",
        )

    normalized_wa = f"+{digits}"
    try:
        created = create_registered_user(
            user_id=clean_id,
            whatsapp_no=normalized_wa,
            created_by_admin=admin["user_id"],
            name=payload.name,
        )
    except sqlite3.IntegrityError as exc:
        raise HTTPException(
            status_code=409,
            detail=f"User ID '{clean_id}' is already registered.",
        ) from exc

    return {"user": created}


@app.delete("/api/admin/users/{record_id}")
def admin_remove_user(
    record_id: int,
    _: dict[str, Any] = Depends(require_admin),
):
    if not delete_registered_user(record_id):
        raise HTTPException(status_code=404, detail="Registered user not found.")
    return {"deleted": True, "id": record_id}


# ---------------------------------------------------------------------------
# Students (Shared Directory) & Attendance Routes (Isolated Logs per User)
# ---------------------------------------------------------------------------


@app.get("/api/students")
def list_students(_: dict[str, Any] = Depends(get_current_user)):
    students = get_all_students(owner_id=None, include_embeddings=False)
    return {
        "students": students,
        "total": len(students),
        "max_students": MAX_STUDENTS,
    }


@app.post("/api/students/enroll")
async def enroll_student(
    name: str = Form(...),
    roll_no: str = Form(...),
    division: str = Form(...),
    mobile_no: str = Form(...),
    faculty_email: str = Form(default=""),
    files: list[UploadFile] = File(...),
    current_user: dict[str, Any] = Depends(get_current_user),
):
    owner_id = current_user["owner_id"]
    clean_name = name.strip()
    clean_roll_no = roll_no.strip()
    clean_div = division.strip().upper()
    clean_mobile = mobile_no.strip()
    creator_label = faculty_email.strip() or current_user["user_id"]

    if not clean_name or not clean_roll_no or not clean_div or not clean_mobile:
        raise HTTPException(
            status_code=400,
            detail="Name, roll number, division, and mobile number are required.",
        )

    mobile_digits = normalize_whatsapp_digits(clean_mobile)
    if len(mobile_digits) < 10 or len(mobile_digits) > 15:
        raise HTTPException(
            status_code=400,
            detail="Please enter a valid 10–15 digit mobile number.",
        )

    if get_student_count(owner_id=None) >= MAX_STUDENTS:
        raise HTTPException(
            status_code=400,
            detail=f"Maximum limit of {MAX_STUDENTS} enrolled students reached.",
        )

    duplicate_err = find_duplicate_student(
        roll_no=clean_roll_no,
        division=clean_div,
        mobile_no=clean_mobile,
    )
    if duplicate_err:
        raise HTTPException(status_code=409, detail=duplicate_err)

    if not (3 <= len(files) <= 5):
        raise HTTPException(
            status_code=400,
            detail="Please upload between 3 and 5 photos for student enrollment.",
        )

    image_bytes_list = [await f.read() for f in files]

    try:
        averaged_embedding = await run_in_threadpool(
            extract_averaged_embedding, image_bytes_list
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    student = create_student(
        owner_id=owner_id,
        name=clean_name,
        roll_no=clean_roll_no,
        division=clean_div,
        mobile_no=clean_mobile,
        embedding=averaged_embedding,
        created_by_email=creator_label,
    )

    return {
        "student": student,
        "total": get_student_count(owner_id=None),
    }


@app.delete("/api/students/{student_id}")
def remove_student(
    student_id: int,
    current_user: dict[str, Any] = Depends(get_current_user),
):
    is_admin = current_user.get("role") == "admin"
    owner_filter = None if is_admin else current_user["owner_id"]
    deleted = delete_student(student_id, owner_id=owner_filter)
    if not deleted:
        raise HTTPException(
            status_code=404,
            detail="Student not found or you can only delete students you enrolled.",
        )
    return {
        "deleted": True,
        "id": student_id,
        "total": get_student_count(owner_id=None),
    }


@app.post("/api/attendance/analyze")
async def analyze_attendance(
    subject: str = Form(...),
    division: str = Form(default=""),
    faculty_email: str = Form(default=""),
    files: list[UploadFile] = File(...),
    _: dict[str, Any] = Depends(get_current_user),
):
    if not subject.strip():
        raise HTTPException(status_code=400, detail="Subject name is required.")
    if not (1 <= len(files) <= 5):
        raise HTTPException(
            status_code=400,
            detail="Please upload between 1 and 5 classroom photos.",
        )

    div_filter = division.strip() or None
    enrolled_students = get_all_students(
        owner_id=None,
        include_embeddings=True,
        division=div_filter,
    )
    if not enrolled_students:
        msg = (
            f"No students enrolled in Div '{div_filter}'."
            if div_filter
            else "No students are enrolled yet. Enroll at least one student first."
        )
        raise HTTPException(status_code=400, detail=msg)

    image_bytes_list = [await f.read() for f in files]

    try:
        match_result = await run_in_threadpool(
            match_classroom_photos,
            image_bytes_list,
            enrolled_students,
            0.42,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    matched_ids = match_result["matched_student_ids"]
    scores = match_result["confidence_scores"]

    present = []
    absent = []

    for student in enrolled_students:
        sid = int(student["id"])
        base = {
            "id": sid,
            "name": student["name"],
            "roll_no": student["roll_no"],
            "division": student.get("division", ""),
            "mobile_no": student.get("mobile_no", ""),
        }
        if sid in matched_ids:
            present.append({**base, "confidence": scores[sid]})
        else:
            absent.append(base)

    return {
        "subject": subject.strip(),
        "division": div_filter or "",
        "present": present,
        "absent": absent,
        "total_faces_detected": match_result["total_faces_detected"],
    }


@app.post("/api/attendance/save")
def save_attendance(
    payload: AttendanceSaveRequest,
    current_user: dict[str, Any] = Depends(get_current_user),
):
    owner_id = current_user["owner_id"]
    subject = payload.subject.strip()
    recorder_label = (payload.faculty_email or "").strip() or current_user["user_id"]
    if not subject:
        raise HTTPException(
            status_code=400,
            detail="Subject is required.",
        )

    log = create_attendance_log(
        owner_id=owner_id,
        subject=subject,
        faculty_email=recorder_label,
        present_roll_nos=payload.present_roll_nos,
        absent_roll_nos=payload.absent_roll_nos,
        date=payload.date,
    )
    return {
        "message": "Attendance saved successfully.",
        "log": log,
    }


@app.get("/api/attendance/logs")
def list_attendance_logs(current_user: dict[str, Any] = Depends(get_current_user)):
    logs = get_attendance_logs(owner_id=current_user["owner_id"])
    return {"logs": logs}
