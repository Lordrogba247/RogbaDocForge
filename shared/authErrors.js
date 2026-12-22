// Pure helpers for Supabase Auth callback errors and friendly messages.
//
// When Google sign-in fails at Supabase (provider not enabled, redirect
// URL not allowlisted, user cancelled), Supabase sends the browser back
// with the failure in the URL, e.g.
//   /signin#error=server_error&error_code=...&error_description=...
// Nothing used to read that, so the user just landed back on the page
// still signed out with no explanation. These helpers parse it and turn
// it into a message that says what to fix.

/** Where OAuth should return to: the sign-in page, so errors are shown
 *  there and a successful session is detected and forwarded home. */
export function oauthRedirectUrl(origin) {
  return `${String(origin || "").replace(/\/+$/, "")}/signin`;
}

/** Exact Redirect URL patterns to allowlist in the Supabase dashboard
 *  for a given origin (localhost and 127.0.0.1 are different origins,
 *  so both are listed when running locally). */
export function requiredRedirectUrls(origin) {
  const base = String(origin || "").replace(/\/+$/, "");
  const urls = [`${base}/**`];
  if (/^http:\/\/localhost(:\d+)?$/.test(base)) {
    urls.push(base.replace("localhost", "127.0.0.1") + "/**");
  } else if (/^http:\/\/127\.0\.0\.1(:\d+)?$/.test(base)) {
    urls.push(base.replace("127.0.0.1", "localhost") + "/**");
  }
  return urls;
}

/**
 * Parse an auth error out of a callback URL (hash or query string).
 * Returns { code, description } or null when there is no error
 * (a successful implicit-flow callback carries access_token instead).
 */
export function parseAuthCallbackError(href) {
  if (!href) return null;
  let url;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  const fromParams = params => {
    const error = params.get("error");
    const code = params.get("error_code");
    const description = params.get("error_description");
    if (!error && !code && !description) return null;
    return {
      code: code || error || "auth_error",
      description: (description || error || "").replace(/\+/g, " ").trim()
    };
  };
  // Implicit flow puts errors in the hash; PKCE puts them in the query.
  const hashParams = new URLSearchParams(url.hash.replace(/^#/, ""));
  return fromParams(hashParams) || fromParams(url.searchParams);
}

/**
 * Turn a raw Supabase/OAuth error into a message a person can act on.
 * `origin` is window.location.origin, used to name the exact redirect
 * URL that must be allowlisted when that is the problem.
 */
export function friendlyAuthError(raw, origin) {
  const text = String(raw?.description || raw?.message || raw || "").trim();
  const lower = text.toLowerCase();
  const redirects = origin ? requiredRedirectUrls(origin).join("  and  ") : "";

  if (lower.includes("provider is not enabled") || lower.includes("unsupported provider")) {
    return (
      "Google sign-in is not enabled for this app yet. In the Supabase dashboard go to " +
      "Authentication > Sign In / Providers > Google, turn it on, and save the Google " +
      "Client ID and Client Secret. Email sign-in still works meanwhile."
    );
  }
  if (
    lower.includes("redirect") &&
    (lower.includes("not allowed") || lower.includes("invalid") || lower.includes("mismatch"))
  ) {
    return (
      "Google sign-in was blocked because this address is not on the allowed redirect list. " +
      `In the Supabase dashboard go to Authentication > URL Configuration and add: ${redirects}`
    );
  }
  if (lower.includes("access_denied") || lower.includes("user cancelled") || lower.includes("canceled")) {
    return "Google sign-in was cancelled. Try again and choose an account to continue.";
  }
  if (lower.includes("invalid login credentials")) {
    return "That email and password do not match an account. Check them, or sign up if you are new.";
  }
  if (lower.includes("email not confirmed")) {
    return "Please confirm your email first. Open the confirmation link we sent you, then sign in.";
  }
  if (lower.includes("failed to fetch") || lower.includes("network")) {
    return "Could not reach the sign-in service. Check your internet connection and try again.";
  }
  return text || "Sign-in failed. Please try again.";
}
