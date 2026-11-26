import { useState } from "react";
import {
  AlertCircle,
  KeyRound,
  Loader2,
  MessageCircle,
  ScanFace,
  Server,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import {
  getEffectiveApiBase,
  getSavedBackendUrl,
  isProductionMissingBackendUrl,
  loginAdminWithGoogleToken,
  requestUserOtp,
  saveStoredSession,
  setSavedBackendUrl,
  verifyUserOtp,
} from "../api";
import { isFirebaseConfigured, signInWithGoogle } from "../firebase";

export default function LoginScreen({ onLoginSuccess }) {
  const [mode, setMode] = useState("admin"); // "admin" | "user"
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [showBackendInput, setShowBackendInput] = useState(() =>
    isProductionMissingBackendUrl()
  );
  const [backendUrlInput, setBackendUrlInput] = useState(
    () => getSavedBackendUrl() || getEffectiveApiBase()
  );

  // User OTP login state
  const [userId, setUserId] = useState("");
  const [otp, setOtp] = useState("");
  const [otpInfo, setOtpInfo] = useState(null);

  function saveBackendUrl(nextUrl) {
    setSavedBackendUrl(nextUrl);
    setBackendUrlInput(nextUrl.trim().replace(/\/$/, ""));
  }

  function switchMode(nextMode) {
    setMode(nextMode);
    setError("");
  }

  async function handleGoogleLogin() {
    setError("");
    setLoading(true);
    try {
      const { idToken } = await signInWithGoogle();
      const session = await loginAdminWithGoogleToken(idToken);
      saveStoredSession(session);
      onLoginSuccess(session);
    } catch (err) {
      setError(err.message || "Unable to sign in with Google.");
    } finally {
      setLoading(false);
    }
  }

  async function handleSendOtp(event) {
    event.preventDefault();
    if (!userId.trim()) {
      setError("Please enter your User ID.");
      return;
    }
    setError("");
    setLoading(true);
    try {
      const result = await requestUserOtp(userId.trim());
      setOtpInfo(result);
      setOtp("");
    } catch (err) {
      setError(err.message || "Failed to send OTP.");
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyOtp(event) {
    event.preventDefault();
    if (!otp.trim()) {
      setError("Please enter the OTP sent to your WhatsApp.");
      return;
    }
    setError("");
    setLoading(true);
    try {
      const session = await verifyUserOtp(
        otpInfo?.user_id || userId.trim(),
        otp.trim()
      );
      saveStoredSession(session);
      onLoginSuccess(session);
    } catch (err) {
      setError(err.message || "Invalid OTP.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-sm border border-slate-200 p-6 space-y-5">
        <div className="flex flex-col items-center text-center space-y-2.5 pt-1">
          <div className="w-14 h-14 rounded-2xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600">
            <ScanFace className="w-8 h-8" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              AI Classroom Attendance
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              InsightFace Recognition • Separate Accounts &amp; Records
            </p>
          </div>
        </div>

        {/* Role Selector */}
        <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => switchMode("admin")}
            className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              mode === "admin"
                ? "bg-white text-indigo-700 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            <span>Admin Login</span>
          </button>
          <button
            type="button"
            onClick={() => switchMode("user")}
            className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              mode === "user"
                ? "bg-white text-emerald-700 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <MessageCircle className="w-4 h-4" />
            <span>User Login (OTP)</span>
          </button>
        </div>

        {error && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-700 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {mode === "admin" ? (
          <div className="space-y-4">
            <div className="bg-slate-50 rounded-xl p-3.5 border border-slate-200/80 space-y-1.5 text-xs text-slate-600">
              <div className="font-semibold text-slate-800">
                Admin Portal (Google Sign-In)
              </div>
              <p>
                Manage your own students &amp; attendance records, plus register
                faculty/users with their User ID and WhatsApp number.
              </p>
            </div>

            {!isFirebaseConfigured && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-800 flex gap-2">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  Firebase keys missing in{" "}
                  <code className="font-mono">frontend/.env</code>.
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={handleGoogleLogin}
              disabled={loading}
              className="w-full flex items-center justify-center gap-3 bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 disabled:opacity-60 text-white font-semibold text-sm py-3 px-4 rounded-xl transition-colors cursor-pointer"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Signing in...</span>
                </>
              ) : (
                <>
                  <svg
                    className="w-4 h-4"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path
                      fill="currentColor"
                      d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81"
                    />
                  </svg>
                  <span>Login with Google</span>
                </>
              )}
            </button>
          </div>
        ) : !otpInfo ? (
          <form onSubmit={handleSendOtp} className="space-y-4">
            <div className="bg-slate-50 rounded-xl p-3.5 border border-slate-200/80 space-y-1 text-xs text-slate-600">
              <div className="font-semibold text-slate-800">
                Registered User Login
              </div>
              <p>
                Enter the User ID assigned by your Admin. A 6-digit OTP will be
                sent to your registered WhatsApp number.
              </p>
            </div>

            <div>
              <label
                htmlFor="login-user-id"
                className="block text-xs font-semibold text-slate-600 mb-1.5"
              >
                User ID
              </label>
              <input
                id="login-user-id"
                type="text"
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
                placeholder="e.g., FAC01"
                autoComplete="username"
                className="w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:bg-white"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-semibold text-sm py-3 px-4 rounded-xl transition-colors cursor-pointer"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Sending OTP...</span>
                </>
              ) : (
                <>
                  <MessageCircle className="w-4 h-4" />
                  <span>Send OTP to WhatsApp</span>
                </>
              )}
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp} className="space-y-4">
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-800 space-y-1">
              <p className="font-semibold">
                OTP sent for ID: {otpInfo.user_id}
              </p>
              <p>
                WhatsApp:{" "}
                <span className="font-mono font-semibold">
                  {otpInfo.masked_whatsapp}
                </span>
              </p>
            </div>

            {otpInfo.delivery_mode === "test_mode" && otpInfo.demo_otp && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 space-y-2">
                <p className="font-semibold">
                  Test Mode (No WhatsApp Business API configured)
                </p>
                <p>
                  Generated OTP:{" "}
                  <span className="font-mono font-bold text-sm tracking-wider bg-white px-2 py-0.5 rounded border border-amber-300">
                    {otpInfo.demo_otp}
                  </span>
                </p>
                {otpInfo.whatsapp_link && (
                  <a
                    href={otpInfo.whatsapp_link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-emerald-700 font-semibold underline"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>Forward OTP on WhatsApp</span>
                  </a>
                )}
              </div>
            )}

            <div>
              <label
                htmlFor="login-otp"
                className="block text-xs font-semibold text-slate-600 mb-1.5"
              >
                Enter 6-Digit OTP
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="login-otp"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value)}
                  placeholder="123456"
                  className="w-full rounded-xl border border-slate-300 bg-slate-50/70 pl-10 pr-3.5 py-2.5 text-sm tracking-widest font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:bg-white"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-semibold text-sm py-3 px-4 rounded-xl transition-colors cursor-pointer"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Verifying OTP...</span>
                </>
              ) : (
                <>
                  <UserCheck className="w-4 h-4" />
                  <span>Verify &amp; Login</span>
                </>
              )}
            </button>

            <div className="flex items-center justify-between text-xs">
              <button
                type="button"
                onClick={() => {
                  setOtpInfo(null);
                  setOtp("");
                  setError("");
                }}
                className="text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                Change User ID
              </button>
              <button
                type="button"
                onClick={handleSendOtp}
                disabled={loading}
                className="text-emerald-700 font-semibold hover:underline cursor-pointer"
              >
                Resend OTP
              </button>
            </div>
          </form>
        )}

        {!import.meta.env.DEV && (
          <div className="border-t border-slate-100 pt-3 space-y-2">
            <button
              type="button"
              onClick={() => setShowBackendInput((v) => !v)}
              className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 hover:text-indigo-600 cursor-pointer"
            >
              <Server className="w-3.5 h-3.5" />
              <span>
                {showBackendInput
                  ? "Hide Backend Server URL"
                  : `Backend Server: ${getEffectiveApiBase() || "Not configured"}`}
              </span>
            </button>

            {showBackendInput && (
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2">
                <label
                  htmlFor="backend-url-input"
                  className="block text-[11px] font-semibold text-slate-600"
                >
                  FastAPI Backend HTTPS URL (e.g., ngrok or Render)
                </label>
                <div className="flex gap-2">
                  <input
                    id="backend-url-input"
                    type="url"
                    value={backendUrlInput}
                    onChange={(e) => setBackendUrlInput(e.target.value)}
                    placeholder="https://xxxx.ngrok-free.dev"
                    className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      saveBackendUrl(backendUrlInput);
                      setError("");
                      setShowBackendInput(false);
                    }}
                    className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold px-3 py-1.5 rounded-lg cursor-pointer"
                  >
                    Save
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
