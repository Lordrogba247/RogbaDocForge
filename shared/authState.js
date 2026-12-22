// Race-proof session state for useAuth.
//
// Symptom this fixes: Google sign-in completes, the app shows the
// signed-in avatar, then about a second later the Sign in button
// reappears. That flip happens when a stale "no session" result
// overwrites a live session:
//   - INITIAL_SESSION resolving with null after SIGNED_IN already set
//     the user (its session load can fail/race during OAuth return),
//   - the mount-time getSession() promise resolving null after
//     SIGNED_IN arrived,
//   - auth.me refetching to null while a Supabase session exists.
// Only an explicit SIGNED_OUT may clear a known session user.

/**
 * Apply an onAuthStateChange event to the current session user.
 * `eventUser` is the user from the event's session, or null.
 */
export function applyAuthEvent(currentUser, event, eventUser) {
  if (event === "SIGNED_OUT") return null;
  if (eventUser) return eventUser;
  // INITIAL_SESSION / TOKEN_REFRESHED / etc. with no session must not
  // clear a user we already know about; they can be stale snapshots
  // from before the OAuth session was saved.
  return currentUser ?? null;
}

/**
 * Apply a getSession() result. `eventArrivedSinceCall` is true when an
 * auth event landed while getSession() was in flight, meaning its
 * result may predate that event and must not overwrite it.
 */
export function applyGetSessionResult(currentUser, sessionUser, eventArrivedSinceCall) {
  if (sessionUser) return sessionUser;
  if (eventArrivedSinceCall) return currentUser ?? null;
  return null;
}

/**
 * The user the UI should treat as signed in. auth.me returning null
 * (server could not verify, database down, token header raced) never
 * overrides a live Supabase session.
 */
export function resolveAuthUser(meData, sessionUser, signingOut) {
  if (signingOut) return null;
  return meData ?? sessionUser ?? null;
}
