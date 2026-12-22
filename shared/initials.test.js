import { describe, expect, it } from "vitest";
import { getInitials } from "./initials.js";

describe("getInitials", () => {
  it("uses first and last name initials", () => {
    expect(getInitials({ name: "Aderogba Adedapo" })).toBe("AA");
    expect(getInitials({ name: "John Miller" })).toBe("JM");
    expect(getInitials({ name: "Aderogba Michael Adedapo" })).toBe("AA");
  });

  it("handles extra spaces and lowercase", () => {
    expect(getInitials({ name: "  john   miller  " })).toBe("JM");
  });

  it("handles hyphenated names", () => {
    expect(getInitials({ name: "Mary-Jane Watson" })).toBe("MW");
    expect(getInitials({ name: "Mary-Jane" })).toBe("MJ");
  });

  it("uses a single letter for a single-word name", () => {
    expect(getInitials({ name: "Ada" })).toBe("A");
  });

  it("falls back to the email local part", () => {
    expect(getInitials({ email: "john.miller@example.com" })).toBe("JM");
    expect(getInitials({ name: "", email: "aderogba@example.com" })).toBe("A");
    expect(getInitials({ name: "  ", email: "john_miller@example.com" })).toBe("JM");
  });

  it("returns ? when nothing is available", () => {
    expect(getInitials({})).toBe("?");
    expect(getInitials(null)).toBe("?");
    expect(getInitials(undefined)).toBe("?");
  });
});
