# AI Classroom Attendance Test System (Max 10 Students)

A mobile-first full-stack MVP for classroom attendance using **InsightFace (`buffalo_l`)** face recognition, **FastAPI + SQLite**, and a **React (Vite + Tailwind CSS) + Firebase Google Sign-In** frontend.

---

## Project Structure

```text
AIttendance/
├── backend/
│   ├── main.py             # FastAPI endpoints & CORS
│   ├── face_engine.py      # InsightFace buffalo_l embedding & matching logic
│   ├── database.py         # SQLite schema & queries (attendance.db)
│   └── requirements.txt
└── frontend/
    ├── src/
    │   ├── App.jsx
    │   ├── api.js
    │   ├── firebase.js
    │   └── components/
    │       ├── LoginScreen.jsx
    │       ├── AttendanceTab.jsx
    │       ├── StudentsTab.jsx
    │       └── HistoryTab.jsx
    ├── .env.example
    ├── index.html
    ├── package.json
    └── vite.config.js
```

---

## Setup & Running Locally

### 1. Backend Setup (`http://localhost:8000`)

Open a terminal in the project root:

```bash
cd backend
python -m venv .venv
```

Activate the virtual environment:

- **Windows (PowerShell):**
  ```powershell
  .\.venv\Scripts\Activate.ps1
  ```
- **Windows (CMD):**
  ```cmd
  .venv\Scripts\activate.bat
  ```
- **macOS / Linux:**
  ```bash
  source .venv/bin/activate
  ```

Install Python dependencies and start FastAPI:

```bash
pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```

> **Note:** On first startup, InsightFace automatically downloads the `buffalo_l` model pack (`~/.insightface/models/buffalo_l`). Classroom photos are processed strictly in memory and never saved to disk.

---

### 2. Frontend Setup (`http://localhost:5173`)

1. In [Firebase Console](https://console.firebase.google.com/), create a project, enable **Authentication → Sign-in method → Google**, and register a Web App.
2. Open a second terminal in `frontend/`:

```bash
cd frontend
cp .env.example .env
```
*(On Windows CMD: `copy .env.example .env`)*

3. Fill in your Firebase keys in `frontend/.env`.
4. Install Node dependencies and start the Vite dev server:

```bash
npm install
npm run dev
```

*(If PowerShell blocks `npm` scripts on Windows, run `npm.cmd install` and `npm.cmd run dev`.)*

5. Open `http://localhost:5173` in your browser.

---

## API Overview

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/students` | List enrolled students & count (excludes raw embeddings) |
| `POST` | `/api/students/enroll` | Enroll 1 student (3–5 photos, max 10 students total) |
| `DELETE` | `/api/students/{student_id}` | Delete an enrolled student |
| `POST` | `/api/attendance/analyze` | Match 1–5 classroom photos against enrolled embeddings |
| `POST` | `/api/attendance/save` | Save verified Present/Absent roll numbers to SQLite |
| `GET` | `/api/attendance/logs` | Retrieve saved attendance sessions (newest first) |
