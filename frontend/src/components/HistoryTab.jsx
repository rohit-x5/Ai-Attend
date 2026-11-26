import { useEffect, useMemo, useState } from "react";
import {
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Copy,
  Loader2,
  RefreshCw,
  Share2,
} from "lucide-react";
import { fetchAttendanceLogs } from "../api";
import {
  buildWhatsAppSummary,
  copyTextToClipboard,
  formatSessionTimestamp,
} from "../utils/whatsappSummary";

export default function HistoryTab({ students = [], refreshTrigger, onNotify }) {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState(null);
  const [copiedId, setCopiedId] = useState(null);

  const studentNameByRoll = useMemo(() => {
    const map = new Map();
    students.forEach((s) => map.set(s.roll_no, s.name));
    return map;
  }, [students]);

  async function loadLogs() {
    setLoading(true);
    try {
      const data = await fetchAttendanceLogs();
      setLogs(data.logs || []);
    } catch (err) {
      onNotify(err.message || "Failed to load attendance history.", "error");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadLogs();
  }, [refreshTrigger]);

  function getLogSummaryText(log) {
    const toItem = (roll) => ({
      roll_no: roll,
      name: studentNameByRoll.get(roll) || "",
    });
    return buildWhatsAppSummary({
      subject: log.subject,
      facultyEmail: log.faculty_email,
      createdAt: log.created_at,
      present: (log.present_roll_nos || []).map(toItem),
      absent: (log.absent_roll_nos || []).map(toItem),
    });
  }

  async function handleCopyLog(log) {
    const text = getLogSummaryText(log);
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedId(log.id);
      onNotify("Attendance summary copied for WhatsApp!", "success");
      setTimeout(() => setCopiedId(null), 2500);
    } else {
      onNotify("Could not copy automatically.", "error");
    }
  }

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center justify-between shadow-xs">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600">
            <ClipboardList className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Attendance History
            </h2>
            <p className="text-xs text-slate-500">
              {logs.length} saved session{logs.length === 1 ? "" : "s"}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={loadLogs}
          disabled={loading}
          aria-label="Refresh history"
          className="p-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>

      {loading && logs.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 flex items-center justify-center gap-2 text-sm text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
          <span>Loading attendance logs...</span>
        </div>
      ) : logs.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-1">
          <p className="text-sm font-medium text-slate-700">
            No attendance sessions recorded yet
          </p>
          <p className="text-xs text-slate-500">
            Analyze and save a session from the Attendance tab to see it here.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {logs.map((log) => {
            const isExpanded = expandedId === log.id;
            const summaryText = isExpanded ? getLogSummaryText(log) : "";
            return (
              <div
                key={log.id}
                className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs"
              >
                <button
                  type="button"
                  onClick={() =>
                    setExpandedId(isExpanded ? null : log.id)
                  }
                  className="w-full text-left p-4 flex items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors cursor-pointer"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="text-sm font-bold text-slate-900 truncate">
                      {log.subject}
                    </p>
                    <div className="flex items-center gap-1.5 text-xs text-slate-500">
                      <Calendar className="w-3.5 h-3.5 shrink-0" />
                      <span>{formatSessionTimestamp(log.created_at)}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div className="text-right space-y-1">
                      <div className="flex items-center gap-1.5 justify-end">
                        <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                          {log.present_count} P
                        </span>
                        <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                          {log.absent_count} A
                        </span>
                      </div>
                    </div>
                    {isExpanded ? (
                      <ChevronUp className="w-4 h-4 text-slate-400" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-400" />
                    )}
                  </div>
                </button>

                {isExpanded && (
                  <div className="border-t border-slate-100 bg-slate-50/70 px-4 py-3 space-y-3 text-xs">
                    <div>
                      <p className="font-semibold text-emerald-700 mb-1.5">
                        Present Roll Nos ({log.present_roll_nos.length})
                      </p>
                      {log.present_roll_nos.length === 0 ? (
                        <p className="text-slate-400 italic">None</p>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {log.present_roll_nos.map((roll) => (
                            <span
                              key={roll}
                              className="px-2 py-0.5 rounded-md bg-emerald-100/80 text-emerald-800 font-medium"
                            >
                              {roll}
                              {studentNameByRoll.get(roll)
                                ? ` - ${studentNameByRoll.get(roll)}`
                                : ""}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div>
                      <p className="font-semibold text-slate-600 mb-1.5">
                        Absent Roll Nos ({log.absent_roll_nos.length})
                      </p>
                      {log.absent_roll_nos.length === 0 ? (
                        <p className="text-slate-400 italic">None</p>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {log.absent_roll_nos.map((roll) => (
                            <span
                              key={roll}
                              className="px-2 py-0.5 rounded-md bg-slate-200/80 text-slate-700 font-medium"
                            >
                              {roll}
                              {studentNameByRoll.get(roll)
                                ? ` - ${studentNameByRoll.get(roll)}`
                                : ""}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => handleCopyLog(log)}
                        className="flex items-center justify-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold py-2 px-3 rounded-xl transition-colors cursor-pointer"
                      >
                        {copiedId === log.id ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>Copied!</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copy Summary</span>
                          </>
                        )}
                      </button>
                      <a
                        href={`https://wa.me/?text=${encodeURIComponent(
                          summaryText
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold py-2 px-3 rounded-xl transition-colors"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        <span>WhatsApp</span>
                      </a>
                    </div>

                    <p className="text-[11px] text-slate-400">
                      Recorded by {log.faculty_email}
                    </p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
