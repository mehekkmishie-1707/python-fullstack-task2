"""
Python Full Stack Web Development - Task 2
Enhanced User Authentication System + Protected Team Directory Dashboard
Built with Flask, Werkzeug Security, SQLite3, Sessions, and CSRF Protection.
"""

from __future__ import annotations

import hmac
import os
import re
import secrets
import sqlite3
from datetime import datetime, timedelta, timezone
from functools import wraps
from pathlib import Path
from urllib.parse import urlparse

from flask import (
    Flask,
    abort,
    flash,
    g,
    jsonify,
    redirect,
    render_template,
    request,
    session,
    url_for,
)
from werkzeug.security import check_password_hash, generate_password_hash

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / "database.db"

USERNAME_PATTERN = re.compile(r"^[a-zA-Z0-9_.-]{3,32}$")
EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
PHONE_PATTERN = re.compile(r"^[+\d\s().-]{7,20}$")

VALID_ROLES = ("Member", "Admin", "Developer", "Designer", "Manager", "Analyst", "Intern")
VALID_STATUSES = ("Active", "Pending", "Inactive")

DEMO_USERNAME = "demo"
DEMO_PASSWORD_PLAIN = "Demo@1234"

app = Flask(__name__)
app.config.update(
    SECRET_KEY=os.environ.get("FLASK_SECRET_KEY", "maincrafts-task2-dev-secret-key-change-in-prod"),
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Lax",
    SESSION_COOKIE_SECURE=os.environ.get("FLASK_COOKIE_SECURE", "0") == "1",
    PERMANENT_SESSION_LIFETIME=timedelta(days=7),
)


# ---------------------------------------------------------------------------
# Database Helpers & Initialization
# ---------------------------------------------------------------------------

def get_db() -> sqlite3.Connection:
    """Return a request-scoped SQLite connection with row dictionary access."""
    if "db" not in g:
        conn = sqlite3.connect(DB_PATH)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON")
        g.db = conn
    return g.db


@app.teardown_appcontext
def close_db(_error: BaseException | None = None) -> None:
    conn = g.pop("db", None)
    if conn is not None:
        conn.close()


def utc_now_str() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")


def init_db() -> None:
    """Initialize SQLite tables and seed initial demo records if empty."""
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    try:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT NOT NULL UNIQUE,
                password TEXT NOT NULL,
                display_name TEXT NOT NULL DEFAULT '',
                email TEXT NOT NULL DEFAULT '',
                role TEXT NOT NULL DEFAULT 'Member',
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                last_login TEXT DEFAULT NULL
            )
            """
        )

        # Ensure safe schema migrations if an older users table exists
        existing_user_cols = {
            row["name"] for row in conn.execute("PRAGMA table_info(users)").fetchall()
        }
        for col, ddl in {
            "display_name": "ALTER TABLE users ADD COLUMN display_name TEXT NOT NULL DEFAULT ''",
            "email": "ALTER TABLE users ADD COLUMN email TEXT NOT NULL DEFAULT ''",
            "role": "ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'Member'",
            "created_at": "ALTER TABLE users ADD COLUMN created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP",
            "last_login": "ALTER TABLE users ADD COLUMN last_login TEXT DEFAULT NULL",
        }.items():
            if col not in existing_user_cols:
                conn.execute(ddl)

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS directory_members (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                email TEXT NOT NULL UNIQUE,
                role TEXT NOT NULL DEFAULT 'Member',
                phone TEXT NOT NULL DEFAULT '',
                status TEXT NOT NULL DEFAULT 'Active',
                added_by TEXT NOT NULL DEFAULT 'system',
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            )
            """
        )

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS auth_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER,
                username TEXT NOT NULL,
                event TEXT NOT NULL,
                details TEXT NOT NULL DEFAULT '',
                ip_address TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE SET NULL
            )
            """
        )

        # Seed demo account if no users exist yet (password is hashed via Werkzeug)
        user_count = conn.execute("SELECT COUNT(*) FROM users").fetchone()[0]
        if user_count == 0:
            now = utc_now_str()
            conn.execute(
                """
                INSERT INTO users (username, password, display_name, email, role, created_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    DEMO_USERNAME,
                    generate_password_hash(DEMO_PASSWORD_PLAIN),
                    "Aarav Mehta",
                    "aarav.mehta@maincrafts.com",
                    "Admin",
                    now,
                ),
            )
            demo_id = conn.execute("SELECT id FROM users WHERE username = ?", (DEMO_USERNAME,)).fetchone()[0]
            conn.execute(
                """
                INSERT INTO auth_logs (user_id, username, event, details, ip_address, created_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    demo_id,
                    DEMO_USERNAME,
                    "REGISTER",
                    "Demo administrator account initialized with Werkzeug hash.",
                    "127.0.0.1",
                    now,
                ),
            )

        # Seed sample team directory members if empty so the dashboard looks rich immediately
        member_count = conn.execute("SELECT COUNT(*) FROM directory_members").fetchone()[0]
        if member_count == 0:
            seed_members = [
                ("Priya Sharma", "priya.sharma@maincrafts.com", "Developer", "+91 98201 44120", "Active", DEMO_USERNAME),
                ("Rohan Verma", "rohan.verma@maincrafts.com", "Designer", "+91 98112 77304", "Active", DEMO_USERNAME),
                ("Ananya Iyer", "ananya.iyer@maincrafts.com", "Admin", "+91 99001 55678", "Active", DEMO_USERNAME),
                ("Kabir Nair", "kabir.nair@maincrafts.com", "Manager", "+91 97654 22890", "Active", DEMO_USERNAME),
                ("Meera Patel", "meera.patel@maincrafts.com", "Analyst", "+91 98450 61234", "Pending", DEMO_USERNAME),
                ("Siddharth Rao", "siddharth.rao@maincrafts.com", "Intern", "+91 99887 10945", "Inactive", DEMO_USERNAME),
            ]
            conn.executemany(
                """
                INSERT INTO directory_members (name, email, role, phone, status, added_by)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                seed_members,
            )

        conn.commit()
    finally:
        conn.close()


