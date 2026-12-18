# AuthPulse Hub — Python Full Stack Web Development (Task 2)

An enhanced **User Authentication System** built with **Python (Flask)**, **Werkzeug Security**, **SQLite3**, **Session Management**, and **CSRF Protection** — seamlessly extending the Task-1 **Team Directory** into a protected multi-tab workspace.

It features **4 curated color themes**, **fluid motion choreography**, an **interactive constellation canvas**, **celebration particle bursts**, and a **built-in Web Audio API sound engine** with zero external audio files.

---

## Key Features

### Authentication & Security (Task 2 Core)
- **User Registration (`/register`)** — Unique username enforcement, live `/api/check-username` availability feedback, animated 5-rule password strength meter, confirm password matching, and salted Werkzeug password hashing.
- **User Login (`/login`)** — Verifies hashed credentials using `check_password_hash()`, rotates session CSRF tokens on login, supports optional 7-day persistent session cookie, and offers a quick demo account auto-fill (`demo` / `Demo@1234`).
- **Protected Dashboard (`/dashboard`)** — Guarded by the `@login_required` decorator; unauthenticated requests redirect safely to `/login` with a flash alert and validated `next` redirect.
- **Password Rotation (`/account/password`)** — Logged-in users can verify their current password and re-hash a new one directly from the Security tab.
- **Safe Logout (`/logout`)** — Clears the Flask session, logs the `LOGOUT` event, and redirects to `/login`.
- **Extended Task-1 Team Directory CRUD** — Add, search, filter by status, edit, and delete team members inside `directory_members` behind authentication, with an animated delete confirmation modal.
- **Live Security & Audit Log (`auth_logs`)** — Records `REGISTER`, `LOGIN`, `FAILED_LOGIN`, `LOGOUT`, `PASSWORD_CHANGED`, and directory actions, plus a masked hash preview showing the actual Werkzeug algorithm (e.g. `scrypt`).
- **Defense-in-Depth Hardening** — `HttpOnly` & `SameSite=Lax` cookies, constant-time `hmac.compare_digest` CSRF checks on all POST forms, local-only `next` URL validation, and security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`).

### Visuals, Motion & Interactive Sound
- **4 Curated Color Themes** (persisted in `localStorage`, switchable live from the top-right dock):
  - **Aurora** (default) — Midnight indigo, electric cyan, violet & emerald
  - **Sunset** — Deep plum-slate, amber gold, coral & magenta
  - **Ocean** — Abyssal teal, turquoise, cerulean & seafoam
  - **Prism** — Bright pearlescent studio light mode with sapphire & berry accents
- **Motion System** — Animated aurora gradient orbs, interactive pointer-reactive constellation canvas, 3D specular tilt cards, orbiting security shield visual, staggered entrance choreography, button shimmer & click ripples, smooth page transitions, error shakes, KPI count-up animations, sliding tab indicator, and confetti bursts on login/register/theme changes. Includes a **Motion / Calm** toggle and respects `prefers-reduced-motion`.
- **Web Audio Sound Engine** — Synthesizes crisp, low-latency sounds directly in the browser with **3 sound packs** (`Crystal`, `Soft`, `Cyber`), volume slider, mute toggle with animated equalizer bars, and preview chime button:
  - Subtle hover & typing ticks (throttled for comfort)
  - Click, tab switch, toggle & modal open/close pops
  - Shimmering chord on theme switch
  - Ascending celebratory chime on login/register & 5/5 password strength
  - Gentle descending cadence on logout & distinct warning/error/delete tones

---

## Project Structure

```text
python-fullstack-task2/
├── app.py                   # Flask app, auth, CSRF, SQLite schema & CRUD routes
├── database.db              # Auto-created & seeded on first startup
├── requirements.txt         # Flask & Werkzeug dependencies
├── README.md                # Documentation & authentication flow
├── templates/
│   ├── base.html            # Shared shell, control dock, aurora canvas & toasts
│   ├── login.html           # Enhanced animated sign-in page
│   ├── register.html        # Registration page with live checks & strength meter
│   └── dashboard.html       # Protected dashboard (Directory, Security, Accounts)
└── static/
    ├── style.css            # 4-theme glassmorphic design system & animations
    ├── app.js               # Web Audio engine, canvas FX, tilt & live form UX
    └── images/
        ├── hero-team.jpg
        └── directory-cloud.jpg
```

---

## Database Design (SQLite)

| Table | Purpose | Key Columns |
| --- | --- | --- |
| `users` | Auth accounts | `id`, `username` (UNIQUE), `password` (Hashed), `display_name`, `email`, `role`, `created_at`, `last_login` |
| `directory_members` | Extended Task-1 team directory | `id`, `name`, `email` (UNIQUE), `role`, `phone`, `status`, `added_by`, `created_at` |
| `auth_logs` | Security & activity audit trail | `id`, `user_id`, `username`, `event`, `details`, `ip_address`, `created_at` |

---

## Authentication Flow

1. **First Launch (`init_db`)** creates `users`, `directory_members`, and `auth_logs` in `database.db`, seeding one demo account (`demo` / `Demo@1234`, hashed with Werkzeug) and sample team directory rows if empty.
2. **Registration (`POST /register`)** validates input & CSRF token, ensures username uniqueness, hashes the password with `generate_password_hash()`, stores the user in SQLite, logs `REGISTER`, and redirects to `/login`.
3. **Login (`POST /login`)** validates CSRF token, checks `check_password_hash()`, refreshes the session with `user`, `user_id`, `display_name`, `role`, and `login_time`, logs `LOGIN`, and redirects to `/dashboard`.
4. **Access Control (`@login_required`)** checks `'user' in session` before granting access to `/dashboard`, `/members/*`, or `/account/password`.
5. **Logout (`POST/GET /logout`)** logs `LOGOUT`, clears the session, and redirects back to `/login`.

---

## How to Run

From `C:\Users\sendi\.gemini\antigravity\scratch\python-fullstack-task2`:

1. **Run using the existing virtual environment** (from Task 1) or create a fresh one:
   ```powershell
   # Option A: Fresh venv
   python -m venv venv
   .\venv\Scripts\python.exe -m pip install -r requirements.txt
   .\venv\Scripts\python.exe app.py

   # Option B: Reuse Task 1's already-installed venv directly
   ..\python-fullstack-task1\venv\Scripts\python.exe app.py
   ```
2. **Open in your browser:**
   - Register: `http://127.0.0.1:5000/register`
   - Login: `http://127.0.0.1:5000/login`
   - Dashboard (protected): `http://127.0.0.1:5000/dashboard`
   - Demo account: **`demo`** / **`Demo@1234`** (or click **Auto-fill** on the login page)

> **Note:** On `http://127.0.0.1:5000`, browsers unlock Web Audio sound automatically on your first click or key press. Use the floating **Sound** button and gear icon in the top-right dock to switch packs (`Crystal`, `Soft`, `Cyber`), adjust volume, or mute anytime.

---

## Task 2 Deliverables Checklist

- [x] Updated project folder (`python-fullstack-task2/`)
- [x] `database.db` auto-generated & populated on startup
- [x] Registration, Login, Protected Dashboard & Logout routes
- [x] `README.md` explaining authentication flow, security concepts & setup
- [ ] Screenshots of Registration, Login & Dashboard (capture from browser after launching)
