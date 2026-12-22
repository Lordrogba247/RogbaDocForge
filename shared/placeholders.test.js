import { describe, expect, it } from "vitest";
import { findTemplatePlaceholders } from "./placeholders.js";
import { DOCUMENT_TEMPLATES, getTemplateStarter } from "./smartFormat.js";

describe("template placeholder detection", () => {
  it("flags an unedited presentation-style starter", () => {
    const r = findTemplatePlaceholders(
      "[PRESENTATION TITLE]\n[Your Name]\n\n[MAIN POINT 1]\n- [Supporting point]",
    );
    expect(r.count).toBe(4);
    expect(r.needsConfirmation).toBe(true);
    expect(r.examples).toContain("[Your Name]");
  });

  it("ignores citations, markdown links and checkboxes", () => {
    const r = findTemplatePlaceholders(
      "Sleep matters [1] and [2020]. See [the guide](https://example.com).\n- [ ] todo\n- [x] done",
    );
    expect(r.count).toBe(0);
    expect(r.needsConfirmation).toBe(false);
  });

  it("warns without confirmation for one or two stray placeholders", () => {
    const r = findTemplatePlaceholders("Dear [Name], welcome to the team.");
    expect(r.hasPlaceholders).toBe(true);
    expect(r.needsConfirmation).toBe(false);
  });

  it("every bracket template starter is caught by the guardrail", () => {
    for (const t of Object.values(DOCUMENT_TEMPLATES)) {
      const r = findTemplatePlaceholders(getTemplateStarter(t.id));
      if (t.id === "blank" || t.id === "presentation") {
        // Blank has no starter; presentation is a worked example with real
        // wording, so generating it unchanged produces a coherent deck.
        expect(r.count, t.id).toBe(0);
      } else {
        expect(r.needsConfirmation, t.id).toBe(true);
      }
    }
  });

  it("does not block a long bracket-heavy document (prompt toolkit PDF)", () => {
    // 323 brackets spread through a long real document are content,
    // not an unedited template: no scary banner, no confirmation dialog.
    const paragraph =
      "Use this prompt carefully and adapt it to your situation. " +
      "Write to [Name] and [briefly explain what you need], then make a " +
      "[specific request] with a clear deadline and a polite closing. " +
      "Good prompts state the audience, the goal, the tone and the format, " +
      "and they give the model enough context to produce a useful answer " +
      "without guessing. ".repeat(3);
    const doc = paragraph.repeat(110); // long document, 330 brackets
    const r = findTemplatePlaceholders(doc, { uploaded: true });
    expect(r.count).toBeGreaterThan(300);
    expect(r.isLongDocument).toBe(true);
    expect(r.needsConfirmation).toBe(false);
    expect(r.showBanner).toBe(false);
    expect(r.severity).toBe("subtle");
    expect(r.examples.length).toBeLessThanOrEqual(5);
  });

  it("ignores acronym brackets in academic documents", () => {
    const r = findTemplatePlaceholders(
      "The [AASM] guideline and [WHO] data agree [12].",
    );
    expect(r.count).toBe(0);
  });

  it("still confirms for a short dense template with known wording", () => {
    const r = findTemplatePlaceholders(getTemplateStarter("letter"));
    expect(r.severity).toBe("confirm");
    expect(r.showBanner).toBe(true);
    expect(r.needsConfirmation).toBe(true);
  });
});
