import hashlib
import json
import secrets
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

DB_PATH = Path(__file__).resolve().parent / "attendance.db"


@contextmanager
def get_connection():
    """Yield a SQLite connection configured with row factory."""
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def _column_names(conn: sqlite3.Connection, table: str) -> set[str]:
    rows = conn.execute(f"PRAGMA table_info({table})").fetchall()
    return {row["name"] for row in rows}


def init_db() -> None:
    """Create database tables and safely migrate existing schemas."""
    with get_connection() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS students (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                owner_id TEXT NOT NULL DEFAULT '',
                name TEXT NOT NULL,
                roll_no TEXT NOT NULL,
                division TEXT NOT NULL DEFAULT '',
                mobile_no TEXT NOT NULL DEFAULT '',
                embedding_json TEXT NOT NULL,
                created_by_email TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
            """
        )

        # Migrate legacy students table (add division/mobile_no, drop restrictive UNIQUE(owner_id, roll_no) if needed)
        student_cols = _column_names(conn, "students")
        schema_row = conn.execute(
            "SELECT sql FROM sqlite_master WHERE type='table' AND name='students'"
        ).fetchone()
        schema_sql = schema_row["sql"] if schema_row else ""

        needs_rebuild = (
            "owner_id" not in student_cols
            or "UNIQUE(owner_id, roll_no)" in schema_sql
            or "roll_no TEXT NOT NULL UNIQUE" in schema_sql
        )
        if needs_rebuild:
            conn.execute(
                """
                CREATE TABLE students_new (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    owner_id TEXT NOT NULL DEFAULT '',
                    name TEXT NOT NULL,
                    roll_no TEXT NOT NULL,
                    division TEXT NOT NULL DEFAULT '',
                    mobile_no TEXT NOT NULL DEFAULT '',
                    embedding_json TEXT NOT NULL,
                    created_by_email TEXT NOT NULL,
                    created_at TEXT NOT NULL
                )
                """
            )
            owner_expr = (
                "CASE WHEN owner_id != '' THEN owner_id ELSE created_by_email END"
                if "owner_id" in student_cols
                else "created_by_email"
            )
            div_expr = "division" if "division" in student_cols else "''"
            mob_expr = "mobile_no" if "mobile_no" in student_cols else "''"
            conn.execute(
                f"""
                INSERT INTO students_new (id, owner_id, name, roll_no, division, mobile_no, embedding_json, created_by_email, created_at)
                SELECT id, {owner_expr}, name, roll_no, {div_expr}, {mob_expr}, embedding_json, created_by_email, created_at
                FROM students
                """
            )
            conn.execute("DROP TABLE students")
            conn.execute("ALTER TABLE students_new RENAME TO students")
        else:
            if "division" not in student_cols:
                conn.execute(
                    "ALTER TABLE students ADD COLUMN division TEXT NOT NULL DEFAULT ''"
                )
            if "mobile_no" not in student_cols:
                conn.execute(
                    "ALTER TABLE students ADD COLUMN mobile_no TEXT NOT NULL DEFAULT ''"
                )

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS attendance_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                owner_id TEXT NOT NULL DEFAULT '',
                date TEXT NOT NULL,
                subject TEXT NOT NULL,
                faculty_email TEXT NOT NULL,
                present_roll_nos_json TEXT NOT NULL,
                absent_roll_nos_json TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
            """
        )
        log_cols = _column_names(conn, "attendance_logs")
        if "owner_id" not in log_cols:
            conn.execute(
                "ALTER TABLE attendance_logs ADD COLUMN owner_id TEXT NOT NULL DEFAULT ''"
            )
            conn.execute(
                "UPDATE attendance_logs SET owner_id = faculty_email WHERE owner_id = ''"
            )

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id TEXT NOT NULL UNIQUE COLLATE NOCASE,
                name TEXT NOT NULL DEFAULT '',
                whatsapp_no TEXT NOT NULL,
                created_by_admin TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
            """
        )

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS otp_codes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id TEXT NOT NULL COLLATE NOCASE,
                otp_hash TEXT NOT NULL,
                expires_at TEXT NOT NULL,
                attempts INTEGER NOT NULL DEFAULT 0,
                used INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            )
            """
        )

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS sessions (
                token TEXT PRIMARY KEY,
                role TEXT NOT NULL,
                owner_id TEXT NOT NULL,
                user_id TEXT NOT NULL,
                display_name TEXT NOT NULL,
                contact TEXT NOT NULL,
                expires_at TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
            """
        )


# ---------------------------------------------------------------------------
# Students (shared roster visible to all logged-in accounts)
# ---------------------------------------------------------------------------


def _mobile_key(mobile_no: str) -> str:
    digits = "".join(ch for ch in mobile_no if ch.isdigit())
    return digits[-10:] if len(digits) >= 10 else digits


def get_student_count(owner_id: str | None = None) -> int:
    """Return total number of enrolled students (global if owner_id is None)."""
    with get_connection() as conn:
        if owner_id is None:
            row = conn.execute("SELECT COUNT(*) AS cnt FROM students").fetchone()
        else:
            row = conn.execute(
                "SELECT COUNT(*) AS cnt FROM students WHERE owner_id = ?",
                (owner_id,),
            ).fetchone()
        return int(row["cnt"]) if row else 0


def get_all_students(
    owner_id: str | None = None,
    include_embeddings: bool = False,
    division: str | None = None,
) -> list[dict[str, Any]]:
    """Return enrolled students ordered by division and roll number."""
    columns = (
        "id, owner_id, name, roll_no, division, mobile_no, embedding_json, created_by_email, created_at"
        if include_embeddings
        else "id, owner_id, name, roll_no, division, mobile_no, created_by_email, created_at"
    )
    clauses: list[str] = []
    params: list[Any] = []
    if owner_id is not None:
        clauses.append("owner_id = ?")
        params.append(owner_id)
    if division:
        clauses.append("division = ? COLLATE NOCASE")
        params.append(division.strip())

    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""

    with get_connection() as conn:
        rows = conn.execute(
            f"SELECT {columns} FROM students {where_sql} ORDER BY division ASC, roll_no ASC, id ASC",
            tuple(params),
        ).fetchall()

    students: list[dict[str, Any]] = []
    for row in rows:
        item: dict[str, Any] = {
            "id": row["id"],
            "owner_id": row["owner_id"],
            "name": row["name"],
            "roll_no": row["roll_no"],
            "division": row["division"],
            "mobile_no": row["mobile_no"],
            "created_by_email": row["created_by_email"],
            "created_at": row["created_at"],
        }
        if include_embeddings:
            item["embedding"] = json.loads(row["embedding_json"])
        students.append(item)
    return students


def find_duplicate_student(
    roll_no: str,
    division: str,
    mobile_no: str,
) -> str | None:
    """
    Cross-verify new enrollment against existing students by (division, roll_no)
    and mobile number. Returns a descriptive conflict message or None.
    """
    clean_roll = roll_no.strip().lower()
    clean_div = division.strip().lower()
    target_mob = _mobile_key(mobile_no)

    with get_connection() as conn:
        rows = conn.execute(
            "SELECT id, name, roll_no, division, mobile_no FROM students"
        ).fetchall()

    for row in rows:
        existing_roll = (row["roll_no"] or "").strip().lower()
        existing_div = (row["division"] or "").strip().lower()
        if existing_roll == clean_roll and existing_div == clean_div:
            div_label = row["division"] or "Default"
            return (
                f"Roll No '{row['roll_no']}' in Div '{div_label}' is already "
                f"enrolled ({row['name']})."
            )

        existing_mob = _mobile_key(row["mobile_no"] or "")
        if target_mob and existing_mob and existing_mob == target_mob:
            div_part = f", Div: {row['division']}" if row["division"] else ""
            return (
                f"Mobile number '{mobile_no.strip()}' is already registered to "
                f"{row['name']} (Roll No: {row['roll_no']}{div_part})."
            )

    return None


def create_student(
    owner_id: str,
    name: str,
    roll_no: str,
    embedding: list[float],
    created_by_email: str,
    division: str = "",
    mobile_no: str = "",
) -> dict[str, Any]:
    """Insert a new student with their 512-D embedding, division, and mobile."""
    created_at = datetime.now(timezone.utc).isoformat()
    embedding_json = json.dumps(embedding)
    clean_name = name.strip()
    clean_roll = roll_no.strip()
    clean_div = division.strip().upper()
    clean_mob = mobile_no.strip()
    clean_creator = created_by_email.strip()

    with get_connection() as conn:
        cursor = conn.execute(
            """
            INSERT INTO students (
                owner_id, name, roll_no, division, mobile_no, embedding_json, created_by_email, created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                owner_id,
                clean_name,
                clean_roll,
                clean_div,
                clean_mob,
                embedding_json,
                clean_creator,
                created_at,
            ),
        )
        student_id = cursor.lastrowid

    return {
        "id": student_id,
        "owner_id": owner_id,
        "name": clean_name,
        "roll_no": clean_roll,
        "division": clean_div,
        "mobile_no": clean_mob,
        "created_by_email": clean_creator,
        "created_at": created_at,
    }


