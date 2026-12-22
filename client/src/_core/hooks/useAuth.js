import { startLogin } from "@/const";
import { supabase } from "@/lib/supabaseClient";
import { trpc } from "@/lib/trpc";
import { TRPCClientError } from "@trpc/client";
import { useCallback, useEffect, useMemo, useState } from "react";
export function useAuth(options) {
  // Login is started via startLogin() in the effect below, which just
  // navigates to the /signin page (Supabase Auth handles the rest).
  const {
    redirectOnUnauthenticated = false,
    redirectPath
  } = options ?? {};
  const utils = trpc.useUtils();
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
    supabase.auth.getSession()
      .then(({ data }) => {
        if (!mounted) return;
        setSessionUser(toSessionUser(data.session?.user ?? null));
        setSessionChecked(true);
      })
      .catch(() => { if (mounted) setSessionChecked(true); });
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      setSessionUser(toSessionUser(session?.user ?? null));
      setSessionChecked(true);
      if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") {
        utils.auth.me.invalidate();
      }
    });
    return () => { mounted = false; listener?.subscription?.unsubscribe(); };
  }, [utils]);
  const logoutMutation = trpc.auth.logout.useMutation({
    onSuccess: () => {
      utils.auth.me.setData(undefined, null);
    }
  });
  const logout = useCallback(async () => {
    try {
      await logoutMutation.mutateAsync();
    } catch (error) {
      if (error instanceof TRPCClientError && error.data?.code === "UNAUTHORIZED") {
        return;
      }
      throw error;
    } finally {
      // Clear the actual Supabase session — without this, the browser
      // would keep sending a still-valid access token and the user would
      // appear signed in again on the next request.
      try {
        await supabase.auth.signOut();
      } catch {}
      // Clear the legacy Preview auto-login mirror too, in case it's still set.
      try {
        sessionStorage.removeItem("manus-cookie");
      } catch {}
      setSessionUser(null);
      utils.auth.me.setData(undefined, null);
      await utils.auth.me.invalidate();
    }
  }, [logoutMutation, utils]);
  const state = useMemo(() => {
    const user = meQuery.data ?? sessionUser ?? null;
    return {
      user,
      // Stay in loading until the Supabase session check settles, so the
      // navbar does not flash Sign in before knowing the session state.
      loading: logoutMutation.isPending || !sessionChecked || (meQuery.isLoading && !sessionUser),
      error: meQuery.error ?? logoutMutation.error ?? null,
      isAuthenticated: Boolean(user)
    };
  }, [meQuery.data, meQuery.error, meQuery.isLoading, logoutMutation.error, logoutMutation.isPending, sessionUser, sessionChecked]);
  // Persist user info to localStorage (side effect, not during render).
  useEffect(() => {
    try {
      localStorage.setItem("manus-runtime-user-info", JSON.stringify(state.user));
    } catch {}
  }, [state.user]);
  // Log auth state changes for debugging.
  useEffect(() => {
    console.log("[Auth] State changed:", {
      isAuthenticated: state.isAuthenticated,
      user: state.user?.email ?? null,
      loading: state.loading,
      error: state.error?.message ?? null
    });
  }, [state.isAuthenticated, state.user, state.loading, state.error]);
  useEffect(() => {
    if (!redirectOnUnauthenticated) return;
    if (meQuery.isLoading || logoutMutation.isPending) return;
    if (state.user) return;
    if (typeof window === "undefined") return;
    if (redirectPath && window.location.pathname === redirectPath) return;

    // Navigate at this moment only, not during render.
    if (redirectPath) {
      window.location.href = redirectPath;
    } else {
      startLogin();
    }
  }, [redirectOnUnauthenticated, redirectPath, logoutMutation.isPending, meQuery.isLoading, state.user]);
  return {
    ...state,
    refresh: () => meQuery.refetch(),
    logout
  };
}