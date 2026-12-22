import { startLogin } from "@/const";
import { supabase } from "@/lib/supabaseClient";
import { trpc } from "@/lib/trpc";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { applyAuthEvent, applyGetSessionResult, resolveAuthUser } from "@shared/authState.js";
export function useAuth(options) {
  // Login is started via startLogin() in the effect below, which just
  // navigates to the /signin page (Supabase Auth handles the rest).
  const {
    redirectOnUnauthenticated = false,
    redirectPath
  } = options ?? {};
  const utils = trpc.useUtils();
  const queryClient = useQueryClient();
  const meQuery = trpc.auth.me.useQuery(undefined, {
    retry: false,
    refetchOnWindowFocus: false
  });
  // Track the Supabase session directly as well. auth.me depends on the
  // server database user row; if that database is down, auth.me can come
  // back null even though the user just signed in successfully, which
  // made the Sign in button flicker back after one second. A live
  // Supabase session means signed in, regardless of auth.me.
  const [sessionUser, setSessionUser] = useState(null);
  const [sessionChecked, setSessionChecked] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const signingOutRef = useRef(false);
  useEffect(() => {
    let mounted = true;
    const toSessionUser = (user) => user ? {
      id: null,
      openId: user.id,
      email: user.email ?? null,
      name: user.user_metadata?.full_name || user.user_metadata?.name || (user.email ? user.email.split("@")[0] : "User"),
      loginMethod: user.app_metadata?.provider || "email",
      role: "user",
      dbUnavailable: true,
      sessionOnly: true
    } : null;
    // Count auth events so a getSession() that started before
    // SIGNED_IN cannot overwrite it with a stale null when it
    // resolves afterwards (the Google sign-in flicker).
    let authEventCount = 0;
    const eventsAtCall = authEventCount;
    supabase.auth.getSession()
      .then(({ data }) => {
        if (!mounted) return;
        const sessionUser = toSessionUser(data.session?.user ?? null);
        setSessionUser(current =>
          applyGetSessionResult(current, sessionUser, authEventCount !== eventsAtCall)
        );
        setSessionChecked(true);
      })
      .catch(() => { if (mounted) setSessionChecked(true); });
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      authEventCount += 1;
      const eventUser = toSessionUser(session?.user ?? null);
      setSessionUser(current => applyAuthEvent(current, event, eventUser));
      setSessionChecked(true);
      if (event === "SIGNED_OUT") {
        // A delayed sign-out from a previous session can land just
        // after a fresh Google sign-in. Verify shortly after: if a
        // session actually exists now, restore it instead of
        // stranding the user on the Sign in button.
        setTimeout(() => {
          supabase.auth.getSession().then(({ data }) => {
            if (!mounted) return;
            const recovered = toSessionUser(data.session?.user ?? null);
            if (recovered) {
              setSessionUser(recovered);
              utils.auth.me.invalidate();
            }
          }).catch(() => {});
        }, 400);
      }
      if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") {
        // Defer the refetch out of this callback. Invalidating here
        // immediately refetches auth.me, whose request headers call
        // supabase.auth.getSession() — and calling Supabase auth
        // methods from inside onAuthStateChange can stall on the
        // client's internal lock, which made sign-out appear to need
        // a second attempt. A zero-delay timeout runs after the
        // callback (and the lock) has finished.
        setTimeout(() => utils.auth.me.invalidate(), 0);
      }
    });
    return () => { mounted = false; listener?.subscription?.unsubscribe(); };
  }, [utils]);
  const logoutMutation = trpc.auth.logout.useMutation();
  const logout = useCallback(async () => {
    // One sign-out at a time; extra clicks while it runs do nothing.
    if (signingOutRef.current) return;
    signingOutRef.current = true;
    setSigningOut(true);
    // Update the UI immediately, before any network call, so the first
    // click visibly works.
    setSessionUser(null);
    utils.auth.me.setData(undefined, null);
    try {
      // Clear the local Supabase session FIRST, with local scope so it
      // does not depend on a network round-trip to Supabase. The old
      // order (server logout, then global signOut) meant a slow or
      // failed request left the browser session alive and the user
      // still appeared signed in until they clicked again.
      const { error } = await supabase.auth.signOut({ scope: "local" });
      if (error) throw error;
    } catch {
      // Last resort: remove the persisted session tokens ourselves so
      // a reload cannot resurrect the signed-in state.
      try {
        for (const key of Object.keys(localStorage)) {
          if (/^sb-.*-auth-token/.test(key)) localStorage.removeItem(key);
        }
      } catch {}
    }
    try {
      sessionStorage.removeItem("manus-cookie");
      localStorage.removeItem("manus-runtime-user-info");
    } catch {}
    // Drop every cached query (history, profile, ...) so the next
    // person signing in on this browser never sees the previous
    // user's data, then pin auth.me to signed-out.
    queryClient.clear();
    utils.auth.me.setData(undefined, null);
    setSessionUser(null);
    // Best-effort server cookie cleanup; never block sign-out on it.
    try {
      await Promise.race([
        logoutMutation.mutateAsync(),
        new Promise(resolve => setTimeout(resolve, 3000))
      ]);
    } catch {}
    utils.auth.me.setData(undefined, null);
    setSigningOut(false);
    signingOutRef.current = false;
    // Leave account-only pages; stay put elsewhere so an unsaved
    // document in the editor is not lost by signing out.
    if (typeof window !== "undefined" && window.location.pathname === "/history") {
      window.location.href = "/";
    }
  }, [logoutMutation, queryClient, utils]);
  const state = useMemo(() => {
    const user = resolveAuthUser(meQuery.data, sessionUser, signingOut);
    return {
      user,
      // Stay in loading until the Supabase session check settles, so the
      // navbar does not flash Sign in before knowing the session state.
      // Signing out is not "loading": the signed-out UI shows at once.
      loading: !sessionChecked || (meQuery.isLoading && !sessionUser && !signingOut),
      error: meQuery.error ?? null,
      isAuthenticated: Boolean(user),
      signingOut
    };
  }, [meQuery.data, meQuery.error, meQuery.isLoading, sessionUser, sessionChecked, signingOut]);
  // Persist user info to localStorage (side effect, not during render).
  useEffect(() => {
    try {
      if (state.user) {
        localStorage.setItem("manus-runtime-user-info", JSON.stringify(state.user));
      } else {
        localStorage.removeItem("manus-runtime-user-info");
      }
    } catch {}
  }, [state.user]);
  useEffect(() => {
    if (!redirectOnUnauthenticated) return;
    if (meQuery.isLoading || signingOut) return;
    if (state.user) return;
    if (typeof window === "undefined") return;
    if (redirectPath && window.location.pathname === redirectPath) return;

    // Navigate at this moment only, not during render.
    if (redirectPath) {
      window.location.href = redirectPath;
    } else {
      startLogin();
    }
  }, [redirectOnUnauthenticated, redirectPath, signingOut, meQuery.isLoading, state.user]);
  return {
    ...state,
    refresh: () => meQuery.refetch(),
    logout
  };
}
