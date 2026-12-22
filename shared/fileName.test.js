import { describe, expect, it } from "vitest";
import { cleanDownloadName, cleanTitle, deriveDocumentTitle, fallbackTitleForFormat, isPlaceholderTitle, safeFileName } from "./fileName.js";

describe("clean download filenames", () => {
  it("derives title from uploaded thesis filename, not CHAPTER ONE", () => {
    const title = deriveDocumentTitle(
      "CHAPTER ONE\nINTRODUCTION\n1.1 Background of the Study\nSleep is important.",
      "BEHAVIORAL_EFFECTS_OF_SLEEP_DISORDERS__corrected.docx",
    );
    expect(safeFileName(title, "pptx")).toBe("Behavioral_Effects_of_Sleep_Disorders.pptx");
  });

  it("strips UUID prefixes from legacy names", () => {
    expect(cleanDownloadName("0f78e8af-cba9-43e7-946b-07ea882338b5_CHAPTER_ONE.pptx"))
      .toBe("RogbaDox_Presentation.pptx");
  });

  it("uses a real first-line title", () => {
    expect(deriveDocumentTitle("PhishStrike Team Presentation\nWelcome everyone", ""))
      .toBe("PhishStrike Team Presentation");
    expect(safeFileName("My Budget 2026!", "xlsx")).toBe("My_Budget_2026.xlsx");
  });

  it("never turns a placeholder title into a filename", () => {
    expect(isPlaceholderTitle("[PRESENTATION TITLE]")).toBe(true);
    expect(isPlaceholderTitle("presentation_Title")).toBe(true);
    expect(cleanDownloadName("presentation_Title.pptx")).toBe("RogbaDox_Presentation.pptx");
    expect(safeFileName("[Presentation Title]", "pptx")).toBe("RogbaDox_Presentation.pptx");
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
      .toBe("Behavioral_Effects_of_Sleep_Disorders.pptx");
    expect(cleanDownloadName("BEHAVIORAL_EFFECTS_OF_SLEEP_DISORDERS_corrected.pptx"))
      .toBe("Behavioral_Effects_of_Sleep_Disorders.pptx");
  });

  it("falls back safely", () => {
    expect(safeFileName("", "pdf")).toBe("RogbaDox_Document.pdf");
    expect(safeFileName("///", "docx")).toBe("RogbaDox_Document.docx");
  });
});

describe("front matter titles", () => {
  it("never uses copyright/front matter as the document title", () => {
    expect(deriveDocumentTitle("COPYRIGHT & USE\nCopyright 2026", "WHAT_DO_I_SAY_BY_TFA.._REVIEWED_MANUSCRIPT.pdf"))
      .toBe("What Do I Say by TFA");
    expect(isPlaceholderTitle("Copyright & Use")).toBe(true);
    expect(cleanTitle("2_Copyright_Use")).toBe("Copyright Use");
  });
});
