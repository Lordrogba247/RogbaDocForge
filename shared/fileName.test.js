import { describe, expect, it } from "vitest";
import { cleanDownloadName, cleanTitle, deriveDocumentTitle, fallbackTitleForFormat, isPlaceholderTitle, safeFileName } from "./fileName.js";

describe("clean download filenames", () => {
  it("derives title from uploaded thesis filename, not CHAPTER ONE", () => {
    const title = deriveDocumentTitle(
      "CHAPTER ONE\nINTRODUCTION\n1.1 Background of the Study\nSleep is important.",
      "BEHAVIORAL_EFFECTS_OF_SLEEP_DISORDERS__corrected.docx",
    );
    expect(safeFileName(title, "pptx")).toBe("Behavioral Effects of Sleep Disorders.pptx");
  });

  it("strips UUID prefixes from legacy names", () => {
    expect(cleanDownloadName("0f78e8af-cba9-43e7-946b-07ea882338b5_CHAPTER_ONE.pptx"))
      .toBe("RogbaDox Presentation.pptx");
  });

  it("uses a real first-line title", () => {
    expect(deriveDocumentTitle("PhishStrike Team Presentation\nWelcome everyone", ""))
      .toBe("PhishStrike Team Presentation");
    expect(safeFileName("My Budget 2026!", "xlsx")).toBe("My Budget 2026.xlsx");
  });

  it("never turns a placeholder title into a filename", () => {
    expect(isPlaceholderTitle("[PRESENTATION TITLE]")).toBe(true);
    expect(isPlaceholderTitle("presentation_Title")).toBe(true);
    expect(cleanDownloadName("presentation_Title.pptx")).toBe("RogbaDox Presentation.pptx");
    expect(safeFileName("[Presentation Title]", "pptx")).toBe("RogbaDox Presentation.pptx");
    const title = deriveDocumentTitle(
      "[PRESENTATION TITLE]\n[Your Name] | today\n[School / Company / Event]",
      "",
      fallbackTitleForFormat("pptx"),
    );
    expect(title).toBe("RogbaDox Presentation");
    // An uploaded name still wins over the fallback.
    expect(deriveDocumentTitle("[PRESENTATION TITLE]\n[Your Name]", "Sleep Disorders Study.docx", fallbackTitleForFormat("pptx")))
      .toBe("Sleep Disorders Study");
  });

  it("strips corrected suffix in all forms", () => {
    expect(safeFileName("BEHAVIORAL EFFECTS OF SLEEP DISORDERS (corrected)", "pptx"))
      .toBe("Behavioral Effects of Sleep Disorders.pptx");
    expect(cleanDownloadName("BEHAVIORAL_EFFECTS_OF_SLEEP_DISORDERS_corrected.pptx"))
      .toBe("Behavioral Effects of Sleep Disorders.pptx");
  });

  it("falls back safely", () => {
    expect(safeFileName("", "pdf")).toBe("RogbaDox Document.pdf");
    expect(safeFileName("///", "docx")).toBe("RogbaDox Document.docx");
  });
});

describe("front matter titles", () => {
  it("never uses copyright/front matter as the document title", () => {
    expect(deriveDocumentTitle("COPYRIGHT & USE\nCopyright 2026", "WHAT_DO_I_SAY_BY_TFA.._REVIEWED_MANUSCRIPT.pdf"))
      .toBe("What Do I Say by TFA");
    expect(isPlaceholderTitle("Copyright & Use")).toBe(true);
    expect(cleanTitle("2_Copyright_Use")).toBe("Copyright Use");
  });

  it("uses the quoted book title when the upload is front matter", () => {
    // Regression: converting 2_Copyright_Use.docx produced a deck titled
    // "What do I say?" but downloaded as generic RogbaDox_Presentation.pptx.
    const text = [
      "2 Copyright & Use",
      "COPYRIGHT & USE",
      "Copyright © 2026 TFA. All rights reserved.",
      "A NOTE FROM TFA",
      "Finding the right words is hard. And then comes the familiar question: “What do I say?” That question inspired this toolkit.",
    ].join("\n");
    expect(isPlaceholderTitle("2_Copyright_Use.docx")).toBe(true);
    const title = deriveDocumentTitle(text, "2_Copyright_Use.docx", fallbackTitleForFormat("pptx"));
    expect(title).toBe("What do I say by TFA");
    expect(safeFileName(title, "pptx")).toBe("What Do I Say by TFA.pptx");
    // Server re-derives from the raw title the client sent; same result.
    expect(deriveDocumentTitle(text, "Copyright & Use", fallbackTitleForFormat("pptx")))
      .toBe("What do I say by TFA");
  });

  it("download names use spaces, never underscores", () => {
    for (const name of [
      safeFileName("What do I say by TFA", "pptx"),
      safeFileName("Behavioral Effects of Sleep Disorders", "pptx"),
      cleanDownloadName("BEHAVIORAL_EFFECTS_OF_SLEEP_DISORDERS_corrected.pptx"),
      cleanDownloadName("presentation_Title.pptx"),
    ]) {
      expect(name).not.toContain("_");
    }
    expect(cleanDownloadName("What_Do_I_Say_by_TFA.pptx")).toBe("What Do I Say by TFA.pptx");
  });
});
