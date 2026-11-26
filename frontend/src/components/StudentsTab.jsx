import { useState } from "react";
import {
  Loader2,
  Phone,
  Plus,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { deleteStudentById, enrollStudent } from "../api";
import PhotoPicker from "./PhotoPicker";

const MAX_STUDENTS = 10;

export default function StudentsTab({
  students,
  loading,
  currentUser,
  facultyEmail,
  onRefresh,
  onNotify,
}) {
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [rollNo, setRollNo] = useState("");
  const [division, setDivision] = useState("A");
  const [mobileNo, setMobileNo] = useState("");
  const [photos, setPhotos] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState(null);

  const isLimitReached = students.length >= MAX_STUDENTS;
  const isAdmin = currentUser?.role === "admin";

  async function handleEnroll(event) {
    event.preventDefault();
    if (isLimitReached) {
      onNotify("Maximum limit of 10 students reached.", "error");
      return;
    }
    if (!name.trim() || !rollNo.trim() || !division.trim() || !mobileNo.trim()) {
      onNotify("Name, Roll No, Division, and Mobile Number are required.", "error");
      return;
    }

    const digits = mobileNo.replace(/\D/g, "");
    if (digits.length < 10 || digits.length > 15) {
      onNotify("Enter a valid 10–15 digit mobile number.", "error");
      return;
    }

    if (photos.length < 3 || photos.length > 5) {
      onNotify("Please add 3 to 5 photos (Front, Left, Right).", "error");
      return;
    }

    setSubmitting(true);
    try {
      await enrollStudent({
        name: name.trim(),
        rollNo: rollNo.trim(),
        division: division.trim().toUpperCase(),
        mobileNo: mobileNo.trim(),
        facultyEmail,
        files: photos,
      });
      onNotify(`${name.trim()} enrolled successfully!`, "success");
      setName("");
      setRollNo("");
      setDivision("A");
      setMobileNo("");
      setPhotos([]);
      setShowForm(false);
      await onRefresh();
    } catch (err) {
      onNotify(err.message || "Enrollment failed.", "error");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(student) {
    setDeletingId(student.id);
    try {
      await deleteStudentById(student.id);
      onNotify(`Removed ${student.name}.`, "success");
      await onRefresh();
    } catch (err) {
      onNotify(err.message || "Failed to delete student.", "error");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center justify-between shadow-xs">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Enrolled Students
            </h2>
            <span
              className={`inline-block mt-0.5 text-xs font-semibold px-2 py-0.5 rounded-full ${
                isLimitReached
                  ? "bg-amber-100 text-amber-800"
                  : "bg-indigo-50 text-indigo-700"
              }`}
            >
              {students.length} / {MAX_STUDENTS} Enrolled
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowForm((prev) => !prev)}
          disabled={isLimitReached && !showForm}
          className="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-45 text-white text-xs font-semibold px-3.5 py-2.5 rounded-xl transition-colors cursor-pointer"
        >
          {showForm ? (
            <>
              <X className="w-4 h-4" />
              <span>Close</span>
            </>
          ) : (
            <>
              <Plus className="w-4 h-4" />
              <span>Enroll New</span>
            </>
          )}
        </button>
      </div>

      {isLimitReached && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-800">
          Test limit reached (10/10 students). Delete a student to enroll someone
          new.
        </div>
      )}

      {showForm && !isLimitReached && (
        <form
          onSubmit={handleEnroll}
          className="bg-white rounded-2xl border border-indigo-200 p-4 space-y-3.5 shadow-xs"
        >
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <UserPlus className="w-4 h-4 text-indigo-600" />
            <span>+ Enroll New Student</span>
          </div>

          <div>
            <label
              htmlFor="student-name"
              className="block text-xs font-semibold text-slate-600 mb-1"
            >
              Full Name *
            </label>
            <input
              id="student-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Aarav Sharma"
              className="w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label
                htmlFor="student-roll"
                className="block text-xs font-semibold text-slate-600 mb-1"
              >
                Roll No *
              </label>
              <input
                id="student-roll"
                type="text"
                value={rollNo}
                onChange={(e) => setRollNo(e.target.value)}
                placeholder="e.g., 62"
                className="w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white"
              />
            </div>

            <div>
              <label
                htmlFor="student-div"
                className="block text-xs font-semibold text-slate-600 mb-1"
              >
                Division (Div) *
              </label>
              <input
                id="student-div"
                type="text"
                maxLength={10}
                value={division}
                onChange={(e) => setDivision(e.target.value)}
                placeholder="e.g., A"
                className="w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3 py-2 text-sm uppercase focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="student-mobile"
              className="block text-xs font-semibold text-slate-600 mb-1"
            >
              Mobile Number * (cross-verified for duplicates)
            </label>
            <input
              id="student-mobile"
              type="tel"
              value={mobileNo}
              onChange={(e) => setMobileNo(e.target.value)}
              placeholder="e.g., 9876543210"
              className="w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white"
            />
          </div>

          <PhotoPicker
            photos={photos}
            onChange={setPhotos}
            maxPhotos={5}
            disabled={submitting}
            label="Multi-Angle Photos"
            hint="Take or upload 3–5 clear photos (Front, Left, Right)."
            onNotify={onNotify}
          />

          <button
            type="submit"
            disabled={submitting}
            className="w-full flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-semibold text-sm py-2.5 px-4 rounded-xl transition-colors cursor-pointer"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Extracting 512-D Embedding...</span>
              </>
            ) : (
              <span>Save Student Enrollment</span>
            )}
          </button>
        </form>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100 shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-8 flex items-center justify-center text-slate-500 gap-2 text-sm">
            <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
            <span>Loading students...</span>
          </div>
        ) : students.length === 0 ? (
          <div className="p-8 text-center space-y-1">
            <p className="text-sm font-medium text-slate-700">
              No students enrolled yet
            </p>
            <p className="text-xs text-slate-500">
              Tap &ldquo;Enroll New&rdquo; above to add up to 10 students.
            </p>
          </div>
        ) : (
          students.map((student) => {
            const canDelete =
              isAdmin || student.owner_id === currentUser?.owner_id;
            return (
              <div
                key={student.id}
                className="flex items-center justify-between px-4 py-3 gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-semibold text-slate-900 truncate">
                      {student.name}
                    </p>
                    {student.division && (
                      <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-100 shrink-0">
                        Div {student.division}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-500 mt-0.5">
                    <span>
                      Roll: <span className="font-medium">{student.roll_no}</span>
                    </span>
                    {student.mobile_no && (
                      <span className="inline-flex items-center gap-1">
                        <Phone className="w-3 h-3" />
                        <span>{student.mobile_no}</span>
                      </span>
                    )}
                  </div>
                </div>

                {canDelete && (
                  <button
                    type="button"
                    onClick={() => handleDelete(student)}
                    disabled={deletingId === student.id}
                    aria-label={`Delete ${student.name}`}
                    className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-50 transition-colors cursor-pointer shrink-0"
                  >
                    {deletingId === student.id ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Trash2 className="w-4 h-4" />
                    )}
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
