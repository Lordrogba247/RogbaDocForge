import { describe, expect, it } from "vitest";
import { execFileSync } from "child_process";

function clean(pages) {
  const script = `
import sys, json
sys.path.insert(0, "server/python_scripts")
from parse_upload import clean_pdf_pages
print(clean_pdf_pages(json.loads(sys.argv[1])))
`;
  return execFileSync("python3", ["-c", script, JSON.stringify(pages)], {
    encoding: "utf8",
  });
}

describe("PDF extraction cleanup", () => {
  it("strips page numbers and contents dot leaders, rejoins wrapped lines", () => {
    const out = clean([
      "\n2 \nCOPYRIGHT & USE \nThis toolkit is intended for personal \nuse and careful adaptation. \n",
      "CONTENTS \nHOW TO USE THIS TOOLKIT ............ 4\n01. WHEN YOU NEED HELP ..... 12\n",
      "\n12 \n01. WHEN YOU NEED HELP \nMaybe you need someone to review a \ndocument for you today. \n",
    ]);
    expect(out).not.toMatch(/^\d+$/m);
    expect(out).not.toContain("............");
    expect(out).toContain("intended for personal use and careful adaptation.");
    expect(out).toContain("01. WHEN YOU NEED HELP");
    expect(out).toContain("review a document for you today.");
  });
});
