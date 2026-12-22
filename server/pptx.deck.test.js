import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Regression: an uploaded thesis .docx (one paragraph per line, no blank
// lines) used to become a 2-slide deck with the whole document crammed
// onto one slide. build_deck must split by chapter/section headings and
// cap bullets per slide. Pure-python logic, no python-pptx needed here.
function buildDeck(text, title = "CHAPTER ONE", options = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pptx-test-"));
  const input = path.join(dir, "input.txt");
  fs.writeFileSync(input, text);
  const script = path.join(process.cwd(), "server/python_scripts/generate_pptx.py");
  const code = [
    "import sys, json",
    `sys.path.insert(0, ${JSON.stringify(path.dirname(script))})`,
    "from generate_pptx import build_deck",
    `text = open(${JSON.stringify(input)}, encoding='utf-8').read()`,
    `print(json.dumps(build_deck(text, ${JSON.stringify(title)}, ${JSON.stringify(options)})))`,
  ].join("\n");
  const out = execFileSync("python3", ["-c", code], { encoding: "utf-8" });
  return JSON.parse(out);
}

const para = (topic) =>
  `${topic} is an important subject with significant effects on health and behaviour. ` +
  `Research found that about 42% of adults are affected by ${topic.toLowerCase()} in community studies. ` +
  `Therefore understanding ${topic.toLowerCase()} helps improve outcomes for many people.`;

describe("pptx deck building", () => {
  it("splits a chapter document into many slides, never one crammed slide", () => {
    const lines = ["CHAPTER ONE", "INTRODUCTION", "1.1 Background of the Study", para("Sleep")];
    for (let i = 1; i <= 6; i++) {
      lines.push(`2.${i} Topic Number ${i}`, para(`Topic ${i}`), para(`Aspect ${i}`));
    }
    lines.push("CHAPTER TWO", "LITERATURE REVIEW", "2.7 Major Types", "2.7.1 Insomnia Disorder", para("Insomnia"));
    const slides = buildDeck(lines.join("\n"));
    expect(slides.length).toBeGreaterThanOrEqual(7); // tiny near-duplicate sections merge
    expect(slides[0].kind).toBe("title");
    expect(slides.some((s) => s.kind === "agenda")).toBe(true);
    expect(slides.some((s) => s.kind === "divider")).toBe(true);
    expect(slides[slides.length - 1].title).toBe("Thank You");
    for (const s of slides) {
      const bullets = s.bullets || [];
      expect(bullets.length).toBeLessThanOrEqual(5);
      for (const b of bullets) expect(b.length).toBeLessThanOrEqual(215);
    }
  });

  it("handles plain text with no headings", () => {
    const slides = buildDeck([para("Exercise"), para("Nutrition"), para("Rest")].join("\n"), "Health");
    expect(slides.length).toBeGreaterThanOrEqual(3);
    expect(slides[0].title).toBe("Health");
  });
});

describe("pptx icons", () => {
  it("picks relevant icons by keyword and draws PNG badges", () => {
    const script = path.join(process.cwd(), "server/python_scripts/generate_pptx.py");
    const code = [
      "import sys",
      `sys.path.insert(0, ${JSON.stringify(path.dirname(script))})`,
      "from generate_pptx import pick_icon, draw_icon_png",
      "assert pick_icon('1.3 Objectives of the Study') == 'target'",
      "assert pick_icon('Methodology') == 'gear'",
      "assert pick_icon('Results and Findings') == 'chart'",
      "assert pick_icon('Selected References') == 'book'",
      "assert pick_icon('Sleep Disorders') == 'sleep'",
      "assert pick_icon('Outline', None, 'agenda') == 'list'",
      "assert pick_icon('Thank You', None, 'closing') == 'check'",
      "assert pick_icon('Behavioral Effects of Sleep Disorders Seminar Presentation', None, 'title') == 'sleep'",
      "assert pick_icon('Effects and Impact of the Programme') != 'warning'",
      "assert pick_icon('Safety Warning and Hazards') in ('shield', 'warning')",
      "assert pick_icon('', ['A systematic review of insomnia prevalence']) == 'sleep'",
      "assert pick_icon('', ['Daytime performance improves with rest']) != 'clock'",
      "for name in ('target','gear','chart','shield','sleep','star','money','brain','question','heart','home','check'):",
      "    data = draw_icon_png(name).read()",
      "    assert data[:8] == bytes([137,80,78,71,13,10,26,10]) and len(data) > 500",
      "print('icons ok')",
    ].join("\n");
    const out = execFileSync("python3", ["-c", code], { encoding: "utf-8" });
    expect(out).toContain("icons ok");
  });
});

describe("pptx title artwork geometry", () => {
  it("keeps layered circles fully inside the slide, never clipped", () => {
    const script = path.join(process.cwd(), "server/python_scripts/generate_pptx.py");
    const code = [
      "import sys",
      `sys.path.insert(0, ${JSON.stringify(path.dirname(script))})`,
      "from generate_pptx import TITLE_ART",
      "SW, SH = 13.333, 7.5",
      "centres = []",
      "for name, (x, y, d) in TITLE_ART.items():",
      "    assert x >= 0.4 and y >= 0.4, (name, x, y)",
      "    assert x + d <= SW - 0.4, (name, x + d)  # right margin, no clipping",
      "    assert y + d <= SH - 0.4, (name, y + d)",
      "    centres.append((x + d / 2, y + d / 2))",
      "assert len({(round(cx, 3), round(cy, 3)) for cx, cy in centres}) == 1  # concentric",
      "print('artwork ok')",
    ].join("\n");
    const out = execFileSync("python3", ["-c", code], { encoding: "utf-8" });
    expect(out).toContain("artwork ok");
  });
});

describe("pptx depth modes", () => {
  const doc = () => {
    const lines = ["CHAPTER ONE", "INTRODUCTION", "1.1 Background of the Study", para("Sleep"), para("Rest"),
      "The aim of this seminar is to examine sleep effects on behaviour and health."];
    for (let i = 1; i <= 8; i++) lines.push(`2.${i} Topic Number ${i}`, para(`Topic ${i}`), para(`Aspect ${i}`), para(`Factor ${i}`));
    lines.push("REFERENCES");
    for (let i = 1; i <= 21; i++) lines.push(`Author${i}, A. (202${i % 5}). A study of sleep topic ${i}. Journal of Sleep, ${i}, 1-9.`);
    return lines.join("\n");
  };
  it("expatiated is fuller than concise, with full paginated references", () => {
    const concise = buildDeck(doc(), "Sleep Study (corrected)", { depth: "concise" });
    const exp = buildDeck(doc(), "Sleep Study (corrected)", { depth: "expatiated" });
    expect(exp.length).toBeGreaterThan(concise.length);
    expect(exp[0].title).toBe("Sleep Study");
    expect(exp.some((s) => s.title === "Aim of the Seminar")).toBe(true);
    expect(exp.filter((s) => s.kind === "refs").length).toBe(3);
    expect(concise.some((s) => s.title === "Selected References")).toBe(true);
    // clean short titles: no numbering
    for (const s of exp) expect(s.title).not.toMatch(/^\d+\.\d+/);
  });
  it("free-text instruction can request expatiation", () => {
    const slides = buildDeck(doc(), "Sleep Study", { instruction: "expatiate and add more details and icons" });
    expect(slides.filter((s) => s.kind === "refs").length).toBe(3);
  });
});

describe("presentation-ready decks (rushed presenter)", () => {
  const book = [
    "COPYRIGHT & USE",
    "Copyright © 2026 TFA. All rights reserved.",
    "A NOTE FROM TFA",
    "Finding the right words is hard. And then comes the familiar question: “What do I say?” That question inspired this toolkit for everyday communication.",
    "Contents",
    "07. When you want to ask someone for a recommendation or referral",
    "45. When you need to correct someone respectfully in a group chat . 54",
    "SECTION ONE",
    "MAKING REQUESTS",
    "Ask clearly and confidently. Make it easy for people to respond to your request.",
    "01. WHEN YOU NEED TO ASK SOMEONE FOR A FAVOUR",
    para("Asking"),
    "SECTION TWO",
    "FOLLOWING UP",
    "Keep the conversation moving without becoming a bother to the other person.",
    "02. When someone has not responded to your message",
    para("Following up"),
  ].join("\n");

  it("skips front matter and contents, uses the real book title", () => {
    const slides = buildDeck(book, "Copyright & Use", { depth: "concise" });
    expect(slides[0].title).toBe("What do I say?");
    const titles = slides.map((s) => s.title);
    expect(titles).not.toContain("Copyright & Use");
    expect(titles.some((t) => /correct someone respectfully/.test(t))).toBe(false);
    expect(slides.some((s) => s.kind === "divider" && s.subtitle === "Making Requests")).toBe(true);
    const outline = slides.find((s) => s.kind === "agenda");
    expect(outline.bullets).toContain("Making Requests");
    expect(outline.bullets).toContain("Following Up");
  });

  it("adds speaker notes so the deck can be presented without editing", () => {
    const slides = buildDeck(book, "Copyright & Use", { depth: "concise" });
    const withNotes = slides.filter((s) => s.notes && s.notes.length > 20);
    expect(withNotes.length).toBeGreaterThanOrEqual(slides.length - 2);
    expect(slides[slides.length - 1].notes).toMatch(/inviting questions/i);
  });
});

describe("DOCX input structure (markdown headings with page numbers)", () => {
  // Regression: converting 2_Copyright_Use.docx produced a deck with no
  // dividers, front matter on the outline, contents leakage, truncated
  // titles and split words, because parse_docx emits "# 12 SECTION ONE"
  // and every "#" heading was treated as a chapter.
  const docxBook = [
    "2 Copyright & Use",
    "# 2 COPYRIGHT & USE",
    "Copyright © 2026 TFA. All rights reserved. You may not publish o r share this product.",
    "# 3 A NOTE FROM TFA",
    "Finding the right words is hard. And then comes the familiar question: “What do I say?” That question inspired this toolkit.",
    "# 6 Contents",
    "1. When you want to ask someone for a recommendation or referral",
    "# 25. When you need to inform your workplace that you'll be",
    "1. When you need to correct someone respectfully in a group chat. 54",
    "## ONE MORE THING: DON'T LET TEMPLATES REPLACE YOUR",
    "# 11 CONNECT WITH TFA",
    "Communication is a skill we can all continue to improve every day.",
    "# TFA",
    "Communication made simpler. One message at a time.",
    "# 12 SECTION ONE",
    "# MAKING REQUESTS",
    "Ask clearly and confidently. Make it easy for people to respond to your request.",
    "# 01. WHEN YOU NEED TO ASK SOMEONE FOR A FAVOUR",
    para("Asking"),
    para("Helping"),
    para("Requesting"),
    "04. When you need to request more time or an extension Maybe you have an assignment or deadline that you cannot meet. Professional \"Hello [Name], I'm writing to request an extension for [Task]. I would appreciate an extension until [New Date]. Thank you for your understanding.\"",
    para("Extensions"),
    para("Deadlines"),
    "# 23 SECTION TWO",
    "# FOLLOWING UP",
    "Keep the conversation moving without becoming a bother to the other person.",
    "# 37. When someone says or does something that upsets you",
    "Something happened, and it didn't sit well with you. Gentle and honest \"I wanted to mention something. What happene d earlier didn't sit well with me, and I thought it was better to talk about it rather than keep it to myself.\"",
    para("Upsets"),
    para("Feelings"),
    "# 42. When someone disappoints you",
    "Perhaps someone fail ed to show up or let you down. Honest \"I won't pretend I wasn't disappointed by what happened. I had expected things to turn out differently.\"",
    para("Disappointment"),
    para("Expectations"),
    "# 75 BONUS SECTION",
    "# BEFORE YOU HIT SEND",
    "Five quick checks that can make a big difference before you send that message.",
    "# THE QUICK MESSAGE CHE CKLIST",
    "Before you send your next important message, run through this: ✓ My message has a clear purpose. ✓ My tone fits the situation.",
    para("Checklists"),
    para("Sending"),
    "## ONE MORE THING: DON'T LET TEMPLATES REPLACE YOUR",
    "# VOICE",
    "This toolkit is here to help you find the words, not to make every message sound the same.",
    para("Voice"),
    para("Templates"),
  ].join("\n");

  it("gets dividers, real outline parts, no front matter or contents leakage", () => {
    const slides = buildDeck(docxBook, "What Do I Say by TFA", { depth: "standard" });
    const titles = slides.map((s) => s.title);
    expect(titles).not.toContain("Copyright & Use");
    expect(titles.some((t) => /Connect with TFA/i.test(t))).toBe(false);
    expect(titles.some((t) => /inform your workplace that you'll be$/.test(t))).toBe(false);
    expect(slides.filter((s) => s.kind === "divider").length).toBe(3);
    const outline = slides.find((s) => s.kind === "agenda");
    expect(outline.bullets).toEqual(["Making Requests", "Following Up", "Before You Hit Send"]);
  });

  it("splits merged numbered headings and keeps complete titles", () => {
    const slides = buildDeck(docxBook, "What Do I Say by TFA", { depth: "standard" });
    const titles = slides.map((s) => s.title);
    expect(titles).toContain("When you need to request more time or an extension");
    expect(titles).toContain("When someone says or does something that upsets you");
    expect(titles).toContain("When someone disappoints you");
    expect(titles).toContain("The Quick Message Checklist");
    expect(titles).toContain("One More Thing: Don't Let Templates Replace Your Voice");
    expect(titles).not.toContain("Voice");
  });

  it("repairs split words and never leaves bullets mid-quote", () => {
    const slides = buildDeck(docxBook, "What Do I Say by TFA", { depth: "standard" });
    const all = slides.map((s) => s.title + " " + (s.bullets || []).join(" ")).join("\n");
    expect(all).not.toMatch(/\bhappene d\b|\bfail ed\b|\bChe Cklist\b|\bo r\b/);
    for (const s of slides) {
      for (const b of s.bullets || []) {
        expect((b.match(/"/g) || []).length % 2).toBe(0);
      }
    }
  });
});
