import { describe, expect, it } from "vitest";
import { applyAuthEvent, applyGetSessionResult, resolveAuthUser } from "./authState.js";

const googleUser = { openId: "google-uid", email: "user@example.com", loginMethod: "google" };

describe("Google sign-in flicker regression", () => {
  it("stale INITIAL_SESSION null does not clear a SIGNED_IN user", () => {
    let user = applyAuthEvent(null, "SIGNED_IN", googleUser);
    user = applyAuthEvent(user, "INITIAL_SESSION", null);
    expect(user).toBe(googleUser);
  });

  it("mount getSession resolving null after SIGNED_IN does not clear the user", () => {
    const user = applyGetSessionResult(googleUser, null, true);
    expect(user).toBe(googleUser);
  });

  it("auth.me refetching to null does not override a live session", () => {
    expect(resolveAuthUser(null, googleUser, false)).toBe(googleUser);
    expect(resolveAuthUser(undefined, googleUser, false)).toBe(googleUser);
  });

  it("full sequence: OAuth return, stale nulls, me null — still signed in", () => {
    let sessionUser = null;
    sessionUser = applyAuthEvent(sessionUser, "SIGNED_IN", googleUser);
    sessionUser = applyAuthEvent(sessionUser, "INITIAL_SESSION", null);
    sessionUser = applyGetSessionResult(sessionUser, null, true);
    expect(resolveAuthUser(null, sessionUser, false)).toBe(googleUser);
  });
});

describe("genuine sign-out still works", () => {
  it("SIGNED_OUT clears the user", () => {
    expect(applyAuthEvent(googleUser, "SIGNED_OUT", null)).toBeNull();
  });
  it("getSession null with no intervening event means signed out", () => {
    expect(applyGetSessionResult(null, null, false)).toBeNull();
  });
  it("signingOut forces signed-out UI immediately", () => {
    expect(resolveAuthUser(googleUser, googleUser, true)).toBeNull();
  });
  it("TOKEN_REFRESHED updates the user", () => {
    const refreshed = { ...googleUser };
    expect(applyAuthEvent(googleUser, "TOKEN_REFRESHED", refreshed)).toBe(refreshed);
  });
});
