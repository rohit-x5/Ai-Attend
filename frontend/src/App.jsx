import { useCallback, useEffect, useState } from "react";
import {
  Camera,
  CheckCircle2,
  ClipboardList,
  Loader2,
  LogOut,
  ScanFace,
  ShieldCheck,
  Users,
  XCircle,
} from "lucide-react";
import {
  clearStoredSession,
  fetchCurrentUser,
  fetchStudents,
  getStoredSession,
  logoutSession,
  setUnauthorizedHandler,
} from "./api";
import AdminUsersTab from "./components/AdminUsersTab";
import AttendanceTab from "./components/AttendanceTab";
import HistoryTab from "./components/HistoryTab";
import LoginScreen from "./components/LoginScreen";
import StudentsTab from "./components/StudentsTab";
import { logoutFirebase } from "./firebase";

export default function App() {
  const [user, setUser] = useState(undefined);
  const [activeTab, setActiveTab] = useState("attendance");
  const [students, setStudents] = useState([]);
  const [studentsLoading, setStudentsLoading] = useState(false);
  const [historyRefresh, setHistoryRefresh] = useState(0);
  const [toast, setToast] = useState(null);

  const showToast = useCallback((message, type = "success") => {
    setToast({ id: Date.now(), message, type });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(timer);
  }, [toast]);

  const handleForceLogout = useCallback(() => {
    clearStoredSession();
    setUser(null);
    setStudents([]);
    setActiveTab("attendance");
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(handleForceLogout);
    return () => setUnauthorizedHandler(null);
  }, [handleForceLogout]);

  useEffect(() => {
    let active = true;
    async function restoreSession() {
      const stored = getStoredSession();
      if (!stored?.token) {
        if (active) setUser(null);
        return;
      }
      try {
        const res = await fetchCurrentUser();
        if (active) setUser(res.user);
      } catch {
        clearStoredSession();
        if (active) setUser(null);
      }
    }
    restoreSession();
    return () => {
      active = false;
    };
  }, []);

  const loadStudents = useCallback(async () => {
    setStudentsLoading(true);
    try {
      const data = await fetchStudents();
      setStudents(data.students || []);
    } catch (err) {
      showToast(err.message || "Could not load students.", "error");
    } finally {
      setStudentsLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    if (user) {
      loadStudents();
    }
  }, [user, loadStudents]);

  async function handleLogout() {
    await logoutSession();
    await logoutFirebase();
    setUser(null);
    setStudents([]);
    setActiveTab("attendance");
  }

  function handleLoginSuccess(session) {
    setUser(session.user);
    setActiveTab("attendance");
  }

  if (user === undefined) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
      </div>
    );
  }

  if (!user) {
    return <LoginScreen onLoginSuccess={handleLoginSuccess} />;
  }

  const isAdmin = user.role === "admin";
  const accountLabel = isAdmin
    ? user.contact
    : `${user.user_id} • ${user.contact}`;
  const facultyIdentifier = isAdmin
    ? user.contact
    : `${user.name || user.user_id} (${user.user_id})`;

  return (
    <div className="min-h-screen bg-slate-100 flex justify-center">
      <div className="w-full max-w-md min-h-screen bg-slate-50 flex flex-col border-x border-slate-200/80 shadow-xs">
        <header className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-slate-200 px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
              <ScanFace className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h1 className="text-sm font-bold text-slate-900 truncate">
                  {user.name || user.user_id}
                </h1>
                <span
                  className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${
                    isAdmin
                      ? "bg-indigo-100 text-indigo-700"
                      : "bg-emerald-100 text-emerald-700"
                  }`}
                >
                  {isAdmin ? "Admin" : "User"}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 truncate">
                {accountLabel}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            title="Logout"
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-rose-600 bg-slate-100 hover:bg-rose-50 px-2.5 py-1.5 rounded-lg transition-colors shrink-0 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Logout</span>
          </button>
        </header>

        {toast && (
          <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 w-full max-w-sm px-4">
            <div
              className={`rounded-xl px-4 py-3 shadow-lg border text-xs font-medium flex items-center gap-2 ${
                toast.type === "error"
                  ? "bg-rose-50 border-rose-200 text-rose-800"
                  : "bg-emerald-50 border-emerald-200 text-emerald-800"
              }`}
            >
              {toast.type === "error" ? (
                <XCircle className="w-4 h-4 shrink-0 text-rose-600" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
              )}
              <span>{toast.message}</span>
            </div>
          </div>
        )}

        <main className="flex-1 p-4 pb-24">
          {activeTab === "attendance" && (
            <AttendanceTab
              facultyEmail={facultyIdentifier}
              students={students}
              enrolledCount={students.length}
              onNotify={showToast}
              onSaved={() => setHistoryRefresh((n) => n + 1)}
            />
          )}
          {activeTab === "students" && (
            <StudentsTab
              students={students}
              loading={studentsLoading}
              currentUser={user}
              facultyEmail={facultyIdentifier}
              onRefresh={loadStudents}
              onNotify={showToast}
            />
          )}
          {activeTab === "history" && (
            <HistoryTab
              students={students}
              refreshTrigger={historyRefresh}
              onNotify={showToast}
            />
          )}
          {activeTab === "users" && isAdmin && (
            <AdminUsersTab onNotify={showToast} />
          )}
        </main>

        <nav
          className={`sticky bottom-0 z-20 bg-white border-t border-slate-200 grid ${
            isAdmin ? "grid-cols-4" : "grid-cols-3"
          }`}
        >
          <NavTabButton
            active={activeTab === "attendance"}
            onClick={() => setActiveTab("attendance")}
            icon={<Camera className="w-5 h-5" />}
            label="Attendance"
          />
          <NavTabButton
            active={activeTab === "students"}
            onClick={() => setActiveTab("students")}
            icon={<Users className="w-5 h-5" />}
            label={`Students (${students.length}/10)`}
          />
          <NavTabButton
            active={activeTab === "history"}
            onClick={() => setActiveTab("history")}
            icon={<ClipboardList className="w-5 h-5" />}
            label="History"
          />
          {isAdmin && (
            <NavTabButton
              active={activeTab === "users"}
              onClick={() => setActiveTab("users")}
              icon={<ShieldCheck className="w-5 h-5" />}
              label="Users"
            />
          )}
        </nav>
      </div>
    </div>
  );
}

function NavTabButton({ active, onClick, icon, label }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex flex-col items-center justify-center py-2.5 px-1 text-[11px] font-semibold transition-colors cursor-pointer ${
        active
          ? "text-indigo-600 bg-indigo-50/50"
          : "text-slate-500 hover:text-slate-800"
      }`}
    >
      {icon}
      <span className="mt-1 truncate">{label}</span>
    </button>
  );
}
