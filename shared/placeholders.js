// Detect template placeholders like [Your Name] or [Main Point 1] left in
// text before generation, so users do not silently download a file full of
// bracketed prompts. Citations ([1], [2020]), markdown links ([text](url))
// and checkboxes ([ ], [x]) are real content, not placeholders.

const PLACEHOLDER_RE = /\[([^\]\n]{1,80})\]/g;
const CITATION_RE = /^(\d{1,4}([,\s\-–]+\d{1,4})*|sic)$/i;

export function findTemplatePlaceholders(text) {
  const found = [];
  const source = text || "";
  for (const match of source.matchAll(PLACEHOLDER_RE)) {
    const inner = match[1].trim();
    if (!inner || inner === "x" || inner === "X") continue; // checkbox
    if (CITATION_RE.test(inner)) continue; // [1], [2020], [3-5]
    const after = source[match.index + match[0].length];
    if (after === "(") continue; // markdown link [text](url)
    found.push(match[0]);
  }
  const unique = [...new Set(found)];
  return {
    count: found.length,
    uniqueCount: unique.length,
    placeholders: found,
    examples: unique.slice(0, 8),
    hasPlaceholders: found.length > 0,
    // A couple of stray brackets can be intentional; three or more is the
    // signature of an unedited template starter and needs confirmation.
    needsConfirmation: found.length >= 3,
  };
}
