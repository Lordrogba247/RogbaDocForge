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
});
