import { createClient } from "@supabase/supabase-js";

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL || "").trim();
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || "").trim();

// A real Supabase project URL looks like https://<ref>.supabase.co
// The placeholder from .env.example must not count as configured.
export const isSupabaseConfigured =
  /^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/i.test(supabaseUrl) &&
  supabaseAnonKey.length > 20 &&
  !supabaseAnonKey.includes("your-");

if (!isSupabaseConfigured) {
  console.error(
    "[Supabase] Missing or placeholder VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY. " +
      "Sign-in is disabled until they are set (see .env.example). " +
      "On your host (Render/Vercel) add them as environment variables and redeploy, " +
      "because Vite bakes VITE_ values in at build time."
  );
}

// IMPORTANT: createClient(undefined, undefined) throws "supabaseUrl is required"
// at import time, which used to crash the whole app (blank page / dead login
// button) whenever the env vars were missing. Fall back to a harmless
// placeholder client so the app still loads and the sign-in page can explain
// the problem instead of dying silently.
export const supabase = createClient(
  isSupabaseConfigured ? supabaseUrl : "https://placeholder.supabase.co",
  isSupabaseConfigured ? supabaseAnonKey : "placeholder-anon-key",
  {
    auth: {
      // Spell these out instead of relying on defaults: the session
      // must persist across reloads, refresh itself, and be picked up
      // from the URL when Google sign-in redirects back with tokens
      // (or an error) in the hash. If detectSessionInUrl were off,
      // Google sign-in would return to the app still signed out.
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true
    }
  }
);

// Cached access token for API request headers. Every tRPC request used
// to call supabase.auth.getSession(), and with several useAuth
// instances plus batch requests those concurrent calls could race
// token refresh (refresh-token rotation) right after OAuth sign-in,
// occasionally dropping the session. One listener keeps this cache
// current; headers read it synchronously.
let cachedAccessToken = null;
let tokenCacheReady = null;
if (isSupabaseConfigured) {
  tokenCacheReady = supabase.auth.getSession()
    .then(({ data }) => { cachedAccessToken = data.session?.access_token ?? null; })
    .catch(() => {});
  supabase.auth.onAuthStateChange((_event, session) => {
    cachedAccessToken = session?.access_token ?? null;
  });
}

export async function getAccessToken() {
  if (!isSupabaseConfigured) return null;
  if (cachedAccessToken) return cachedAccessToken;
  // First requests after page load / OAuth return may arrive before
  // the cache fills; wait for the initial session load once.
  if (tokenCacheReady) {
    try { await tokenCacheReady; } catch {}
    if (cachedAccessToken) return cachedAccessToken;
  }
  const { data } = await supabase.auth.getSession();
  cachedAccessToken = data.session?.access_token ?? null;
  return cachedAccessToken;
}
