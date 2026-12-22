// Detect *unedited template* placeholders like [Your Name] left in text
// before generation, without false-alarming on real documents that happen
// to contain lots of brackets (prompt toolkits, legal/academic PDFs,
// reference lists). Brackets alone are not placeholders: what matters is
// whether the text looks like a short template starter (high placeholder
// density, known starter wording) or a long real document (brackets are
// content and must be kept as written).
//
// Citations ([1], [2020]), markdown links ([text](url)), checkboxes
// ([ ], [x]) and acronyms ([AASM]) are always real content.

const PLACEHOLDER_RE = /\[([^\]\n]{1,80})\]/g;
const CITATION_RE = /^(\d{1,4}([,\s\-–]+\d{1,4})*|sic|n\.d\.)$/i;
const ACRONYM_RE = /^[A-Z][A-Z0-9&.\-]{1,7}$/;

// Wording that appears in RogbaDox's own template starters. A cluster of
// these in a short document is the signature of an unedited template.
const KNOWN_TEMPLATE_INNERS = new Set([
  "your name", "full name", "name", "your address", "city, postal code",
  "email", "phone", "recipient name", "recipient address", "opening paragraph",
  "body paragraph", "closing paragraph", "professional summary", "job title",
  "company", "achievement", "degree", "school", "year", "skill 1", "skill 2",
  "skill 3", "title", "client", "objective 1", "objective 2", "deliverable 1",
  "phase 1 - dates", "item", "amount", "150-word summary", "background",
  "review", "methods", "summary", "thesis title", "department, university",
  "250-word summary", "001", "business", "service 1", "10000", "venue",
  "names", "task", "owner", "date", "body", "company name", "tagline",
  "who you are", "address", "presentation title", "main point 1",
  "main point 2", "supporting point", "example or evidence", "key takeaway",
]);

function normalize(inner) {
  return inner.trim().toLowerCase().replace(/\s+/g, " ");
}

export function findTemplatePlaceholders(text, options = {}) {
  const found = [];
  const source = text || "";
  for (const match of source.matchAll(PLACEHOLDER_RE)) {
    const inner = match[1].trim();
    if (!inner || inner === "x" || inner === "X") continue; // checkbox
    if (CITATION_RE.test(inner)) continue; // [1], [2020], [3-5], [sic]
    if (ACRONYM_RE.test(inner)) continue; // [AASM], [WHO] - real content
    const after = source[match.index + match[0].length];
    if (after === "(") continue; // markdown link [text](url)
    found.push(match[0]);
  }

  const unique = [...new Set(found)];
  const words = source.split(/\s+/).filter(Boolean).length;
  const chars = source.length;
  // Placeholders per 100 words. Template starters run 5-45; real documents
  // with bracketed content (even a 323-bracket prompt toolkit) run far lower
  // because they are long.
  const density = words ? (found.length / words) * 100 : 0;
  const knownMatches = unique.filter((p) =>
    KNOWN_TEMPLATE_INNERS.has(normalize(p.slice(1, -1))),
  ).length;
  const isLongDocument = words >= 2500 || chars >= 15000;

  // Confirmation is only for likely unedited templates: short, dense with
  // placeholders, or clustered known starter wording. A long uploaded
  // document never blocks, however many brackets it contains.
  const likelyTemplate =
    found.length >= 3 &&
    !isLongDocument &&
    ((chars <= 4000 && density >= 2) || (knownMatches >= 3 && density >= 1));

  let severity = "none";
  if (found.length > 0) {
    if (likelyTemplate) severity = "confirm";
    else if (isLongDocument) severity = "subtle";
    else severity = "warn";
  }

  return {
    count: found.length,
    uniqueCount: unique.length,
    placeholders: found,
    // Cap examples: never dump hundreds of brackets into the UI.
    examples: unique.slice(0, 5),
    hasPlaceholders: found.length > 0,
    needsConfirmation: likelyTemplate,
    severity,
    // Amber warning banner only for warn/confirm; long documents get at
    // most a quiet note that bracketed text will be kept as written.
    showBanner: severity === "warn" || severity === "confirm",
    showNote: severity === "subtle",
    wordCount: words,
    density,
    knownTemplateMatches: knownMatches,
    isLongDocument,
    uploaded: Boolean(options.uploaded),
  };
}
