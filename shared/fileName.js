// Clean, human download filenames that correlate with the document.
// Never expose UUID/hash prefixes to the user: storage keys keep a unique
// id in a folder segment, but the file basename and download name are clean,
// e.g. Behavioral_Effects_of_Sleep_Disorders.pptx

const UUID_PREFIX_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[_\-\s]*/i;
const GENERIC_TITLE_RE = /^(chapter\s+(\w+|one|two|three|four|five|six|seven|eight|nine|ten)|introduction|untitled|document|presentation|abstract|conclusion|copyright(\s*&\s*use)?|contents|table of contents|dedication|acknowledgements?|all rights reserved)$/i;
// Template placeholder titles must never become a download filename
// (the presentation_Title.pptx trap).
const PLACEHOLDER_TITLE_RE = /^(your\s+|full\s+|company\s+|recipient\s+|client\s+|presentation\s+|thesis\s+|document\s+|report\s+)?(title|name)(\s+here)?$|^main\s+point\s*\d*$|^business\s+proposal\s*:\s*title$|^report\s*:\s*title$/i;

export function isPlaceholderTitle(raw) {
  const t = (raw || "").trim().replace(/^#+\s*/, "");
  if (!t) return true;
  if (/\[[^\]]+\]/.test(t)) return true; // any bracketed prompt in the title
  const plain = t.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  return PLACEHOLDER_TITLE_RE.test(plain) || GENERIC_TITLE_RE.test(plain);
}

export function fallbackTitleForFormat(format) {
  return {
    pptx: "RogbaDox Presentation",
    xlsx: "RogbaDox Spreadsheet",
    docx: "RogbaDox Document",
    pdf: "RogbaDox Document",
    html: "RogbaDox Document",
    md: "RogbaDox Document",
  }[format] || "Document";
}
const NOISE_SUFFIX_RE = /[\s_\-]*\(?(corrected|final|copy|edited|revised|updated|new|reviewed|manuscript|draft|\d+)\)?$/i;

export function stripUuidPrefix(name) {
  return (name || "").replace(UUID_PREFIX_RE, "");
}

function titleCaseWords(s) {
  const small = new Set(["of", "the", "and", "in", "on", "for", "to", "a", "an", "with"]);
  return s.split(/\s+/).filter(Boolean).map((w, i) => {
    if (/^(CBT|APA|MLA|AI|IT|UK|USA|PDF|CV|HR|ICT|STEM|TFA)$/.test(w)) return w; // keep known acronyms
    const lower = w.toLowerCase();
    if (i > 0 && small.has(lower)) return lower;
    return lower.charAt(0).toUpperCase() + lower.slice(1);
  }).join(" ");
}

export function cleanTitle(raw) {
  let t = stripUuidPrefix((raw || "").trim());
  t = t.replace(/\.[a-z0-9]{2,5}$/i, ""); // drop extension
  t = t.replace(/[\[\]]/g, " ").replace(/[_-]+/g, " ").replace(/\.{2,}/g, " ").replace(/\s+/g, " ").trim();
  t = t.replace(/^\d+[\s_\-]+/, "").trim(); // "2 Copyright Use" -> "Copyright Use"
  while (NOISE_SUFFIX_RE.test(t)) t = t.replace(NOISE_SUFFIX_RE, "").trim();
  if (t && (t === t.toUpperCase() || t === t.toLowerCase())) t = titleCaseWords(t);
  t = t.replace(/\bTfa\b/g, "TFA").replace(/\bBy TFA\b/g, "by TFA");
  return t;
}

export function deriveDocumentTitle(text, uploadedName = "", fallback = "Document") {
  const lines = (text || "").split("\n").map((l) => l.trim()).filter(Boolean);
  const first = (lines[0] || "").replace(/^#+\s*/, "").substring(0, 100);
  const fromFile = isPlaceholderTitle(uploadedName) ? "" : cleanTitle(uploadedName);
  // Front matter opener (Copyright & Use, Contents...) is never the title:
  // the uploaded file name usually carries the real book/document title.
  if (first && GENERIC_TITLE_RE.test(first.replace(/[_-]+/g, " ").trim()) && fromFile) return fromFile;
  const fallbackTitle = isPlaceholderTitle(fallback) ? "Document" : cleanTitle(fallback);
  if (first && !isPlaceholderTitle(first) && first.length > 3) {
    // A long first line is body text, not a title; prefer the file name then.
    if (first.split(/\s+/).length <= 14) return cleanTitle(first);
    if (fromFile) return fromFile;
    return cleanTitle(first.split(/\s+/).slice(0, 8).join(" "));
  }
  // Generic or placeholder opener like "CHAPTER ONE" / "[PRESENTATION TITLE]":
  // look for a real title in next lines, else the uploaded file name, else
  // the format fallback (never the placeholder itself).
  for (const line of lines.slice(1, 4)) {
    const cand = line.replace(/^#+\s*/, "");
    if (cand.length > 8 && cand.split(/\s+/).length <= 14 && !isPlaceholderTitle(cand)
        && !/^\d+(\.\d+)*\s/.test(cand) && !cand.includes("|")) {
      // Prefer file name when it looks like a fuller document title.
      if (fromFile && fromFile.split(/\s+/).length >= 3) return fromFile;
      return cleanTitle(cand);
    }
  }
  return fromFile || fallbackTitle;
}

export function safeFileName(title, ext) {
  const clean = isPlaceholderTitle(title)
    ? fallbackTitleForFormat(ext)
    : cleanTitle(title) || fallbackTitleForFormat(ext);
  const base = clean.replace(/[^a-zA-Z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 80).replace(/_+$/, "") || fallbackTitleForFormat(ext).replace(/\s+/g, "_");
  return `${base}.${ext}`;
}

export function cleanDownloadName(fileName) {
  const stripped = stripUuidPrefix(fileName || "");
  const dot = stripped.lastIndexOf(".");
  if (dot > 0) return safeFileName(stripped.slice(0, dot), stripped.slice(dot + 1).toLowerCase());
  return safeFileName(stripped, "bin");
}
