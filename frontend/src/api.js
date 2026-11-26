import { compressImageFiles } from "./utils/imageCompress";

const SESSION_STORAGE_KEY = "aittendance_session_v1";
const BACKEND_URL_STORAGE_KEY = "aittendance_backend_url_v1";

const configuredBase = (import.meta.env.VITE_API_BASE_URL || "").replace(
  /\/$/,
  ""
);
const isLocalTarget = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(
  configuredBase
);

export function getSavedBackendUrl() {
  try {
    return (localStorage.getItem(BACKEND_URL_STORAGE_KEY) || "")
      .trim()
      .replace(/\/$/, "");
  } catch {
    return "";
  }
}

export function setSavedBackendUrl(url) {
  const clean = (url || "").trim().replace(/\/$/, "");
  if (!clean) {
    localStorage.removeItem(BACKEND_URL_STORAGE_KEY);
  } else {
    localStorage.setItem(BACKEND_URL_STORAGE_KEY, clean);
  }
}

export function getEffectiveApiBase() {
  if (import.meta.env.DEV && (!configuredBase || isLocalTarget)) {
    return "";
  }
  const saved = getSavedBackendUrl();
  if (saved) return saved;
  return configuredBase;
}

export function isProductionMissingBackendUrl() {
  return !import.meta.env.DEV && !getEffectiveApiBase();
}

let unauthorizedHandler = null;

export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = handler;
}

export function getStoredSession() {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.token || !parsed?.user) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveStoredSession(session) {
  localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
}

export function clearStoredSession() {
  localStorage.removeItem(SESSION_STORAGE_KEY);
}

async function request(path, options = {}, { auth = true } = {}) {
  const apiBase = getEffectiveApiBase();
  if (!import.meta.env.DEV && !apiBase) {
    throw new Error(
      "Backend Server URL is not set. Enter your FastAPI HTTPS URL (from ngrok or Render/Railway) under Backend Settings."
    );
  }

  const headers = new Headers(options.headers || {});
  if (apiBase.includes("ngrok")) {
    headers.set("ngrok-skip-browser-warning", "1");
  }
  if (auth) {
    const session = getStoredSession();
    if (session?.token) {
      headers.set("Authorization", `Bearer ${session.token}`);
    }
  }

  let res;
  try {
    res = await fetch(`${apiBase}${path}`, {
      ...options,
      headers,
    });
  } catch (err) {
    throw new Error(
      `Cannot reach backend server (${err?.message || "network error"}). Make sure FastAPI is running and the Backend URL is correct.`
    );
  }
  return handleResponse(res, auth);
}

async function handleResponse(response, triggerUnauthorized) {
  const rawText = await response.text();
  let data = {};
  try {
    data = rawText ? JSON.parse(rawText) : {};
  } catch {
    data = {};
  }

  if (!response.ok) {
    if (response.status === 401 && triggerUnauthorized) {
      clearStoredSession();
      unauthorizedHandler?.();
    }
    if (response.status === 503) {
      throw new Error(
        data?.detail ||
          "Server busy or tunnel unavailable (503). Verify FastAPI is running on port 8000 and retry."
      );
    }
    const message =
      data?.detail || `Request failed with status ${response.status}`;
    throw new Error(message);
  }
  return data;
}

// ---------------------------------------------------------------------------
// Auth API
// ---------------------------------------------------------------------------

export async function loginAdminWithGoogleToken(idToken) {
  return request(
    "/api/auth/admin-login",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id_token: idToken }),
    },
    { auth: false }
  );
}

export async function requestUserOtp(userId) {
  return request(
    "/api/auth/user/request-otp",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user_id: userId }),
    },
    { auth: false }
  );
}

export async function verifyUserOtp(userId, otp) {
  return request(
    "/api/auth/user/verify-otp",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user_id: userId, otp }),
    },
    { auth: false }
  );
}

export async function fetchCurrentUser() {
  return request("/api/auth/me");
}

export async function logoutSession() {
  try {
    await request("/api/auth/logout", { method: "POST" });
  } catch {
    // Ignore errors during logout cleanup
  } finally {
    clearStoredSession();
  }
}

// ---------------------------------------------------------------------------
// Admin Users API
// ---------------------------------------------------------------------------

export async function fetchAdminUsers() {
  return request("/api/admin/users");
}

export async function createAdminUser({ userId, whatsappNo, name }) {
  return request("/api/admin/users", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      user_id: userId,
      whatsapp_no: whatsappNo,
      name,
    }),
  });
}

export async function deleteAdminUser(recordId) {
  return request(`/api/admin/users/${recordId}`, {
    method: "DELETE",
  });
}

// ---------------------------------------------------------------------------
// Students & Attendance API (scoped to authenticated user's records)
// ---------------------------------------------------------------------------

export async function fetchStudents() {
  return request("/api/students");
}

export async function enrollStudent({
  name,
  rollNo,
  division,
  mobileNo,
  facultyEmail,
  files,
}) {
  const compressed = await compressImageFiles(files);
  const formData = new FormData();
  formData.append("name", name);
  formData.append("roll_no", rollNo);
  formData.append("division", division);
  formData.append("mobile_no", mobileNo);
  formData.append("faculty_email", facultyEmail || "");
  compressed.forEach((file) => {
    formData.append("files", file);
  });

  return request("/api/students/enroll", {
    method: "POST",
    body: formData,
  });
}

export async function deleteStudentById(studentId) {
  return request(`/api/students/${studentId}`, {
    method: "DELETE",
  });
}

export async function analyzeAttendance({
  subject,
  division,
  facultyEmail,
  files,
}) {
  const compressed = await compressImageFiles(files);
  const formData = new FormData();
  formData.append("subject", subject);
  formData.append("division", division || "");
  formData.append("faculty_email", facultyEmail || "");
  compressed.forEach((file) => {
    formData.append("files", file);
  });

  return request("/api/attendance/analyze", {
    method: "POST",
    body: formData,
  });
}

export async function saveAttendance({
  subject,
  facultyEmail,
  presentRollNos,
  absentRollNos,
}) {
  return request("/api/attendance/save", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      subject,
      faculty_email: facultyEmail,
      present_roll_nos: presentRollNos,
      absent_roll_nos: absentRollNos,
    }),
  });
}

export async function fetchAttendanceLogs() {
  return request("/api/attendance/logs");
}
