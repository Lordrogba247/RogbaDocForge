export function splitSentences(text) {
  return (text || "").replace(/\s+/g, " ")
    .match(/[^.!?]+[.!?]+["']?|\S[^.!?]*$/g)
    ?.map((s) => s.trim()).filter(Boolean) || [];
}
export function grammarCheck(text, opts = {}) {
  const issues = [];
  let fixed = text || "";
  const fixes = [
    [/\bteh\b/gi, "the"], [/\brecieve\b/gi, "receive"],
    [/\bseperate\b/gi, "separate"], [/\boccured\b/gi, "occurred"],
    [/\bdefinately\b/gi, "definitely"], [/\bgoverment\b/gi, "government"],
    [/\bbusines\b/gi, "business"], [/\bwich\b/gi, "which"],
    [/\balot\b/gi, "a lot"], [/\bcant\b/gi, "can't"],
    [/\bdont\b/gi, "don't"], [/\bwont\b/gi, "won't"],
  ];
  fixes.forEach(([re, rep]) => {
    // NOTE: no global-flag .test() here (lastIndex trap) — replace() scans fully.
    fixed = fixed.replace(re, (m) => {
      issues.push({ type: "spelling", original: m, suggestion: rep });
      return /^[A-Z]/.test(m) ? rep.charAt(0).toUpperCase() + rep.slice(1) : rep;
    });
  });
  const tone = opts.tone || "formal";
  const swaps = tone === "formal"
    ? [["get", "obtain"], ["a lot of", "numerous"], ["really", "highly"], ["show", "demonstrate"], ["help", "assist"], ["use", "utilize"]]
    : [["utilize", "use"], ["obtain", "get"], ["commence", "start"]];
  swaps.forEach(([from, to]) => {
    // Safari-safe word boundary (no lookbehind): match with separators, keep them.
    const escFrom = from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp("(^|[^A-Za-z])(" + escFrom + ")(?![A-Za-z])", "gi");
    if (re.test(fixed)) {
      fixed = fixed.replace(new RegExp("(^|[^A-Za-z])(" + escFrom + ")(?![A-Za-z])", "gi"), "$1" + to);
      issues.push({ type: "tone", original: from, suggestion: to });
    }
  });
  if (/  +/.test(fixed)) {
    fixed = fixed.replace(/  +/g, " ");
    issues.push({ type: "spacing", original: "double", suggestion: "single" });
  }
  fixed = fixed.replace(/\b(\w+)\s+\1\b/gi, (m, w) => {
    issues.push({ type: "repeat", original: m, suggestion: w });
    return w;
  });
  return { fixed, issues: issues.slice(0, 50), issueCount: issues.length };
}
export function rewriteText(text, mode = "professional") {
  if (!text) return "";
  let t = (text || "").trim();
  if (mode === "shorter") {
    const s = splitSentences(t);
    t = s.map((x) => x.replace(/\b(very|really|quite|just)\b/gi, "").replace(/\s{2,}/g, " ").trim())
      .filter(Boolean).slice(0, Math.max(1, Math.ceil(s.length * 0.7))).join(" ");
  } else if (mode === "clearer") {
    t = t.replace(/\butilize\b/gi, "use").replace(/\bcommence\b/gi, "start")
      .replace(/\bterminate\b/gi, "end").replace(/\bapproximately\b/gi, "about");
  } else {
    t = grammarCheck(t, { tone: "formal" }).fixed;
  }
  return t.replace(/\s{2,}/g, " ").trim();
}
export function autoSummary(text, maxS = 4) {
  const sents = splitSentences(text);
  if (sents.length <= maxS) return sents.join(" ");
  const words = text.toLowerCase().match(/[a-z]{3,}/g) || [];
  const freq = {};
  words.forEach((w) => { freq[w] = (freq[w] || 0) + 1; });
  const scored = sents.map((s, i) => {
    const ws = s.toLowerCase().match(/[a-z]{3,}/g) || [];
    const score = ws.reduce((a, w) => a + (freq[w] || 0), 0) / Math.max(1, ws.length) + (i === 0 ? 2 : 0);
    return { s, i, score };
  });
  return scored.sort((a, b) => b.score - a.score).slice(0, maxS)
    .sort((a, b) => a.i - b.i).map((x) => x.s).join(" ");
}
export function generateOutline(topic, docType = "proposal") {
  const t = (topic || "Your Topic").trim() || "Your Topic";
  const map = {
    proposal: ["EXECUTIVE SUMMARY", "OBJECTIVES", "SCOPE", "TIMELINE", "BUDGET", "CONCLUSION"],
    report: ["ABSTRACT", "1. INTRODUCTION", "2. METHODOLOGY", "3. FINDINGS", "4. CONCLUSION", "REFERENCES"],
    thesis: ["ABSTRACT", "CHAPTER 1: INTRODUCTION", "CHAPTER 2: LITERATURE REVIEW", "CHAPTER 3: METHODOLOGY", "CHAPTER 4: RESULTS", "CHAPTER 5: CONCLUSION", "REFERENCES"],
  };
  const secs = map[docType] || ["INTRODUCTION", "MAIN POINTS", "DETAILS", "CONCLUSION"];
  let out = t.toUpperCase() + "\n\n";
  secs.forEach((s) => { out += s + "\n[Write 2-3 sentences on " + s.toLowerCase() + ' for "' + t + '"]\n\n'; });
  return out.trim();
}
export function formatCitation(raw, style = "apa") {
  const parts = (raw || "").split(/[,;|]/).map((s) => s.trim()).filter(Boolean);
  const author = parts[0] || "Author";
  const year = (raw.match(/\b(19|20)\d{2}\b/) || ["n.d."])[0];
  const title = parts[1] || "Title of work";
  const source = parts[2] || "Publisher";
  if (style === "mla") return author + '. "' + title + '." ' + source + ", " + year + ".";
  if (style === "harvard") return author + " (" + year + ") '" + title + "', " + source + ".";
  return author + " (" + year + "). " + title + ". " + source + ".";
}
export function similarityHint(text) {
  const sents = splitSentences(text);
  const seen = new Map();
  let dupes = 0;
  sents.forEach((s) => {
    const k = s.toLowerCase().replace(/[^a-z ]/g, "").trim();
    if (k.length < 20) return;
    if (seen.has(k)) dupes++;
    else seen.set(k, 1);
  });
  // long copied-looking sentences
  const longCount = sents.filter((s) => s.split(/\s+/).length > 45).length;
  const score = sents.length ? Math.min(100, Math.round(((dupes * 2 + longCount) / sents.length) * 100)) : 0;
  const level = score < 10 ? "low" : score < 30 ? "medium" : "high";
  return {
    score, level, duplicateSentences: dupes, longSentences: longCount,
    message: level === "low" ? "Looks original. No major repetition." : level === "medium"
      ? "Some repeated/long sentences — consider paraphrasing." : "High repetition — rewrite flagged sentences.",
  };
}


// ---- Professional document structure (offline engine) ----
// Turns rough notes into a clean, publishable structure: title case
// headings, tidy paragraphs, consistent lists, no double spaces, and
// sentences that start capitalised and end with punctuation.
export function polishDocumentStructure(text) {
  const lines = (text || "").replace(/\r\n/g, "\n").split("\n");
  const out = [];
  let blankRun = 0;
  for (const raw of lines) {
    let line = raw.replace(/\t/g, "  ").replace(/ {3,}/g, "  ").trimEnd();
    const trimmed = line.trim();
    if (!trimmed) {
      blankRun++;
      if (blankRun === 1 && out.length) out.push("");
      continue;
    }
    blankRun = 0;
    const heading = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (heading) {
      out.push(heading[1] + " " + titleCase(heading[2].replace(/:$/, "")));
      continue;
    }
    if (/^[A-Z][A-Z0-9 ,&'/-]{3,60}$/.test(trimmed) && trimmed.split(" ").length <= 8) {
      out.push("## " + titleCase(trimmed.toLowerCase()));
      continue;
    }
    if (/^[-*\u2022]\s+/.test(trimmed)) {
      out.push("- " + capitalise(trimmed.replace(/^[-*\u2022]\s+/, "")));
      continue;
    }
    if (/^\d+[.)]\s+/.test(trimmed)) {
      out.push(trimmed.replace(/^(\d+)[.)]\s+/, "$1. "));
      continue;
    }
    out.push(capitalise(trimmed.replace(/\s+([,.!?;:])/g, "$1").replace(/([,.!?;:])([A-Za-z])/g, "$1 $2")));
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
function titleCase(s) {
  const small = new Set(["a", "an", "the", "and", "or", "of", "to", "in", "for", "on", "with"]);
  return s.split(/\s+/).map((w, i) => {
    const lower = w.toLowerCase();
    if (i > 0 && small.has(lower)) return lower;
    return lower.charAt(0).toUpperCase() + lower.slice(1);
  }).join(" ");
}
function capitalise(s) {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

const DOC_BLUEPRINTS = {
  proposal: [
    ["Executive Summary", "State the problem, your proposed solution, and the main benefit in a few clear sentences."],
    ["Background", "Explain the context, who is affected, and why this matters now."],
    ["Objectives", "List the specific, measurable goals this proposal will achieve."],
    ["Proposed Solution", "Describe what you will deliver, how it works, and why it is the right approach."],
    ["Scope of Work", "List what is included, and note anything that is out of scope."],
    ["Timeline", "Give the key phases with realistic dates or durations."],
    ["Budget", "Break down the costs clearly, item by item, with a total."],
    ["Expected Outcomes", "Describe the results the reader can expect and how success will be measured."],
    ["Conclusion", "Summarise the value and state the next step you want the reader to take."],
  ],
  report: [
    ["Abstract", "Summarise the purpose, method, key findings, and conclusion in one paragraph."],
    ["Introduction", "Introduce the topic, the problem, and the aim of this report."],
    ["Methodology", "Explain how information was gathered and analysed."],
    ["Findings", "Present the main results, supported by facts, figures, or examples."],
    ["Discussion", "Interpret the findings and explain what they mean in practice."],
    ["Recommendations", "Give clear, practical actions based on the findings."],
    ["Conclusion", "Restate the main point and the way forward."],
    ["References", "List every source you cited, in a consistent style."],
  ],
  thesis: [
    ["Abstract", "Summarise the study, methods, results, and contribution in one paragraph."],
    ["Chapter 1: Introduction", "State the background, problem statement, objectives, research questions, and significance."],
    ["Chapter 2: Literature Review", "Review relevant studies, theories, and gaps your work addresses."],
    ["Chapter 3: Methodology", "Describe the research design, population, instruments, and analysis method."],
    ["Chapter 4: Results and Discussion", "Present findings with tables or figures, then discuss them against the literature."],
    ["Chapter 5: Summary, Conclusion and Recommendations", "Summarise findings, draw conclusions, and recommend next steps."],
    ["References", "List all cited works in your required citation style."],
  ],
  letter: [
    ["Subject", "Write a short, clear subject line."],
    ["Opening", "Greet the reader and state the purpose of the letter in the first paragraph."],
    ["Main Points", "Explain your request or message, one point per paragraph, with supporting details."],
    ["Closing", "State what you would like to happen next and thank the reader for their time."],
    ["Sign Off", "End politely with your full name, title, and contact details."],
  ],
  cv: [
    ["Professional Summary", "Two or three lines on who you are, your strongest skills, and the value you bring."],
    ["Core Skills", "List your most relevant technical and soft skills."],
    ["Work Experience", "For each role: job title, organisation, dates, and achievement focused bullet points."],
    ["Education", "Qualifications, institution, and year, most recent first."],
    ["Projects", "Notable projects with links and the tools you used."],
    ["Certifications", "Relevant certificates and training."],
    ["References", "State that references are available on request, or list them with permission."],
  ],
  essay: [
    ["Introduction", "Hook the reader, give brief background, and state your thesis clearly."],
    ["Main Argument", "Present your strongest point with evidence and explanation."],
    ["Supporting Points", "Add further points, each in its own paragraph with examples."],
    ["Counterargument", "Acknowledge the opposing view and respond to it fairly."],
    ["Conclusion", "Restate your thesis in fresh words and end with a strong final thought."],
  ],
};

// Generates a complete, professional draft scaffold offline. Placeholders in
// [brackets] mark exactly what the writer must personalise, so nothing is
// invented and passed off as fact.
export function generateDocument(topic, docType = "proposal", opts = {}) {
  const title = titleCase((topic || "Untitled Document").trim()) || "Untitled Document";
  const sections = DOC_BLUEPRINTS[docType] || DOC_BLUEPRINTS.proposal;
  const author = opts.author ? `\n\n*Prepared by ${opts.author}*` : "";
  const body = sections.map(([name, guide]) =>
    `## ${name}\n\n[${guide}]\n`
  ).join("\n");
  return polishDocumentStructure(`# ${title}${author}\n\n${body}`);
}
