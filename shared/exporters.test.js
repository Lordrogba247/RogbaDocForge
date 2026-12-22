import { describe, expect, it } from "vitest";
import { buildHtmlDocument, buildMarkdownDocument } from "@shared/exporters.js";
import { THEME_PRESETS } from "@shared/smartFormat.js";

describe("exporters", () => {
  it("builds HTML with title and headings", () => {
    const html = buildHtmlDocument("MY TITLE\n\nBody text", { title: "Doc", autoHeadings: true });
    expect(html).toContain("<h1");
    expect(html).toContain("MY TITLE");
  });
  it("uses black headings by default, coloured only via theme choice", () => {
    expect(THEME_PRESETS.modern.headingColor).toBe("#000000");
    const html = buildHtmlDocument("CHAPTER ONE\n\nBody", { title: "Doc" });
    expect(html).toContain("h2{color:#000000}");
    expect(html).not.toContain("#1e1b4b");
  });
  it("builds markdown with TOC", () => {
    const md = buildMarkdownDocument("# Title\n\nBody\n\n## Sec", { title: "Doc", toc: true });
    expect(md).toContain("Table of Contents");
    expect(md).toContain("# Doc");
  });
});
