import { useEffect, useRef, useState } from "react";
import { supabase, isSupabaseConfigured } from "@/lib/supabaseClient";
import {
  friendlyAuthError,
  oauthRedirectUrl,
  parseAuthCallbackError
} from "@shared/authErrors.js";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { Loader2, Mail, Lock, Eye, EyeOff, AlertTriangle, FileText } from "lucide-react";

export default function SignIn() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState("signIn"); // "signIn" | "signUp"
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [callbackError, setCallbackError] = useState("");
  const googleStartedRef = useRef(false);

  // Handle returning from Google (or an email confirmation link):
  // failures arrive in the URL hash/query and used to be ignored, so
  // the user landed here still signed out with no explanation. Show
  // what went wrong and how to fix it. A success arrives with a
  // session already detected from the URL: forward straight home.
  useEffect(() => {
    const authError = parseAuthCallbackError(window.location.href);
    if (authError) {
      const message = friendlyAuthError(authError, window.location.origin);
      setCallbackError(message);
      toast.error(message);
      // Clean the error out of the address bar so a refresh or a
      // shared link does not replay it.
      window.history.replaceState(null, "", window.location.pathname);
      return;
    }
    if (!isSupabaseConfigured) return;
    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (mounted && data.session) {
        toast.success("Signed in!");
        window.location.href = "/";
      }
    }).catch(() => {});
    return () => { mounted = false; };
  }, []);

  const handleEmailAuth = async e => {
    e.preventDefault();
    if (!email || !password) {
      toast.error("Please enter both email and password.");
      return;
    }
    setLoading(true);
    try {
      if (mode === "signIn") {
        const { data, error } = await supabase.auth.signInWithPassword({
          email,
          password
        });
        if (error) throw error;
        // Verify a session was actually created. Supabase may return
        // error: null but session: null when email confirmation is required.
        if (!data?.session) {
          toast.error(
            "Sign in completed but no session was created. Please check your email to confirm your account, then try again."
          );
          return;
        }
        // Double-check the session is persisted in storage before redirecting.
        const { data: sessionData } = await supabase.auth.getSession();
        if (!sessionData?.session) {
          toast.error("Session could not be persisted. Please try again.");
          return;
        }
        toast.success("Signed in!");
        // Full reload so every part of the app picks up the new session.
        window.location.href = "/";
      } else {
        const { data, error } = await supabase.auth.signUp({
          email,
          password
        });
        if (error) throw error;
        if (data.session) {
          toast.success("Account created!");
          window.location.href = "/";
        } else {
          toast.success("Check your email to confirm your account, then sign in.");
          setMode("signIn");
        }
      }
    } catch (err) {
      toast.error(friendlyAuthError(err, window.location.origin));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleAuth = async () => {
    // Guard against double-clicks starting two OAuth round-trips.
    if (googleStartedRef.current) return;
    googleStartedRef.current = true;
    setGoogleLoading(true);
    setCallbackError("");
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          // Return to /signin (not the bare origin) so this page can
          // detect the new session and forward home, or read the
          // error Supabase puts in the URL and explain it. This exact
          // address must be allowlisted in Supabase under
          // Authentication > URL Configuration > Redirect URLs, e.g.
          // http://localhost:3000/** for local development.
          redirectTo: oauthRedirectUrl(window.location.origin),
          queryParams: {
            // Always show Google's account chooser, so signing out
            // and back in with a different account actually works
            // instead of silently reusing the previous one.
            prompt: "select_account"
          }
        }
      });
      if (error) throw error;
      // Browser will redirect to Google, then back here — no further code runs.
    } catch (err) {
      const message = friendlyAuthError(err, window.location.origin);
      setCallbackError(message);
      toast.error(message);
      setGoogleLoading(false);
      googleStartedRef.current = false;
    }
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center px-4 py-10 bg-gradient-to-br from-primary/10 via-background to-accent/20">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <h1 className="font-display text-3xl font-bold tracking-tight text-foreground mb-2">
            {mode === "signIn" ? "Welcome back to RogbaDox" : "Join RogbaDox, it is free"}
          </h1>
          <p className="text-sm text-muted-foreground">
            {mode === "signIn"
              ? "Sign in so every document you make is saved to your history."
              : "Create a free account and your documents will be saved to your history automatically."}
          </p>
        </div>

        {callbackError && (
          <div role="alert" className="mb-5 flex gap-3 rounded-2xl border border-red-300 bg-red-50 p-4 text-sm text-red-900 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <p>{callbackError}</p>
          </div>
        )}
        {!isSupabaseConfigured && (
          <div role="alert" className="mb-5 flex gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <p>
              Sign-in is not configured on this deployment yet. Add
              <strong> VITE_SUPABASE_URL</strong> and <strong>VITE_SUPABASE_ANON_KEY</strong> to
              the environment variables, then redeploy. You can still use the converter without an account.
            </p>
          </div>
        )}
        <div className="bg-card/95 backdrop-blur border border-border rounded-3xl shadow-xl shadow-primary/10 p-6 sm:p-8 space-y-5">
          <Button
            type="button"
            variant="outline"
            className="w-full h-11 gap-2"
            onClick={handleGoogleAuth}
            disabled={googleLoading || !isSupabaseConfigured}
          >
            {googleLoading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <svg width="18" height="18" viewBox="0 0 24 24">
                <path
                  fill="#4285F4"
                  d="M23.52 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.47a5.53 5.53 0 0 1-2.4 3.63v3h3.88c2.27-2.09 3.57-5.17 3.57-8.82z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.96-1.07 7.95-2.91l-3.88-3c-1.08.72-2.45 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.96H1.26v3.11A11.99 11.99 0 0 0 12 24z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.27 14.28A7.2 7.2 0 0 1 4.89 12c0-.79.14-1.56.38-2.28V6.61H1.26A11.99 11.99 0 0 0 0 12c0 1.94.46 3.77 1.26 5.39l4.01-3.11z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.69 1.26 6.61l4.01 3.11C6.22 6.86 8.87 4.75 12 4.75z"
                />
              </svg>
            )}
            Continue with Google
          </Button>

          <div className="flex items-center gap-3">
            <div className="h-px flex-1 bg-border" />
            <span className="text-xs text-muted-foreground uppercase tracking-wider">or</span>
            <div className="h-px flex-1 bg-border" />
          </div>

          <form onSubmit={handleEmailAuth} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="signin-email" className="text-sm font-medium text-foreground flex items-center gap-2">
                <Mail className="w-4 h-4 text-muted-foreground" />
                Email
              </label>
              <Input
                id="signin-email"
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
                required
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="signin-password" className="text-sm font-medium text-foreground flex items-center gap-2">
                <Lock className="w-4 h-4 text-muted-foreground" />
                Password
              </label>
              <div className="relative">
                <Input
                  id="signin-password"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="Your password"
                  autoComplete={mode === "signIn" ? "current-password" : "new-password"}
                  minLength={6}
                  required
                  className="pr-11"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(v => !v)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-muted-foreground hover:text-foreground hover:bg-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <Button type="submit" className="w-full h-11 text-base font-semibold shadow-md shadow-primary/20" disabled={loading || !isSupabaseConfigured}>
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : mode === "signIn" ? (
                "Sign In"
              ) : (
                "Create Account"
              )}
            </Button>
          </form>

          <p className="text-center text-sm text-muted-foreground">
            {mode === "signIn" ? "Don't have an account?" : "Already have an account?"}{" "}
            <button
              type="button"
              onClick={() => setMode(mode === "signIn" ? "signUp" : "signIn")}
              className="text-primary font-medium hover:underline"
            >
              {mode === "signIn" ? "Sign up" : "Sign in"}
            </button>
          </p>
        </div>

        <div className="text-center mt-6">
          <a href="/" className="text-sm text-muted-foreground hover:text-foreground transition-colors">
            &larr; Back to home
          </a>
        </div>
      </div>
    </div>
  );
}
