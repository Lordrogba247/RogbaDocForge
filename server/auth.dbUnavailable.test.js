import { describe, expect, it } from "vitest";
import { appRouter } from "./routers";

// Regression: when the MySQL user-row lookup/upsert fails (database down),
// sdk.authenticateRequest returns an authenticated fallback user with
// id null + dbUnavailable true instead of throwing, so auth.me no longer
// returns null and the UI stops flickering back to "Sign in".
function createFallbackContext() {
  const user = {
    id: null,
    openId: "supabase-user-id",
    email: "sample@example.com",
    name: "Sample User",
    loginMethod: "email",
    role: "user",
    dbUnavailable: true,
    lastSignedIn: new Date()
  };
  return {
    user,
    req: { protocol: "https", headers: {} },
    res: { clearCookie: () => {} }
  };
}

describe("auth with database unavailable", () => {
  it("auth.me returns the authenticated fallback user", async () => {
    const caller = appRouter.createCaller(createFallbackContext());
    const me = await caller.auth.me();
    expect(me?.email).toBe("sample@example.com");
    expect(me?.dbUnavailable).toBe(true);
    expect(me?.id).toBeNull();
  });

  it("protected history fails with a clear database-unavailable error", async () => {
    const caller = appRouter.createCaller(createFallbackContext());
    await expect(caller.conversion.getHistory()).rejects.toThrow(/database is currently unavailable/i);
  });

  it("protected workspace fails with a clear database-unavailable error", async () => {
    const caller = appRouter.createCaller(createFallbackContext());
    await expect(caller.workspace.getBrand()).rejects.toThrow(/database is currently unavailable/i);
  });
});
