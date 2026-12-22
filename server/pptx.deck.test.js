import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Regression: an uploaded thesis .docx (one paragraph per line, no blank
// lines) used to become a 2-slide deck with the whole document crammed
// onto one slide. build_deck must split by chapter/section headings and
// cap bullets per slide. Pure-python logic, no python-pptx needed here.
function buildDeck(text, title = "CHAPTER ONE") {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pptx-test-"));
  const input = path.join(dir, "input.txt");
  fs.writeFileSync(input, text);
  const script = path.join(process.cwd(), "server/python_scripts/generate_pptx.py");
  const code = [
    "import sys, json",
    `sys.path.insert(0, ${JSON.stringify(path.dirname(script))})`,
    "from generate_pptx import build_deck",
    `text = open(${JSON.stringify(input)}, encoding='utf-8').read()`,
    `print(json.dumps(build_deck(text, ${JSON.stringify(title)})))`,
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
    expect(slides.length).toBeGreaterThanOrEqual(10);
    expect(slides[0].kind).toBe("title");
    expect(slides.some((s) => s.kind === "agenda")).toBe(true);
    expect(slides.some((s) => s.kind === "divider")).toBe(true);
    expect(slides[slides.length - 1].title).toBe("Thank You");
    for (const s of slides) {
      const bullets = s.bullets || [];
      expect(bullets.length).toBeLessThanOrEqual(5);
      for (const b of bullets) expect(b.length).toBeLessThanOrEqual(185);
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
      "assert pick_icon('Thank You', None, 'closing') == 'question'",
      "for name in ('target','gear','chart','shield','sleep','star','money','brain'):",
      "    data = draw_icon_png(name).read()",
      "    assert data[:8] == bytes([137,80,78,71,13,10,26,10]) and len(data) > 500",
      "print('icons ok')",
    ].join("\n");
    const out = execFileSync("python3", ["-c", code], { encoding: "utf-8" });
    expect(out).toContain("icons ok");
  });
});
