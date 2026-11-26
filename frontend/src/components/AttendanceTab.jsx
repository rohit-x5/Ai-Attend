import { useMemo, useState } from "react";
import {
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  MessageSquareText,
  RotateCcw,
  Save,
  Share2,
  Sparkles,
  Users,
  XCircle,
} from "lucide-react";
import { analyzeAttendance, saveAttendance } from "../api";
import {
  buildWhatsAppSummary,
  copyTextToClipboard,
} from "../utils/whatsappSummary";
import PhotoPicker from "./PhotoPicker";

export default function AttendanceTab({
  facultyEmail,
  students = [],
  enrolledCount,
  onNotify,
  onSaved,
}) {
  const [subject, setSubject] = useState("");
  const [divisionFilter, setDivisionFilter] = useState("");
  const [photos, setPhotos] = useState([]);
  const [analyzing, setAnalyzing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [analysis, setAnalysis] = useState(null);
  const [presentIds, setPresentIds] = useState(new Set());
  const [savedRecord, setSavedRecord] = useState(null);
  const [copied, setCopied] = useState(false);

  const divisions = useMemo(() => {
    const set = new Set();
    students.forEach((s) => {
      if (s.division) set.add(s.division);
    });
    return Array.from(set).sort();
  }, [students]);

  function handlePhotosChange(nextPhotos) {
    setPhotos(nextPhotos);
    setAnalysis(null);
    setSavedRecord(null);
  }

  async function handleAnalyze(event) {
    event.preventDefault();
    if (!subject.trim()) {
      onNotify("Please enter a subject name.", "error");
      return;
    }
    if (photos.length === 0) {
      onNotify("Please take or upload 1 to 5 classroom photos.", "error");
      return;
    }

    setAnalyzing(true);
    setSavedRecord(null);
    setCopied(false);
    try {
      const result = await analyzeAttendance({
        subject: subject.trim(),
        division: divisionFilter,
        facultyEmail,
        files: photos,
      });
      setAnalysis(result);
      setPresentIds(new Set(result.present.map((s) => s.id)));
      onNotify(
        `Detected ${result.total_faces_detected} face(s); matched ${result.present.length} student(s).`,
        "success"
      );
    } catch (err) {
      onNotify(err.message || "Failed to analyze photos.", "error");
    } finally {
      setAnalyzing(false);
    }
  }

  function toggleStudent(studentId) {
    setPresentIds((prev) => {
      const next = new Set(prev);
      if (next.has(studentId)) {
        next.delete(studentId);
      } else {
        next.add(studentId);
      }
      return next;
    });
    setSavedRecord(null);
  }

  const allStudents = useMemo(() => {
    if (!analysis) return [];
    const scoreMap = new Map(
      analysis.present.map((s) => [s.id, s.confidence])
    );
    return [...analysis.present, ...analysis.absent]
      .map((s) => ({
        ...s,
        confidence: scoreMap.get(s.id) ?? null,
      }))
      .sort((a, b) => a.roll_no.localeCompare(b.roll_no));
  }, [analysis]);

  const presentList = allStudents.filter((s) => presentIds.has(s.id));
  const absentList = allStudents.filter((s) => !presentIds.has(s.id));

  const subjectLabel = useMemo(() => {
    const base = analysis?.subject || subject.trim();
    const div = analysis?.division || divisionFilter;
    return div ? `${base} (Div ${div})` : base;
  }, [analysis, subject, divisionFilter]);

  const summaryText = useMemo(() => {
    if (savedRecord) return savedRecord.summaryText;
    if (!analysis) return "";
    return buildWhatsAppSummary({
      subject: subjectLabel,
      facultyEmail,
      present: presentList,
      absent: absentList,
    });
  }, [savedRecord, analysis, subjectLabel, facultyEmail, presentList, absentList]);

  async function handleCopySummary() {
    if (!summaryText) return;
    const ok = await copyTextToClipboard(summaryText);
    if (ok) {
      setCopied(true);
      onNotify("WhatsApp summary copied to clipboard!", "success");
      setTimeout(() => setCopied(false), 2500);
    } else {
      onNotify("Could not copy automatically. Select the text to copy.", "error");
    }
  }

  async function handleSave() {
    if (!analysis) return;
    setSaving(true);
    try {
      const response = await saveAttendance({
        subject: subjectLabel,
        facultyEmail,
        presentRollNos: presentList.map((s) => s.roll_no),
        absentRollNos: absentList.map((s) => s.roll_no),
      });

      const savedSummary = buildWhatsAppSummary({
        subject: response.log?.subject || subjectLabel,
        facultyEmail,
        createdAt: response.log?.created_at,
        present: presentList,
        absent: absentList,
      });

      setSavedRecord({
        log: response.log,
        summaryText: savedSummary,
      });
      onNotify("Attendance saved to History! Ready to copy for WhatsApp.", "success");
      onSaved?.();
    } catch (err) {
      onNotify(err.message || "Failed to save attendance.", "error");
    } finally {
      setSaving(false);
    }
  }

  function handleResetSession() {
    setAnalysis(null);
    setSavedRecord(null);
    setPhotos([]);
    setSubject("");
    setPresentIds(new Set());
    setCopied(false);
  }

  return (
    <div className="space-y-4">
      <form
        onSubmit={handleAnalyze}
        className="bg-white rounded-2xl border border-slate-200 p-4 space-y-4 shadow-xs"
      >
        <div className="grid grid-cols-1 gap-3">
          <div>
            <label
              htmlFor="subject-input"
              className="block text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1.5"
            >
              Subject Name
            </label>
            <input
              id="subject-input"
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="e.g., Embedded Systems"
              className="w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 focus:bg-white"
            />
          </div>

          {divisions.length > 0 && (
            <div>
              <label
                htmlFor="division-filter"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1.5"
              >
                Division (Optional)
              </label>
              <select
                id="division-filter"
                value={divisionFilter}
                onChange={(e) => {
                  setDivisionFilter(e.target.value);
                  setAnalysis(null);
                  setSavedRecord(null);
                }}
                className="w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white"
              >
                <option value="">All Divisions ({enrolledCount} students)</option>
                {divisions.map((div) => (
                  <option key={div} value={div}>
                    Div {div}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <PhotoPicker
          photos={photos}
          onChange={handlePhotosChange}
          maxPhotos={5}
          disabled={analyzing}
          label="Classroom Photos"
          hint="Take or upload 1 to 5 classroom angles."
          onNotify={onNotify}
        />

        <button
          type="submit"
          disabled={analyzing || enrolledCount === 0}
          className="w-full flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 disabled:opacity-50 text-white font-semibold text-sm py-3 px-4 rounded-xl transition-colors cursor-pointer"
        >
          {analyzing ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Analyzing Faces...</span>
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4" />
              <span>Analyze Attendance</span>
            </>
          )}
        </button>

        {enrolledCount === 0 && (
          <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
            Enroll at least 1 student in the <strong>Students</strong> tab
            before analyzing classroom photos.
          </p>
        )}
      </form>

      {analysis && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-4 shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Verification Checklist
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Tap switches to adjust before saving
              </p>
            </div>
            <div className="flex items-center gap-1.5 text-xs font-medium text-indigo-700 bg-indigo-50 border border-indigo-100 px-2.5 py-1 rounded-full">
              <Users className="w-3.5 h-3.5" />
              <span>{analysis.total_faces_detected} faces</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-xl bg-emerald-50 border border-emerald-200/80 px-3 py-2">
              <div className="text-[11px] font-semibold uppercase text-emerald-700">
                Present
              </div>
              <div className="text-lg font-bold text-emerald-900">
                {presentList.length}
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2">
              <div className="text-[11px] font-semibold uppercase text-slate-500">
                Absent
              </div>
              <div className="text-lg font-bold text-slate-800">
                {absentList.length}
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-emerald-700 mb-2 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Present ({presentList.length})
              </h3>
              {presentList.length === 0 ? (
                <p className="text-xs text-slate-400 italic px-1">
                  No students marked present.
                </p>
              ) : (
                <div className="space-y-2">
                  {presentList.map((student) => (
                    <StudentToggleRow
                      key={student.id}
                      student={student}
                      isPresent={true}
                      onToggle={() => toggleStudent(student.id)}
                    />
                  ))}
                </div>
              )}
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2 flex items-center gap-1.5">
                <XCircle className="w-3.5 h-3.5" />
                Absent ({absentList.length})
              </h3>
              {absentList.length === 0 ? (
                <p className="text-xs text-slate-400 italic px-1">
                  All enrolled students are marked present.
                </p>
              ) : (
                <div className="space-y-2">
                  {absentList.map((student) => (
                    <StudentToggleRow
                      key={student.id}
                      student={student}
                      isPresent={false}
                      onToggle={() => toggleStudent(student.id)}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>

          {!savedRecord ? (
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="w-full flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 disabled:opacity-60 text-white font-semibold text-sm py-3 px-4 rounded-xl transition-colors cursor-pointer"
            >
              {saving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Saving Record...</span>
                </>
              ) : (
                <>
                  <Save className="w-4 h-4" />
                  <span>Confirm &amp; Save Attendance</span>
                </>
              )}
            </button>
          ) : (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Saved to History!</span>
              </div>
              <button
                type="button"
                onClick={handleResetSession}
                className="inline-flex items-center gap-1 font-semibold text-indigo-700 hover:text-indigo-900 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>New Session</span>
              </button>
            </div>
          )}

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                <MessageSquareText className="w-4 h-4 text-indigo-600" />
                <span>WhatsApp Text Summary</span>
              </div>
              {savedRecord && (
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                  Saved
                </span>
              )}
            </div>

            <pre className="whitespace-pre-wrap break-words rounded-lg bg-white border border-slate-200 p-3 text-xs text-slate-700 font-sans leading-relaxed select-all">
              {summaryText}
            </pre>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleCopySummary}
                className="flex items-center justify-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold py-2.5 px-3 rounded-xl transition-colors cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="w-4 h-4" />
                    <span>Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    <span>Copy Message</span>
                  </>
                )}
              </button>

              <a
                href={`https://wa.me/?text=${encodeURIComponent(summaryText)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold py-2.5 px-3 rounded-xl transition-colors"
              >
                <Share2 className="w-4 h-4" />
                <span>WhatsApp</span>
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function StudentToggleRow({ student, isPresent, onToggle }) {
  return (
    <div
      className={`flex items-center justify-between rounded-xl border px-3 py-2.5 transition-colors ${
        isPresent
          ? "bg-emerald-50/50 border-emerald-200"
          : "bg-slate-50 border-slate-200"
      }`}
    >
      <div className="min-w-0 pr-3">
        <div className="flex items-center gap-1.5">
          <p className="text-sm font-semibold text-slate-900 truncate">
            {student.name}
          </p>
          {student.division && (
            <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-slate-200/70 text-slate-700 shrink-0">
              Div {student.division}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <span>Roll: {student.roll_no}</span>
          {student.confidence !== null && (
            <span className="text-[11px] font-medium text-indigo-600 bg-indigo-50 px-1.5 py-0.5 rounded">
              {Math.round(student.confidence * 100)}% match
            </span>
          )}
        </div>
      </div>

      <button
        type="button"
        role="switch"
        aria-checked={isPresent}
        onClick={onToggle}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
          isPresent ? "bg-emerald-600" : "bg-slate-300"
        }`}
      >
        <span
          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
            isPresent ? "translate-x-6" : "translate-x-1"
          }`}
        />
      </button>
    </div>
  );
}
