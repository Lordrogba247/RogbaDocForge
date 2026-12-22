import { createClient } from "@supabase/supabase-js";
import { ForbiddenError } from "../../shared/_core/errors.js";
import * as db from "../db";
import { ENV } from "./env";

function createSupabaseServerClient() {
  if (!ENV.supabaseUrl || !ENV.supabaseAnonKey) {
    // Do NOT call createClient("", "") here: it throws "supabaseUrl is
    // required" at import time and takes the whole server down, so every
    // login and history request fails. Return null and let auth fail
    // gracefully with a clear log line instead.
    console.error("[Auth] VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY are not configured. Login and history are disabled until they are set (see .env.example).");
    return null;
  }
  return createClient(ENV.supabaseUrl, ENV.supabaseAnonKey);
}

class SDKServer {
  constructor() {
    this.supabase = createSupabaseServerClient();
  }

  deriveLoginMethod(appMetadata) {
    return appMetadata?.provider || "email";
  }

  /**
   * Verify a Supabase access token (sent by the client as a Bearer token)
   * and return the Supabase auth user, or null if invalid/expired.
   */
  async verifySupabaseToken(accessToken) {
    if (!accessToken) {
      console.warn("[ServerAuth] Missing access token in request");
      return null;
    }
    if (!this.supabase) return null;
    try {
      const { data, error } = await this.supabase.auth.getUser(accessToken);
      if (error || !data?.user) {
        // Log the reason: a silent null here looks exactly like the
        // "signed in, then Sign in button reappears" flicker, and the
        // message distinguishes expired token from wrong project keys.
        console.warn("[ServerAuth] Token verification failed:", error?.message ?? "no user returned");
        return null;
      }
      console.log("[ServerAuth] Token verification succeeded — user id:", data.user.id, "| email:", data.user.email);
      return data.user;
    } catch (error) {
      console.warn("[ServerAuth] Token verification threw — error:", String(error));
      return null;
    }
  }

  /**
   * Authenticate an incoming request using the Supabase access token sent
   * in the Authorization header, then sync/lookup the local app user row.
   * @example
   * const user = await sdk.authenticateRequest(req);
   */
  async authenticateRequest(req) {
    const authHeader = req.headers.authorization;
    let accessToken;
    if (typeof authHeader === "string" && authHeader.startsWith("Bearer ")) {
      accessToken = authHeader.slice(7);
      
    } else {
      console.warn("[ServerAuth] No Authorization header or not a Bearer token. Header present:", Boolean(authHeader));
    }
    const supaUser = await this.verifySupabaseToken(accessToken);
    if (!supaUser) {
      console.warn("[ServerAuth] Token verification returned no user — throwing ForbiddenError");
      throw ForbiddenError("Invalid or missing session");
    }
    const openId = supaUser.id;
    const email = supaUser.email ?? null;
    const name = supaUser.user_metadata?.full_name || supaUser.user_metadata?.name || (email ? email.split("@")[0] : "User");
    const loginMethod = this.deriveLoginMethod(supaUser.app_metadata);
    const signedInAt = new Date();
    // The Supabase token verified, so this person IS signed in. The local
    // MySQL user row is only needed for history/workspace persistence. If
    // that database is down (e.g. Railway MySQL connection lost), do not
    // throw: throwing here made auth.me return null, so the UI flickered
    // back to "Sign in" one second after a successful login. Return an
    // authenticated fallback user instead; procedures that need the
    // numeric user.id check dbUnavailable and fail with a clear error.
    const fallbackUser = {
      id: null,
      openId,
      email,
      name,
      loginMethod,
      role: "user",
      dbUnavailable: true,
      lastSignedIn: signedInAt
    };
    try {
      console.log("[ServerAuth] Looking up user row by openId:", openId);
      let user = await db.getUserByOpenId(openId);
      if (!user) {
        console.log("[ServerAuth] No user row found for openId:", openId, "— creating row automatically");
        await db.upsertUser({
          openId,
          name,
          email,
          loginMethod,
          lastSignedIn: signedInAt
        });
        user = await db.getUserByOpenId(openId);
        if (!user) {
          console.error("[ServerAuth] Database unavailable: user row could not be created/loaded for openId:", openId, "— returning authenticated fallback user; history/workspace need the database fixed.");
          return fallbackUser;
        }
        console.log("[ServerAuth] User row created successfully for openId:", openId);
      } else {
        console.log("[ServerAuth] User row found for openId:", openId, "| email:", user.email);
        try {
          await db.upsertUser({
            openId: user.openId,
            lastSignedIn: signedInAt
          });
        } catch (error) {
          // A failed lastSignedIn touch must not log the user out.
          console.warn("[ServerAuth] Could not update lastSignedIn (database issue):", error?.message ?? error);
        }
      }
      return user;
    } catch (error) {
      console.error("[ServerAuth] Database unavailable during user lookup/upsert for openId:", openId, "— returning authenticated fallback user; history/workspace need the database fixed. Error:", error?.message ?? error);
      return fallbackUser;
    }
  }
}

export const sdk = new SDKServer();
