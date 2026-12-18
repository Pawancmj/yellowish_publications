import DOMPurify from "dompurify";

// Sanitize admin-authored rich text before rendering on public pages.
// Keeps normal formatting and safe links; strips scripts/event handlers/unsafe URLs.
const ALLOWED_TAGS = [
  "p", "br", "strong", "b", "em", "i", "u", "s", "strike",
  "h1", "h2", "h3", "h4", "h5", "h6",
  "ul", "ol", "li",
  "a", "span", "div",
  "blockquote", "pre", "code",
  "table", "thead", "tbody", "tr", "th", "td",
  "hr", "sub", "sup",
];

const ALLOWED_ATTR = [
  "href", "target", "rel", "class", "style",
  "align", "dir",
  "title", "colspan", "rowspan",
];

const ALLOWED_URI_REGEXP =
  /^(?:(?:https?|mailto|tel):|[^a-z]|[a-z+.-]+(?:[^a-z+.\-:]|$))/i;

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Backward compatibility: existing plain-text fields have no HTML tags.
// Preserve their line breaks when rendered as rich text.
export function plainTextToHtml(value) {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) return "";
  return `<p>${escapeHtml(text).replace(/\r\n|\r|\n/g, "<br />")}</p>`;
}

export function hasHtmlTags(value) {
  return /<\/?[a-z][\s\S]*>/i.test(String(value || ""));
}

// For editor initial value: keep existing HTML, convert legacy plain text to HTML.
export function toEditorHtml(value) {
  const raw = typeof value === "string" ? value : "";
  if (!raw.trim()) return "";
  return hasHtmlTags(raw) ? raw : plainTextToHtml(raw);
}

export function sanitizeHtml(value) {
  const raw = typeof value === "string" ? value : "";
  if (!raw.trim()) return "";

  return DOMPurify.sanitize(raw, {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    ALLOWED_URI_REGEXP,
    KEEP_CONTENT: true,
  });
}

// Normalize for frontend rendering (supports legacy plain text).
export function normalizeRichTextHtml(value) {
  const raw = typeof value === "string" ? value : "";
  if (!raw.trim()) return "";
  const html = hasHtmlTags(raw) ? raw : plainTextToHtml(raw);
  return sanitizeHtml(html);
}

export function stripHtml(value) {
  const html = sanitizeHtml(typeof value === "string" ? value : toEditorHtml(value));
  if (!html) return "";
  const doc = new DOMParser().parseFromString(html, "text/html");
  return (doc.body.textContent || "").replace(/\s+/g, " ").trim();
}

export function richTextPreview(value, maxLength = 160) {
  const text = stripHtml(value);
  if (!text) return "";
  if (text.length <= maxLength) return text;
  return `${text.slice(0, maxLength).trimEnd()}...`;
}
