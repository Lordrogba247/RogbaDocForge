// Clean, human download filenames that correlate with the document.
// Never expose UUID/hash prefixes to the user: storage keys keep a unique
// id in a folder segment, but the file basename and download name are clean,
// e.g. "Behavioral Effects of Sleep Disorders.pptx" (spaces, no underscores)

const UUID_PREFIX_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[_\-\s]*/i;
const GENERIC_TITLE_RE = /^(chapter\s+(\w+|one|two|three|four|five|six|seven|eight|nine|ten)|introduction|untitled|document|presentation|abstract|conclusion|copyright(\s*(&|and)?\s*use)?|contents|table of contents|dedication|acknowledgements?|all rights reserved)$/i;
// Template placeholder titles must never become a download filename
// (the presentation_Title.pptx trap).
const PLACEHOLDER_TITLE_RE = /^(your\s+|full\s+|company\s+|recipient\s+|client\s+|presentation\s+|thesis\s+|document\s+|report\s+)?(title|name)(\s+here)?$|^main\s+point\s*\d*$|^business\s+proposal\s*:\s*title$|^report\s*:\s*title$/i;

export function isPlaceholderTitle(raw) {
  const t = (raw || "").trim().replace(/^#+\s*/, "");
  if (!t) return true;
  if (/\[[^\]]+\]/.test(t)) return true; // any bracketed prompt in the title
  // Normalise away page/section numbering and file extensions so front
  // matter like "2_Copyright_Use.docx" or "2 Copyright & Use" is still
  // recognised as generic, not mistaken for a real document title.
  const plain = t.replace(/\.[a-z0-9]{2,5}$/i, "")
    .replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim()
    .replace(/^\d+[\s.]+/, "").trim();
  return PLACEHOLDER_TITLE_RE.test(plain) || GENERIC_TITLE_RE.test(plain)
    || /^copyright\s*(©|\(c\)|\d{4}\b)/i.test(plain);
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

// Real book titles are often quoted in front matter, e.g. the familiar
// question: “What do I say?” Mirror the deck builder so the download
// filename matches the title slide instead of falling back to generic.
function quotedTitleFromText(text) {
  const head = (text || "").slice(0, 8000);
  const m = head.match(/[“"]([A-Z][^”"]{3,60}\?)[”"]/);
  if (!m) return "";
  let title = cleanTitle(m[1].replace(/\?$/, ""));
  const author = head.match(/copyright\s*(?:©|\(c\))?\s*\d{4}\s+([A-Z][A-Za-z.'-]*(?:\s+[A-Z][A-Za-z.'-]*){0,2})\s*[.\n]/i);
  if (author && !/all rights/i.test(author[1])) {
    title = `${title} by ${cleanTitle(author[1])}`;
  }
  return title;
}

export function deriveDocumentTitle(text, uploadedName = "", fallback = "Document") {
  const lines = (text || "").split("\n").map((l) => l.trim()).filter(Boolean);
  const first = (lines[0] || "").replace(/^#+\s*/, "").substring(0, 100);
  const cleanedFile = isPlaceholderTitle(uploadedName) ? "" : cleanTitle(uploadedName);
  // A cleaned name can still be generic ("2_Copyright_Use" -> "Copyright
  // Use"); never let that win, it later collapses to the format fallback.
  const fromFile = cleanedFile && !isPlaceholderTitle(cleanedFile) ? cleanedFile : "";
  // Front matter opener (Copyright & Use, Contents...) is never the title:
  // the uploaded file name usually carries the real book/document title,
  // otherwise the quoted title in the front matter does.
  if (first && isPlaceholderTitle(first)) {
    const quoted = quotedTitleFromText(text);
    if (fromFile || quoted) return fromFile || quoted;
  }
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

function displayTitleCase(s) {
  const small = new Set(["of", "the", "and", "in", "on", "for", "to", "a", "an", "with", "by"]);
  return s.split(/\s+/).filter(Boolean).map((w, i) => {
    if (/^(CBT|APA|MLA|AI|IT|UK|USA|PDF|CV|HR|ICT|STEM|TFA)$/.test(w)) return w;
    const lower = w.toLowerCase();
    if (i > 0 && small.has(lower)) return lower;
    // Preserve intentional mixed case (RogbaDox, PhishStrike); title-case
    // plain lower/upper words so "What do I say" -> "What Do I Say".
    if (w !== lower && w !== w.toUpperCase()) return w;
    return lower.charAt(0).toUpperCase() + lower.slice(1);
  }).join(" ");
}

export function safeFileName(title, ext) {
  const clean = isPlaceholderTitle(title)
    ? fallbackTitleForFormat(ext)
    : cleanTitle(title) || fallbackTitleForFormat(ext);
  // Spaces, never underscores: strip filesystem-unsafe characters, keep
  // a readable spaced name. Storage URLs percent-encode the spaces.
  const base = displayTitleCase(clean.replace(/[^a-zA-Z0-9]+/g, " ").replace(/\s+/g, " ").trim())
    .slice(0, 80).trim() || fallbackTitleForFormat(ext);
  return `${base}.${ext}`;
}

export function cleanDownloadName(fileName) {
  const stripped = stripUuidPrefix(fileName || "");
  const dot = stripped.lastIndexOf(".");
  if (dot > 0) return safeFileName(stripped.slice(0, dot), stripped.slice(dot + 1).toLowerCase());
  return safeFileName(stripped, "bin");
}
