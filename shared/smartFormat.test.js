import { describe, expect, it } from "vitest";
import { detectHeadings, cleanupParagraphs } from "@shared/smartFormat.js";
import { smartFormatPreview, buildTOC, DOCUMENT_TEMPLATES, getTemplateStarter } from "@shared/smartFormat.js";

describe("smart formatting core", () => {
  it("detects ALL CAPS headings", () => {
    const d = detectHeadings(["EXECUTIVE SUMMARY", "", "Some body text here."]);
    expect(d[0].level).toBe(1);
  });
  it("detects numbered headings", () => {
    const d = detectHeadings(["1. INTRODUCTION", "body", "1.1 Background", "body"]);
    expect(d[0].level).toBe(1);
    expect(d[2].level).toBe(2);
  });
  it("detects colon headings", () => {
    const d = detectHeadings(["Findings:", "body text here"]);
    expect(d[0].level).toBe(2);
  });
  it("cleans paragraphs", () => {
    expect(cleanupParagraphs("hello   world  \n\n\nnext")).toBe("hello world\n\nnext");
  });
  it("builds TOC", () => {
    const p = smartFormatPreview("# Title\n\nBody\n\n## Section\n\nMore");
    expect(p.toc.length).toBe(2);
    expect(buildTOC(p.detected).length).toBe(2);
  });
});

describe("slide and sheet templates", () => {
  it("presentation template targets PowerPoint with one block per slide", () => {
    const t = DOCUMENT_TEMPLATES.presentation;
    expect(t.outputFormat).toBe("pptx");
    const slides = getTemplateStarter("presentation").split(/\n\s*\n/);
    expect(slides.length).toBeGreaterThanOrEqual(6);
    expect(slides[1]).toContain("AGENDA");
    expect(slides.at(-1)).toContain("THANK YOU");
    // Content slides carry bullets the pptx generator renders as body lines.
    expect(slides[2]).toContain("- ");
  });
  it.each(["spreadsheet", "budget", "timetable"])(
    "%s template targets Excel as a pure pipe table",
    (id) => {
      const t = DOCUMENT_TEMPLATES[id];
      expect(t.outputFormat).toBe("xlsx");
      const lines = getTemplateStarter(id).split("\n").filter((l) => l.trim());
      // The xlsx generator only parses pipe tables when every line has "|".
      expect(lines.every((l) => l.includes("|"))).toBe(true);
      const widths = lines.map((l) => l.split("|").length);
      expect(new Set(widths).size).toBe(1);
    },
  );
  it("document templates do not force an output format", () => {
    expect(DOCUMENT_TEMPLATES.thesis.outputFormat).toBeUndefined();
    expect(DOCUMENT_TEMPLATES.blank.outputFormat).toBeUndefined();
  });
});
