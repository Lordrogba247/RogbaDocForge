import { describe, expect, it } from "vitest";
import { cleanDownloadName, deriveDocumentTitle, safeFileName } from "./fileName.js";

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
      .toBe("Chapter_One.pptx");
  });

  it("uses a real first-line title", () => {
    expect(deriveDocumentTitle("PhishStrike Team Presentation\nWelcome everyone", ""))
      .toBe("PhishStrike Team Presentation");
    expect(safeFileName("My Budget 2026!", "xlsx")).toBe("My_Budget_2026.xlsx");
  });

  it("falls back safely", () => {
    expect(safeFileName("", "pdf")).toBe("Document.pdf");
    expect(safeFileName("///", "docx")).toBe("Document.docx");
  });
});
