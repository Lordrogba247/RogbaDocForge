// Clean, human download filenames that correlate with the document.
// Never expose UUID/hash prefixes to the user: storage keys keep a unique
// id in a folder segment, but the file basename and download name are clean,
// e.g. Behavioral_Effects_of_Sleep_Disorders.pptx

const UUID_PREFIX_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[_\-\s]*/i;
const GENERIC_TITLE_RE = /^(chapter\s+(\w+|one|two|three|four|five|six|seven|eight|nine|ten)|introduction|untitled|document|presentation|abstract|conclusion)$/i;
const NOISE_SUFFIX_RE = /[\s_\-]*(corrected|final|copy|edited|revised|updated|new|\(\d+\))$/i;

export function stripUuidPrefix(name) {
  return (name || "").replace(UUID_PREFIX_RE, "");
}

function titleCaseWords(s) {
  const small = new Set(["of", "the", "and", "in", "on", "for", "to", "a", "an", "with"]);
  return s.split(/\s+/).filter(Boolean).map((w, i) => {
    if (/^(CBT|APA|MLA|AI|IT|UK|USA|PDF|CV|HR|ICT|STEM)$/.test(w)) return w; // keep known acronyms
    const lower = w.toLowerCase();
    if (i > 0 && small.has(lower)) return lower;
    return lower.charAt(0).toUpperCase() + lower.slice(1);
  }).join(" ");
}

export function cleanTitle(raw) {
  let t = stripUuidPrefix((raw || "").trim());
  t = t.replace(/\.[a-z0-9]{2,5}$/i, ""); // drop extension
  t = t.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  t = t.replace(NOISE_SUFFIX_RE, "").trim();
  if (t && (t === t.toUpperCase() || t === t.toLowerCase())) t = titleCaseWords(t);
  return t;
}

export function deriveDocumentTitle(text, uploadedName = "") {
  const lines = (text || "").split("\n").map((l) => l.trim()).filter(Boolean);
  const first = (lines[0] || "").replace(/^#+\s*/, "").substring(0, 100);
  const fromFile = cleanTitle(uploadedName);
  if (first && !GENERIC_TITLE_RE.test(first) && first.length > 3) {
    // A long first line is body text, not a title; prefer the file name then.
    if (first.split(/\s+/).length <= 14) return cleanTitle(first);
    if (fromFile) return fromFile;
    return cleanTitle(first.split(/\s+/).slice(0, 8).join(" "));
  }
  // Generic opener like "CHAPTER ONE": look for a real title in next lines,
  // else use the uploaded file name.
  for (const line of lines.slice(1, 4)) {
    const cand = line.replace(/^#+\s*/, "");
    if (cand.length > 8 && cand.split(/\s+/).length <= 14 && !GENERIC_TITLE_RE.test(cand)
        && !/^\d+(\.\d+)*\s/.test(cand)) {
      // Prefer file name when it looks like a fuller document title.
      if (fromFile && fromFile.split(/\s+/).length >= 3) return fromFile;
      return cleanTitle(cand);
    }
  }
  return fromFile || cleanTitle(first) || "Document";
}

export function safeFileName(title, ext) {
  const clean = cleanTitle(title) || "Document";
  const base = clean.replace(/[^a-zA-Z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 80).replace(/_+$/, "") || "Document";
  return `${base}.${ext}`;
}

export function cleanDownloadName(fileName) {
  const stripped = stripUuidPrefix(fileName || "");
  const dot = stripped.lastIndexOf(".");
  if (dot > 0) return safeFileName(stripped.slice(0, dot), stripped.slice(dot + 1).toLowerCase());
  return safeFileName(stripped, "bin");
}