def delete_student(
    student_id: int, owner_id: str | None = None
) -> bool:
    """Delete a student by ID (optionally restricted to owner_id)."""
    with get_connection() as conn:
        if owner_id is None:
            cursor = conn.execute(
                "DELETE FROM students WHERE id = ?", (student_id,)
            )
        else:
            cursor = conn.execute(
                "DELETE FROM students WHERE id = ? AND owner_id = ?",
                (student_id, owner_id),
            )
        return cursor.rowcount > 0


# ---------------------------------------------------------------------------
# Attendance Logs (scoped per owner_id)
# ---------------------------------------------------------------------------


def create_attendance_log(
    owner_id: str,
    subject: str,
    faculty_email: str,
    present_roll_nos: list[str],
    absent_roll_nos: list[str],
    date: str | None = None,
) -> dict[str, Any]:
    """Persist a verified attendance session scoped to owner_id."""
    now = datetime.now(timezone.utc)
    session_date = date or now.strftime("%Y-%m-%d")
    created_at = now.isoformat()
    present_json = json.dumps(present_roll_nos)
    absent_json = json.dumps(absent_roll_nos)

    with get_connection() as conn:
        cursor = conn.execute(
            """
            INSERT INTO attendance_logs (
                owner_id, date, subject, faculty_email, present_roll_nos_json, absent_roll_nos_json, created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                owner_id,
                session_date,
                subject.strip(),
                faculty_email.strip(),
                present_json,
                absent_json,
                created_at,
            ),
        )
        log_id = cursor.lastrowid

    return {
        "id": log_id,
        "owner_id": owner_id,
        "date": session_date,
        "subject": subject.strip(),
        "faculty_email": faculty_email.strip(),
        "present_roll_nos": present_roll_nos,
        "absent_roll_nos": absent_roll_nos,
        "present_count": len(present_roll_nos),
        "absent_count": len(absent_roll_nos),
        "created_at": created_at,
    }


def get_attendance_logs(owner_id: str) -> list[dict[str, Any]]:
    """Return saved attendance logs for a specific owner ordered newest first."""
    with get_connection() as conn:
        rows = conn.execute(
            """
            SELECT id, owner_id, date, subject, faculty_email, present_roll_nos_json, absent_roll_nos_json, created_at
            FROM attendance_logs
            WHERE owner_id = ?
            ORDER BY created_at DESC, id DESC
            """,
            (owner_id,),
        ).fetchall()

    logs: list[dict[str, Any]] = []
    for row in rows:
        present = json.loads(row["present_roll_nos_json"])
        absent = json.loads(row["absent_roll_nos_json"])
        logs.append(
            {
                "id": row["id"],
                "owner_id": row["owner_id"],
                "date": row["date"],
                "subject": row["subject"],
                "faculty_email": row["faculty_email"],
                "present_roll_nos": present,
                "absent_roll_nos": absent,
                "present_count": len(present),
                "absent_count": len(absent),
                "created_at": row["created_at"],
            }
        )
    return logs


# ---------------------------------------------------------------------------
# Admin-managed Users, WhatsApp OTPs & Sessions
# ---------------------------------------------------------------------------


def create_registered_user(
    user_id: str,
    whatsapp_no: str,
    created_by_admin: str,
    name: str = "",
) -> dict[str, Any]:
    """Register a new faculty/user account created by an Admin."""
    clean_id = user_id.strip()
    clean_name = name.strip() or clean_id
    clean_wa = whatsapp_no.strip()
    created_at = datetime.now(timezone.utc).isoformat()

    with get_connection() as conn:
        cursor = conn.execute(
            """
            INSERT INTO users (user_id, name, whatsapp_no, created_by_admin, created_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            (clean_id, clean_name, clean_wa, created_by_admin.strip(), created_at),
        )
        row_id = cursor.lastrowid

    return {
        "id": row_id,
        "user_id": clean_id,
        "name": clean_name,
        "whatsapp_no": clean_wa,
        "created_by_admin": created_by_admin.strip(),
        "created_at": created_at,
    }


def list_registered_users() -> list[dict[str, Any]]:
    """Return all admin-registered users ordered newest first."""
    with get_connection() as conn:
        rows = conn.execute(
            """
            SELECT id, user_id, name, whatsapp_no, created_by_admin, created_at
            FROM users
            ORDER BY id DESC
            """
        ).fetchall()
    return [dict(row) for row in rows]


def get_registered_user_by_user_id(user_id: str) -> dict[str, Any] | None:
    """Lookup a registered user by user_id (case-insensitive)."""
    with get_connection() as conn:
        row = conn.execute(
            """
            SELECT id, user_id, name, whatsapp_no, created_by_admin, created_at
            FROM users
            WHERE user_id = ? COLLATE NOCASE
            """,
            (user_id.strip(),),
        ).fetchone()
    return dict(row) if row else None


def delete_registered_user(record_id: int) -> bool:
    """Delete a registered user and invalidate their active sessions."""
    with get_connection() as conn:
        row = conn.execute(
            "SELECT user_id FROM users WHERE id = ?", (record_id,)
        ).fetchone()
        if not row:
            return False
        user_id = row["user_id"]
        conn.execute("DELETE FROM users WHERE id = ?", (record_id,))
        conn.execute("DELETE FROM otp_codes WHERE user_id = ? COLLATE NOCASE", (user_id,))
        conn.execute(
            "DELETE FROM sessions WHERE role = 'user' AND owner_id = ?",
            (f"user:{user_id}",),
        )
        return True


def _hash_otp(user_id: str, otp: str) -> str:
    payload = f"{user_id.strip().lower()}:{otp.strip()}".encode("utf-8")
    return hashlib.sha256(payload).hexdigest()


def create_otp_code(user_id: str, otp: str, ttl_minutes: int = 5) -> None:
    """Invalidate previous unused OTPs for user_id and store a fresh hashed OTP."""
    now = datetime.now(timezone.utc)
    expires_at = (now + timedelta(minutes=ttl_minutes)).isoformat()
    otp_hash = _hash_otp(user_id, otp)
    with get_connection() as conn:
        conn.execute(
            "UPDATE otp_codes SET used = 1 WHERE user_id = ? COLLATE NOCASE AND used = 0",
            (user_id.strip(),),
        )
        conn.execute(
            """
            INSERT INTO otp_codes (user_id, otp_hash, expires_at, attempts, used, created_at)
            VALUES (?, ?, ?, 0, 0, ?)
            """,
            (user_id.strip(), otp_hash, expires_at, now.isoformat()),
        )


def verify_otp_code(user_id: str, otp: str) -> tuple[bool, str]:
    """Verify the latest active OTP for user_id. Returns (ok, error_message)."""
    clean_id = user_id.strip()
    now = datetime.now(timezone.utc)

    with get_connection() as conn:
        row = conn.execute(
            """
            SELECT id, otp_hash, expires_at, attempts, used
            FROM otp_codes
            WHERE user_id = ? COLLATE NOCASE AND used = 0
            ORDER BY id DESC
            LIMIT 1
            """,
            (clean_id,),
        ).fetchone()

        if not row:
            return False, "No active OTP found. Please request a new OTP."

        expires_at = datetime.fromisoformat(row["expires_at"])
        if now > expires_at:
            conn.execute("UPDATE otp_codes SET used = 1 WHERE id = ?", (row["id"],))
            return False, "OTP has expired. Please request a new OTP."

        if row["attempts"] >= 5:
            conn.execute("UPDATE otp_codes SET used = 1 WHERE id = ?", (row["id"],))
            return False, "Too many invalid attempts. Please request a new OTP."

        expected_hash = _hash_otp(clean_id, otp)
        if not secrets.compare_digest(row["otp_hash"], expected_hash):
            new_attempts = int(row["attempts"]) + 1
            conn.execute(
                "UPDATE otp_codes SET attempts = ?, used = ? WHERE id = ?",
                (new_attempts, 1 if new_attempts >= 5 else 0, row["id"]),
            )
            return False, "Invalid OTP. Please check and try again."

        conn.execute("UPDATE otp_codes SET used = 1 WHERE id = ?", (row["id"],))
        return True, ""


def create_session(
    role: str,
    owner_id: str,
    user_id: str,
    display_name: str,
    contact: str,
    ttl_days: int = 7,
) -> dict[str, Any]:
    """Create a persistent bearer session token in SQLite."""
    now = datetime.now(timezone.utc)
    expires_at = (now + timedelta(days=ttl_days)).isoformat()
    token = secrets.token_urlsafe(32)

    with get_connection() as conn:
        conn.execute(
            """
            INSERT INTO sessions (token, role, owner_id, user_id, display_name, contact, expires_at, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                token,
                role,
                owner_id,
                user_id,
                display_name,
                contact,
                expires_at,
                now.isoformat(),
            ),
        )

    return {
        "token": token,
        "user": {
            "role": role,
            "owner_id": owner_id,
            "user_id": user_id,
            "name": display_name,
            "contact": contact,
        },
    }


def get_session(token: str) -> dict[str, Any] | None:
    """Return session user info if token exists and is not expired."""
    with get_connection() as conn:
        row = conn.execute(
            """
            SELECT token, role, owner_id, user_id, display_name, contact, expires_at
            FROM sessions
            WHERE token = ?
            """,
            (token,),
        ).fetchone()

        if not row:
            return None

        if datetime.now(timezone.utc) > datetime.fromisoformat(row["expires_at"]):
            conn.execute("DELETE FROM sessions WHERE token = ?", (token,))
            return None

        return {
            "token": row["token"],
            "role": row["role"],
            "owner_id": row["owner_id"],
            "user_id": row["user_id"],
            "name": row["display_name"],
            "contact": row["contact"],
        }


def delete_session(token: str) -> None:
    """Remove a session token (logout)."""
    with get_connection() as conn:
        conn.execute("DELETE FROM sessions WHERE token = ?", (token,))
