import { useCallback, useEffect, useState } from "react";
import {
  Loader2,
  MessageCircle,
  Plus,
  ShieldCheck,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import {
  createAdminUser,
  deleteAdminUser,
  fetchAdminUsers,
} from "../api";

export default function AdminUsersTab({ onNotify }) {
  const [users, setUsers] = useState([]);
  const [whatsappConfigured, setWhatsappConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(true);

  const [userId, setUserId] = useState("");
  const [name, setName] = useState("");
  const [whatsappNo, setWhatsappNo] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchAdminUsers();
      setUsers(data.users || []);
      setWhatsappConfigured(Boolean(data.whatsapp_configured));
    } catch (err) {
      onNotify(err.message || "Failed to load registered users.", "error");
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  async function handleCreateUser(event) {
    event.preventDefault();
    if (!userId.trim() || !whatsappNo.trim()) {
      onNotify("User ID and WhatsApp number are required.", "error");
      return;
    }

    setSubmitting(true);
    try {
      await createAdminUser({
        userId: userId.trim(),
        whatsappNo: whatsappNo.trim(),
        name: name.trim(),
      });
      onNotify(`Registered user '${userId.trim()}' successfully!`, "success");
      setUserId("");
      setName("");
      setWhatsappNo("");
      await loadUsers();
    } catch (err) {
      onNotify(err.message || "Failed to register user.", "error");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteUser(user) {
    setDeletingId(user.id);
    try {
      await deleteAdminUser(user.id);
      onNotify(`Removed user '${user.user_id}'.`, "success");
      await loadUsers();
    } catch (err) {
      onNotify(err.message || "Failed to remove user.", "error");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center justify-between shadow-xs">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Registered Users
            </h2>
            <p className="text-xs text-slate-500">
              {users.length} user{users.length === 1 ? "" : "s"} • Separate logins
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowForm((prev) => !prev)}
          className="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold px-3.5 py-2.5 rounded-xl transition-colors cursor-pointer"
        >
          {showForm ? (
            <>
              <X className="w-4 h-4" />
              <span>Close</span>
            </>
          ) : (
            <>
              <Plus className="w-4 h-4" />
              <span>Add User</span>
            </>
          )}
        </button>
      </div>

      <div
        className={`rounded-xl border px-3.5 py-2.5 text-xs ${
          whatsappConfigured
            ? "bg-emerald-50 border-emerald-200 text-emerald-800"
            : "bg-amber-50 border-amber-200 text-amber-800"
        }`}
      >
        {whatsappConfigured ? (
          <span>
            Automated WhatsApp OTP delivery is <strong>active</strong>.
          </span>
        ) : (
          <span>
            WhatsApp API keys are not set in{" "}
            <code className="font-mono">backend/.env</code> — OTPs run in{" "}
            <strong>Test Mode</strong> (shown on login screen &amp; server log,
            with a WhatsApp forward link).
          </span>
        )}
      </div>

      {showForm && (
        <form
          onSubmit={handleCreateUser}
          className="bg-white rounded-2xl border border-indigo-200 p-4 space-y-3.5 shadow-xs"
        >
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <UserPlus className="w-4 h-4 text-indigo-600" />
            <span>Add User for WhatsApp OTP Login</span>
          </div>

          <div>
            <label
              htmlFor="new-user-id"
              className="block text-xs font-semibold text-slate-600 mb-1"
            >
              User ID *
            </label>
            <input
              id="new-user-id"
              type="text"
              value={userId}
              onChange={(e) => setUserId(e.target.value)}
              placeholder="e.g., FAC01"
              className="w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white"
            />
          </div>

          <div>
            <label
              htmlFor="new-user-whatsapp"
              className="block text-xs font-semibold text-slate-600 mb-1"
            >
              WhatsApp Number (with country code) *
            </label>
            <input
              id="new-user-whatsapp"
              type="tel"
              value={whatsappNo}
              onChange={(e) => setWhatsappNo(e.target.value)}
              placeholder="e.g., +919876543210"
              className="w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white"
            />
          </div>

          <div>
            <label
              htmlFor="new-user-name"
              className="block text-xs font-semibold text-slate-600 mb-1"
            >
              Display Name (optional)
            </label>
            <input
              id="new-user-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Prof. Deshmukh"
              className="w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-semibold text-sm py-2.5 px-4 rounded-xl transition-colors cursor-pointer"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Registering User...</span>
              </>
            ) : (
              <span>Register User</span>
            )}
          </button>
        </form>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100 shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-8 flex items-center justify-center text-slate-500 gap-2 text-sm">
            <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
            <span>Loading registered users...</span>
          </div>
        ) : users.length === 0 ? (
          <div className="p-8 text-center space-y-1">
            <p className="text-sm font-medium text-slate-700">
              No users registered yet
            </p>
            <p className="text-xs text-slate-500">
              Add a User ID and WhatsApp number above so they can log in with
              their own separate students &amp; attendance records.
            </p>
          </div>
        ) : (
          users.map((u) => (
            <div
              key={u.id}
              className="flex items-center justify-between px-4 py-3 gap-3"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-slate-900 truncate">
                    {u.user_id}
                  </span>
                  {u.name && u.name !== u.user_id && (
                    <span className="text-xs text-slate-500 truncate">
                      ({u.name})
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5 text-xs text-emerald-700 mt-0.5">
                  <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                  <span className="font-mono">{u.whatsapp_no}</span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleDeleteUser(u)}
                disabled={deletingId === u.id}
                aria-label={`Delete user ${u.user_id}`}
                className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-50 transition-colors cursor-pointer"
              >
                {deletingId === u.id ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Trash2 className="w-4 h-4" />
                )}
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
