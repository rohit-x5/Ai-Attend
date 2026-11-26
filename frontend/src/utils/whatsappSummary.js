export function formatSessionTimestamp(isoString) {
  const date = isoString ? new Date(isoString) : new Date();
  if (Number.isNaN(date.getTime())) return isoString || "";
  return date.toLocaleString(undefined, {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * Build a WhatsApp-friendly attendance summary message.
 * Accepts items as either `{ roll_no, name }` objects or roll number strings.
 */
export function buildWhatsAppSummary({
  subject,
  facultyEmail,
  createdAt,
  present,
  absent,
}) {
  const total = present.length + absent.length;
  const dateText = formatSessionTimestamp(createdAt);

  const formatEntry = (item) => {
    if (typeof item === "string") return `• ${item}`;
    return item.name ? `• ${item.roll_no} - ${item.name}` : `• ${item.roll_no}`;
  };

  const presentLines =
    present.length > 0 ? present.map(formatEntry).join("\n") : "• None";
  const absentLines =
    absent.length > 0 ? absent.map(formatEntry).join("\n") : "• None";

  return [
    `*Attendance Summary*`,
    `Subject: ${subject}`,
    `Date: ${dateText}`,
    facultyEmail ? `Faculty: ${facultyEmail}` : null,
    ``,
    `*Present (${present.length}/${total}):*`,
    presentLines,
    ``,
    `*Absent (${absent.length}/${total}):*`,
    absentLines,
  ]
    .filter((line) => line !== null)
    .join("\n");
}

export async function copyTextToClipboard(text) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall back to textarea copy (common on iOS Safari after async calls)
    }
  }

  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  textarea.setSelectionRange(0, text.length);

  let copied = false;
  try {
    copied = document.execCommand("copy");
  } finally {
    document.body.removeChild(textarea);
  }
  return copied;
}
