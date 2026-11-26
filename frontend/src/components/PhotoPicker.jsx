import { useEffect, useMemo, useRef } from "react";
import { Camera, ImagePlus, X } from "lucide-react";

/**
 * Reusable photo selector with separate native Camera (single-shot without `multiple`
 * so mobile browsers reliably open the camera) and Gallery (multi-select) inputs.
 */
export default function PhotoPicker({
  photos,
  onChange,
  maxPhotos = 5,
  disabled = false,
  label = "Photos",
  hint = "",
  onNotify,
}) {
  const cameraInputRef = useRef(null);
  const galleryInputRef = useRef(null);

  const previews = useMemo(
    () =>
      photos.map((file) => ({
        name: file.name,
        url: URL.createObjectURL(file),
      })),
    [photos]
  );

  useEffect(() => {
    return () => {
      previews.forEach((p) => URL.revokeObjectURL(p.url));
    };
  }, [previews]);

  function handleFilesAdded(event) {
    const selected = Array.from(event.target.files || []);
    if (!selected.length) return;

    const remaining = maxPhotos - photos.length;
    if (selected.length > remaining) {
      onNotify?.(`Maximum ${maxPhotos} photos allowed.`, "error");
    }
    const next = [...photos, ...selected].slice(0, maxPhotos);
    onChange(next);
    event.target.value = "";
  }

  function removePhoto(index) {
    onChange(photos.filter((_, idx) => idx !== index));
  }

  const limitReached = photos.length >= maxPhotos;

  return (
    <div>
      <div className="flex items-center justify-between mb-1.5">
        <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          {label} ({photos.length}/{maxPhotos})
        </span>
        {photos.length > 0 && (
          <button
            type="button"
            onClick={() => onChange([])}
            className="text-xs text-slate-500 hover:text-slate-700 cursor-pointer"
          >
            Clear all
          </button>
        )}
      </div>

      {/* Dedicated single-shot camera input (no `multiple` attribute for mobile compatibility) */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleFilesAdded}
        className="hidden"
      />

      {/* Dedicated multi-select gallery/file input */}
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handleFilesAdded}
        className="hidden"
      />

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => cameraInputRef.current?.click()}
          disabled={limitReached || disabled}
          className="rounded-xl border-2 border-dashed border-indigo-300 hover:border-indigo-500 bg-indigo-50/40 hover:bg-indigo-50 disabled:opacity-45 py-3.5 px-3 flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer"
        >
          <Camera className="w-5 h-5 text-indigo-600" />
          <span className="text-xs font-semibold text-indigo-900">
            Take Photo
          </span>
        </button>

        <button
          type="button"
          onClick={() => galleryInputRef.current?.click()}
          disabled={limitReached || disabled}
          className="rounded-xl border-2 border-dashed border-slate-300 hover:border-indigo-400 bg-slate-50 hover:bg-slate-100/70 disabled:opacity-45 py-3.5 px-3 flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer"
        >
          <ImagePlus className="w-5 h-5 text-slate-600" />
          <span className="text-xs font-semibold text-slate-700">
            Upload Gallery
          </span>
        </button>
      </div>

      {hint && <p className="text-[11px] text-slate-500 mt-1.5">{hint}</p>}

      {previews.length > 0 && (
        <div className="grid grid-cols-5 gap-2 mt-3">
          {previews.map((preview, idx) => (
            <div
              key={`${preview.name}-${idx}`}
              className="relative aspect-square rounded-lg overflow-hidden border border-slate-200 bg-slate-100"
            >
              <img
                src={preview.url}
                alt={`Preview ${idx + 1}`}
                className="w-full h-full object-cover"
              />
              <button
                type="button"
                onClick={() => removePhoto(idx)}
                aria-label="Remove photo"
                className="absolute top-1 right-1 w-5 h-5 rounded-full bg-slate-900/75 text-white flex items-center justify-center hover:bg-slate-900 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
