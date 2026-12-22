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
  isSupabaseConfigured ? supabaseAnonKey : "placeholder-anon-key"
);
