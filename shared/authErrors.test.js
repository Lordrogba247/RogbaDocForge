import { describe, expect, it } from "vitest";
import {
  friendlyAuthError,
  oauthRedirectUrl,
  parseAuthCallbackError,
  requiredRedirectUrls
} from "./authErrors.js";

describe("oauthRedirectUrl", () => {
  it("returns to the sign-in page so errors can be shown there", () => {
    expect(oauthRedirectUrl("http://localhost:3000")).toBe("http://localhost:3000/signin");
    expect(oauthRedirectUrl("http://localhost:3000/")).toBe("http://localhost:3000/signin");
  });
});

describe("requiredRedirectUrls", () => {
  it("lists both localhost and 127.0.0.1 for local development", () => {
    expect(requiredRedirectUrls("http://localhost:3000")).toEqual([
      "http://localhost:3000/**",
      "http://127.0.0.1:3000/**"
    ]);
    expect(requiredRedirectUrls("http://127.0.0.1:3000")).toEqual([
      "http://127.0.0.1:3000/**",
      "http://localhost:3000/**"
    ]);
  });
  it("lists just the origin in production", () => {
    expect(requiredRedirectUrls("https://rogbadox.example.com")).toEqual([
      "https://rogbadox.example.com/**"
    ]);
  });
});

describe("parseAuthCallbackError", () => {
  it("reads implicit-flow errors from the hash", () => {
    const err = parseAuthCallbackError(
      "http://localhost:3000/signin#error=server_error&error_code=unexpected_failure&error_description=Google+provider+is+not+enabled"
    );
    expect(err.code).toBe("unexpected_failure");
    expect(err.description).toBe("Google provider is not enabled");
  });
  it("reads PKCE errors from the query string", () => {
    const err = parseAuthCallbackError(
      "http://localhost:3000/signin?error=access_denied&error_description=User+cancelled"
    );
    expect(err.code).toBe("access_denied");
    expect(err.description).toBe("User cancelled");
  });
  it("returns null for a successful callback and plain URLs", () => {
    expect(
      parseAuthCallbackError("http://localhost:3000/signin#access_token=abc&token_type=bearer")
    ).toBeNull();
    expect(parseAuthCallbackError("http://localhost:3000/signin")).toBeNull();
    expect(parseAuthCallbackError("")).toBeNull();
    expect(parseAuthCallbackError("not a url")).toBeNull();
  });
});

describe("friendlyAuthError", () => {
  it("explains a disabled Google provider", () => {
    const msg = friendlyAuthError("Google provider is not enabled", "http://localhost:3000");
    expect(msg).toContain("Authentication > Sign In / Providers > Google");
  });
  it("names the exact redirect URLs to allowlist", () => {
    const msg = friendlyAuthError(
      "Invalid redirect URL: http://localhost:3000/signin is not allowed",
      "http://localhost:3000"
    );
    expect(msg).toContain("http://localhost:3000/**");
    expect(msg).toContain("http://127.0.0.1:3000/**");
    expect(msg).toContain("URL Configuration");
  });
  it("handles cancellation and bad credentials plainly", () => {
    expect(friendlyAuthError("access_denied")).toContain("cancelled");
    expect(friendlyAuthError("Invalid login credentials")).toContain("do not match");
  });
  it("falls back to the raw message", () => {
    expect(friendlyAuthError("Something odd happened")).toBe("Something odd happened");
    expect(friendlyAuthError("")).toContain("Sign-in failed");
  });
});