def log_auth_event(
    username: str,
    event: str,
    details: str = "",
    user_id: int | None = None,
) -> None:
    """Record an authentication or dashboard action in auth_logs."""
    db = get_db()
    ip_addr = request.headers.get("X-Forwarded-For", request.remote_addr or "127.0.0.1").split(",")[0].strip()
    db.execute(
        """
        INSERT INTO auth_logs (user_id, username, event, details, ip_address, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        (user_id, username, event, details, ip_addr, utc_now_str()),
    )
    db.commit()


# ---------------------------------------------------------------------------
# Security Helpers (CSRF, Safe Redirects, Auth Decorator, Headers)
# ---------------------------------------------------------------------------

def get_csrf_token() -> str:
    token = session.get("_csrf_token")
    if not token:
        token = secrets.token_urlsafe(32)
        session["_csrf_token"] = token
    return token


def validate_csrf_token() -> None:
    expected = session.get("_csrf_token", "")
    submitted = request.form.get("csrf_token") or request.headers.get("X-CSRF-Token", "")
    if not expected or not submitted or not hmac.compare_digest(expected, submitted):
        abort(400, description="Invalid or missing CSRF token. Please refresh and try again.")


def is_safe_next_url(target: str | None) -> bool:
    if not target:
        return False
    parsed = urlparse(target)
    return parsed.scheme == "" and parsed.netloc == "" and target.startswith("/") and not target.startswith("//")


def login_required(view):
    """Protect routes so only authenticated users can access them."""
    @wraps(view)
    def wrapped_view(*args, **kwargs):
        if "user" not in session:
            flash("Please sign in to access the protected dashboard.", "warning")
            next_url = request.full_path if request.query_string else request.path
            if is_safe_next_url(next_url):
                return redirect(url_for("login", next=next_url))
            return redirect(url_for("login"))
        return view(*args, **kwargs)
    return wrapped_view


@app.after_request
def add_security_headers(response):
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "SAMEORIGIN"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return response


@app.context_processor
def inject_globals():
    return {
        "csrf_token": get_csrf_token,
        "current_user": session.get("user"),
        "current_display_name": session.get("display_name") or session.get("user"),
        "current_role": session.get("role", "Member"),
        "celebrate_event": session.pop("_celebrate", None),
        "sound_cue": session.pop("_sound_cue", None),
    }


# ---------------------------------------------------------------------------
# Template Filters
# ---------------------------------------------------------------------------

@app.template_filter("initials")
def initials_filter(name: str) -> str:
    parts = [part for part in (name or "").strip().split() if part]
    if not parts:
        return "U"
    if len(parts) == 1:
        return parts[0][:2].upper()
    return f"{parts[0][0]}{parts[-1][0]}".upper()


@app.template_filter("avatar_index")
def avatar_index_filter(value: str | int) -> int:
    text = str(value or "user")
    return sum(ord(ch) for ch in text) % 8


@app.template_filter("hash_algo")
def hash_algo_filter(hashed: str) -> str:
    if not hashed or ":" not in hashed:
        return "Werkzeug Hash"
    prefix = hashed.split(":", 1)[0].strip()
    if prefix.lower() == "scrypt":
        return "scrypt (Memory-Hard)"
    if prefix.lower().startswith("pbkdf2"):
        return prefix.upper()
    return prefix


@app.template_filter("mask_hash")
def mask_hash_filter(hashed: str) -> str:
    if not hashed:
        return "—"
    if len(hashed) <= 34:
        return hashed
    return f"{hashed[:26]}…{hashed[-8:]}"


# ---------------------------------------------------------------------------
# Validation Helpers
# ---------------------------------------------------------------------------

def evaluate_password_strength(password: str) -> tuple[int, list[str]]:
    """Return (score 0..5, missing_requirements)."""
    missing = []
    score = 0
    if len(password) >= 8:
        score += 1
    else:
        missing.append("at least 8 characters")
    if any(ch.isupper() for ch in password):
        score += 1
    else:
        missing.append("an uppercase letter")
    if any(ch.islower() for ch in password):
        score += 1
    else:
        missing.append("a lowercase letter")
    if any(ch.isdigit() for ch in password):
        score += 1
    else:
        missing.append("a number")
    if any(not ch.isalnum() for ch in password):
        score += 1
    else:
        missing.append("a symbol")
    return score, missing


def validate_member_input(
    name: str,
    email: str,
    role: str = "Member",
    phone: str = "",
    status: str = "Active",
) -> tuple[dict[str, str], str | None]:
    cleaned = {
        "name": " ".join(name.split()),
        "email": email.strip().lower(),
        "role": role.strip() or "Member",
        "phone": " ".join(phone.split()),
        "status": status.strip() or "Active",
    }

    if not cleaned["name"]:
        return cleaned, "Member name is required."
    if len(cleaned["name"]) < 2 or len(cleaned["name"]) > 80:
        return cleaned, "Name must be between 2 and 80 characters."
    if not any(ch.isalpha() for ch in cleaned["name"]):
        return cleaned, "Name must contain at least one letter."

    if not cleaned["email"]:
        return cleaned, "Email address is required."
    if len(cleaned["email"]) > 120 or not EMAIL_PATTERN.match(cleaned["email"]):
        return cleaned, "Please enter a valid email address."

    if cleaned["role"] not in VALID_ROLES:
        return cleaned, "Please select a valid role."

    if cleaned["phone"] and not PHONE_PATTERN.match(cleaned["phone"]):
        return cleaned, "Phone number must be 7-20 characters (digits, +, -, spaces, parentheses)."

    if cleaned["status"] not in VALID_STATUSES:
        return cleaned, "Please select a valid status."

    return cleaned, None


def fetch_dashboard_data(search_query: str = "", status_filter: str = ""):
    db = get_db()
    user_record = db.execute(
        "SELECT id, username, password, display_name, email, role, created_at, last_login FROM users WHERE username = ?",
        (session["user"],),
    ).fetchone()

    stats_row = db.execute(
        """
        SELECT
            COUNT(*) AS total,
            SUM(CASE WHEN status = 'Active' THEN 1 ELSE 0 END) AS active,
            SUM(CASE WHEN role IN ('Admin', 'Manager') THEN 1 ELSE 0 END) AS leads,
            SUM(CASE WHEN status IN ('Pending', 'Inactive') THEN 1 ELSE 0 END) AS attention
        FROM directory_members
        """
    ).fetchone()

    registered_count = db.execute("SELECT COUNT(*) FROM users").fetchone()[0]
    auth_event_count = db.execute("SELECT COUNT(*) FROM auth_logs").fetchone()[0]

    stats = {
        "total": stats_row["total"] or 0,
        "active": stats_row["active"] or 0,
        "leads": stats_row["leads"] or 0,
        "attention": stats_row["attention"] or 0,
        "accounts": registered_count,
        "events": auth_event_count,
    }

    clauses = []
    params: list[str] = []
    if search_query:
        like_term = f"%{search_query}%"
        clauses.append("(name LIKE ? OR email LIKE ? OR role LIKE ? OR phone LIKE ?)")
        params.extend([like_term, like_term, like_term, like_term])
    if status_filter in VALID_STATUSES:
        clauses.append("status = ?")
        params.append(status_filter)

    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    members = db.execute(
        f"""
        SELECT id, name, email, role, phone, status, added_by, created_at
        FROM directory_members
        {where_sql}
        ORDER BY id DESC
        """,
        params,
    ).fetchall()

    recent_logs = db.execute(
        """
        SELECT id, username, event, details, ip_address, created_at
        FROM auth_logs
        ORDER BY id DESC
        LIMIT 12
        """
    ).fetchall()

    registered_users = db.execute(
        """
        SELECT id, username, display_name, email, role, created_at, last_login
        FROM users
        ORDER BY id DESC
        LIMIT 10
        """
    ).fetchall()

    return user_record, members, stats, recent_logs, registered_users


def render_dashboard_page(
    *,
    search_query: str = "",
    status_filter: str = "",
    edit_member: dict | sqlite3.Row | None = None,
    form_data: dict[str, str] | None = None,
    active_tab: str = "directory",
    status_code: int = 200,
):
    user_record, members, stats, recent_logs, registered_users = fetch_dashboard_data(
        search_query, status_filter
    )
    if user_record is None:
        session.clear()
        flash("Your session expired because the account could not be found.", "warning")
        return redirect(url_for("login"))

    defaults = {
        "name": "",
        "email": "",
        "role": "Member",
        "phone": "",
        "status": "Active",
    }
    if form_data:
        defaults.update(form_data)

    return (
        render_template(
            "dashboard.html",
            user=session["user"],
            account=user_record,
            members=members,
            stats=stats,
            recent_logs=recent_logs,
            registered_users=registered_users,
            search_query=search_query,
            status_filter=status_filter,
            edit_member=edit_member,
            form_data=defaults,
            roles=VALID_ROLES,
            statuses=VALID_STATUSES,
            active_tab=active_tab,
            session_mode="Persistent (7 days)" if session.permanent else "Browser Session",
            login_time=session.get("login_time", "Just now"),
        ),
        status_code,
    )


# ---------------------------------------------------------------------------
# Public Routes: Index, Register, Login, Username API
# ---------------------------------------------------------------------------

@app.route("/")
def home():
    """Route authenticated visitors to the dashboard and guests to login."""
    if "user" in session:
        return redirect(url_for("dashboard"))
    return redirect(url_for("login"))


@app.route("/api/check-username")
def api_check_username():
    """Live username availability check for the enhanced registration form."""
    username = request.args.get("username", "").strip()
    if not username:
        return jsonify({"available": False, "valid": False, "message": "Enter a username."})
    if not USERNAME_PATTERN.match(username):
        return jsonify(
            {
                "available": False,
                "valid": False,
                "message": "Use 3-32 letters, numbers, dots, hyphens, or underscores.",
            }
        )
    db = get_db()
    exists = db.execute(
        "SELECT 1 FROM users WHERE LOWER(username) = LOWER(?)",
        (username,),
    ).fetchone()
    if exists:
        return jsonify({"available": False, "valid": True, "message": "That username is already taken."})
    return jsonify({"available": True, "valid": True, "message": "Username is available!"})


@app.route("/register", methods=["GET", "POST"])
def register():
    """Register a new user account with Werkzeug password hashing."""
    if "user" in session:
        return redirect(url_for("dashboard"))

    form_values = {"username": "", "display_name": "", "email": ""}

    if request.method == "POST":
        validate_csrf_token()
        username = request.form.get("username", "").strip()
        display_name = " ".join(request.form.get("display_name", "").split())
        email = request.form.get("email", "").strip().lower()
        password = request.form.get("password", "")
        confirm_password = request.form.get("confirm_password", "")

        form_values = {"username": username, "display_name": display_name, "email": email}

        if not USERNAME_PATTERN.match(username):
            flash("Username must be 3-32 characters (letters, numbers, ., _, -).", "error")
            session["_sound_cue"] = "error"
            return render_template("register.html", form_values=form_values, shake=True), 400

        if email and (len(email) > 120 or not EMAIL_PATTERN.match(email)):
            flash("Please provide a valid email address or leave it blank.", "error")
            session["_sound_cue"] = "error"
            return render_template("register.html", form_values=form_values, shake=True), 400

        if len(password) < 6:
            flash("Password must be at least 6 characters long.", "error")
            session["_sound_cue"] = "error"
            return render_template("register.html", form_values=form_values, shake=True), 400

        if confirm_password != password:
            flash("Passwords do not match. Please double-check and try again.", "error")
            session["_sound_cue"] = "error"
            return render_template("register.html", form_values=form_values, shake=True), 400

        hashed_password = generate_password_hash(password)
        db = get_db()
        try:
            existing = db.execute(
                "SELECT id FROM users WHERE LOWER(username) = LOWER(?)",
                (username,),
            ).fetchone()
            if existing:
                flash("An account with that username already exists.", "error")
                session["_sound_cue"] = "error"
                return render_template("register.html", form_values=form_values, shake=True), 409

            now = utc_now_str()
            cur = db.execute(
                """
                INSERT INTO users (username, password, display_name, email, role, created_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (username, hashed_password, display_name or username, email, "Member", now),
            )
            db.commit()
            log_auth_event(
                username=username,
                event="REGISTER",
                details="New user account created with hashed password.",
                user_id=cur.lastrowid,
            )
        except sqlite3.IntegrityError:
            flash("An account with that username already exists.", "error")
            session["_sound_cue"] = "error"
            return render_template("register.html", form_values=form_values, shake=True), 409

        flash(f"Account '{username}' created! You can now sign in.", "success")
        session["_celebrate"] = "register"
        session["_sound_cue"] = "success"
        return redirect(url_for("login", registered=username))

    return render_template("register.html", form_values=form_values, shake=False)


@app.route("/login", methods=["GET", "POST"])
def login():
    """Authenticate an existing user and create a secure Flask session."""
    if "user" in session:
        return redirect(url_for("dashboard"))

    prefill_user = request.args.get("registered", "").strip()
    next_url = request.args.get("next", "")

    if request.method == "POST":
        validate_csrf_token()
        username = request.form.get("username", "").strip()
        password = request.form.get("password", "")
        remember = request.form.get("remember") == "on"
        next_url = request.form.get("next", "")

        db = get_db()
        user = db.execute(
            "SELECT id, username, password, display_name, role FROM users WHERE LOWER(username) = LOWER(?)",
            (username,),
        ).fetchone()

        if user and check_password_hash(user["password"], password):
            # Regenerate CSRF token on login to prevent fixation
            session.clear()
            session.permanent = remember
            session["user"] = user["username"]
            session["user_id"] = user["id"]
            session["display_name"] = user["display_name"] or user["username"]
            session["role"] = user["role"] or "Member"
            session["login_time"] = utc_now_str()
            session["_csrf_token"] = secrets.token_urlsafe(32)
            session["_celebrate"] = "login"
            session["_sound_cue"] = "login"

            db.execute(
                "UPDATE users SET last_login = ? WHERE id = ?",
                (session["login_time"], user["id"]),
            )
            db.commit()

            log_auth_event(
                username=user["username"],
                event="LOGIN",
                details=f"Authenticated successfully ({'persistent' if remember else 'session'} cookie).",
                user_id=user["id"],
            )

            flash(f"Welcome back, {session['display_name']}! Your session is now active.", "success")
            if is_safe_next_url(next_url):
                return redirect(next_url)
            return redirect(url_for("dashboard"))

        log_auth_event(
            username=username or "unknown",
            event="FAILED_LOGIN",
            details="Invalid username or password attempt.",
            user_id=user["id"] if user else None,
        )
        flash("Invalid username or password. Please try again.", "error")
        session["_sound_cue"] = "error"
        return (
            render_template(
                "login.html",
                prefill_user=username,
                next_url=next_url,
                demo_username=DEMO_USERNAME,
                demo_password=DEMO_PASSWORD_PLAIN,
                shake=True,
            ),
            401,
        )

    return render_template(
        "login.html",
        prefill_user=prefill_user,
        next_url=next_url,
        demo_username=DEMO_USERNAME,
        demo_password=DEMO_PASSWORD_PLAIN,
        shake=False,
    )


@app.route("/logout", methods=["GET", "POST"])
def logout():
    """Safely clear the user session and redirect to the login screen."""
    if request.method == "POST":
        validate_csrf_token()

    username = session.get("user")
    user_id = session.get("user_id")
    if username:
        log_auth_event(
            username=username,
            event="LOGOUT",
            details="User signed out safely and session was cleared.",
            user_id=user_id,
        )

    session.clear()
    session["_sound_cue"] = "logout"
    flash("You have been logged out securely.", "info")
    return redirect(url_for("login"))


# ---------------------------------------------------------------------------
# Protected Routes: Dashboard & Team Directory CRUD (Extending Task 1)
# ---------------------------------------------------------------------------

@app.route("/dashboard")
@login_required
def dashboard():
    search_query = request.args.get("q", "").strip()
    status_filter = request.args.get("status", "").strip()
    active_tab = request.args.get("tab", "directory").strip()
    if active_tab not in ("directory", "security", "accounts"):
        active_tab = "directory"
    return render_dashboard_page(
        search_query=search_query,
        status_filter=status_filter,
        active_tab=active_tab,
    )


@app.route("/members/add", methods=["POST"])
@login_required
def add_member():
    validate_csrf_token()
    raw = {
        "name": request.form.get("name", ""),
        "email": request.form.get("email", ""),
        "role": request.form.get("role", "Member"),
        "phone": request.form.get("phone", ""),
        "status": request.form.get("status", "Active"),
    }
    cleaned, error = validate_member_input(**raw)
    if error:
        flash(error, "error")
        session["_sound_cue"] = "error"
        return render_dashboard_page(form_data=cleaned, status_code=400)

    db = get_db()
    try:
        exists = db.execute(
            "SELECT id FROM directory_members WHERE LOWER(email) = LOWER(?)",
            (cleaned["email"],),
        ).fetchone()
        if exists:
            flash("A team member with that email address already exists.", "error")
            session["_sound_cue"] = "error"
            return render_dashboard_page(form_data=cleaned, status_code=409)

        db.execute(
            """
            INSERT INTO directory_members (name, email, role, phone, status, added_by)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                cleaned["name"],
                cleaned["email"],
                cleaned["role"],
                cleaned["phone"],
                cleaned["status"],
                session["user"],
            ),
        )
        db.commit()
    except sqlite3.IntegrityError:
        flash("A team member with that email address already exists.", "error")
        session["_sound_cue"] = "error"
        return render_dashboard_page(form_data=cleaned, status_code=409)

    log_auth_event(
        username=session["user"],
        event="MEMBER_ADDED",
        details=f"Added '{cleaned['name']}' ({cleaned['role']}) to directory.",
        user_id=session.get("user_id"),
    )
    flash(f"Team member '{cleaned['name']}' added successfully.", "success")
    session["_sound_cue"] = "success"
    return redirect(url_for("dashboard"))


@app.route("/members/edit/<int:member_id>", methods=["GET", "POST"])
@login_required
def edit_member(member_id: int):
    db = get_db()
    member = db.execute(
        "SELECT id, name, email, role, phone, status, added_by, created_at FROM directory_members WHERE id = ?",
        (member_id,),
    ).fetchone()
    if member is None:
        flash("Team member not found.", "error")
        session["_sound_cue"] = "error"
        return redirect(url_for("dashboard"))

    if request.method == "POST":
        validate_csrf_token()
        raw = {
            "name": request.form.get("name", ""),
            "email": request.form.get("email", ""),
            "role": request.form.get("role", "Member"),
            "phone": request.form.get("phone", ""),
            "status": request.form.get("status", "Active"),
        }
        cleaned, error = validate_member_input(**raw)
        if error:
            flash(error, "error")
            session["_sound_cue"] = "error"
            return render_dashboard_page(edit_member={"id": member_id, **cleaned}, status_code=400)

        try:
            duplicate = db.execute(
                "SELECT id FROM directory_members WHERE LOWER(email) = LOWER(?) AND id != ?",
                (cleaned["email"], member_id),
            ).fetchone()
            if duplicate:
                flash("Another team member already uses that email address.", "error")
                session["_sound_cue"] = "error"
                return render_dashboard_page(edit_member={"id": member_id, **cleaned}, status_code=409)

            db.execute(
                """
                UPDATE directory_members
                SET name = ?, email = ?, role = ?, phone = ?, status = ?
                WHERE id = ?
                """,
                (
                    cleaned["name"],
                    cleaned["email"],
                    cleaned["role"],
                    cleaned["phone"],
                    cleaned["status"],
                    member_id,
                ),
            )
            db.commit()
        except sqlite3.IntegrityError:
            flash("Another team member already uses that email address.", "error")
            session["_sound_cue"] = "error"
            return render_dashboard_page(edit_member={"id": member_id, **cleaned}, status_code=409)

        log_auth_event(
            username=session["user"],
            event="MEMBER_UPDATED",
            details=f"Updated directory profile #{member_id} ({cleaned['name']}).",
            user_id=session.get("user_id"),
        )
        flash(f"Updated '{cleaned['name']}' successfully.", "success")
        session["_sound_cue"] = "success"
        return redirect(url_for("dashboard"))

    search_query = request.args.get("q", "").strip()
    status_filter = request.args.get("status", "").strip()
    return render_dashboard_page(
        search_query=search_query,
        status_filter=status_filter,
        edit_member=member,
    )


@app.route("/members/delete/<int:member_id>", methods=["POST"])
@login_required
def delete_member(member_id: int):
    validate_csrf_token()
    db = get_db()
    member = db.execute(
        "SELECT name FROM directory_members WHERE id = ?",
        (member_id,),
    ).fetchone()
    if member is None:
        flash("Team member not found.", "error")
        session["_sound_cue"] = "error"
        return redirect(url_for("dashboard"))

    db.execute("DELETE FROM directory_members WHERE id = ?", (member_id,))
    db.commit()
    log_auth_event(
        username=session["user"],
        event="MEMBER_DELETED",
        details=f"Removed '{member['name']}' from directory.",
        user_id=session.get("user_id"),
    )
    flash(f"Removed '{member['name']}' from the directory.", "info")
    session["_sound_cue"] = "delete"
    return redirect(url_for("dashboard"))


@app.route("/account/password", methods=["POST"])
@login_required
def change_password():
    validate_csrf_token()
    current_pw = request.form.get("current_password", "")
    new_pw = request.form.get("new_password", "")
    confirm_pw = request.form.get("confirm_new_password", "")

    db = get_db()
    user = db.execute(
        "SELECT id, username, password FROM users WHERE id = ?",
        (session.get("user_id"),),
    ).fetchone()
    if user is None:
        session.clear()
        return redirect(url_for("login"))

    if not check_password_hash(user["password"], current_pw):
        flash("Current password is incorrect.", "error")
        session["_sound_cue"] = "error"
        return redirect(url_for("dashboard", tab="security"))

    if len(new_pw) < 6:
        flash("New password must be at least 6 characters long.", "error")
        session["_sound_cue"] = "error"
        return redirect(url_for("dashboard", tab="security"))

    if new_pw != confirm_pw:
        flash("New password confirmation does not match.", "error")
        session["_sound_cue"] = "error"
        return redirect(url_for("dashboard", tab="security"))

    if check_password_hash(user["password"], new_pw):
        flash("Please choose a different password from your current one.", "warning")
        session["_sound_cue"] = "error"
        return redirect(url_for("dashboard", tab="security"))

    new_hash = generate_password_hash(new_pw)
    db.execute("UPDATE users SET password = ? WHERE id = ?", (new_hash, user["id"]))
    db.commit()

    log_auth_event(
        username=user["username"],
        event="PASSWORD_CHANGED",
        details="Account password re-hashed and updated securely.",
        user_id=user["id"],
    )
    flash("Password updated and re-hashed securely!", "success")
    session["_sound_cue"] = "success"
    return redirect(url_for("dashboard", tab="security"))


# ---------------------------------------------------------------------------
# Custom Error Handlers
# ---------------------------------------------------------------------------

@app.errorhandler(400)
def handle_bad_request(err):
    flash(getattr(err, "description", "Bad request. Please try again."), "error")
    session["_sound_cue"] = "error"
    return redirect(url_for("dashboard") if "user" in session else url_for("login"))


@app.errorhandler(404)
def handle_not_found(_err):
    if "user" in session:
        flash("That page does not exist. Returned to your dashboard.", "warning")
        return redirect(url_for("dashboard"))
    flash("That page does not exist. Please sign in.", "warning")
    return redirect(url_for("login"))


init_db()

if __name__ == "__main__":
    app.run(debug=True)
