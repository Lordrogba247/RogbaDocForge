import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { useAuth } from "@/_core/hooks/useAuth";
import { startLogin } from "./const";
import { Button } from "@/components/ui/button";
import { ThemeProvider, useTheme } from "./contexts/ThemeContext";
import Home from "./pages/Home";
import History from "./pages/History";
import SignIn from "./pages/SignIn";
import { getInitials } from "@shared/initials.js";
import { useEffect } from "react";
import { toast } from "sonner";
import { friendlyAuthError, parseAuthCallbackError } from "@shared/authErrors.js";
function Navbar() {
  const {
    theme,
    toggleTheme,
    switchable
  } = useTheme();
  const { isAuthenticated, loading, user, logout, signingOut } = useAuth();
  return <nav className="fixed top-0 left-0 right-0 z-50 border-b border-border/50 bg-background/80 backdrop-blur-xl">
      <div className="container flex items-center justify-between h-16">
        <a href="/" className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-primary flex items-center justify-center">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="text-primary-foreground">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
              <line x1="16" y1="13" x2="8" y2="13" />
              <line x1="16" y1="17" x2="8" y2="17" />
              <polyline points="10 9 9 9 8 9" />
            </svg>
          </div>
          <span className="font-display text-xl font-bold tracking-tight text-foreground">
            RogbaDox
          </span>
          <span className="hidden sm:inline text-[11px] font-medium text-muted-foreground border border-border rounded-full px-2 py-0.5">
            by Aderogba
          </span>
        </a>
        <div className="flex items-center gap-1 sm:gap-3">
          <a href="#how-it-works" className="hidden md:inline text-sm font-medium text-muted-foreground hover:text-foreground transition-colors px-3 py-2 rounded-md hover:bg-accent/50">
            How it works
          </a>
          <a href="#features" className="hidden md:inline text-sm font-medium text-muted-foreground hover:text-foreground transition-colors px-3 py-2 rounded-md hover:bg-accent/50">
            Features
          </a>
          <a href="/history" className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors px-3 py-2 rounded-md hover:bg-accent/50">
            My docs
          </a>
          {!loading && !isAuthenticated && <Button onClick={startLogin} size="sm" className="h-9 rounded-lg px-4 font-semibold shadow-sm">
              Sign in
            </Button>}
          {!loading && isAuthenticated && <>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold tracking-wide text-primary-foreground" role="img" title={user?.name || user?.email || "Signed in"} aria-label={`Signed in as ${user?.name || user?.email || "user"}`}>
                {getInitials(user)}
              </span>
              <Button onClick={() => logout().catch(() => {})} disabled={signingOut} variant="outline" size="sm" className="h-9 rounded-lg px-3 font-semibold">
                {signingOut ? "Signing out..." : "Sign out"}
              </Button>
            </>}
          {switchable && toggleTheme && <button onClick={toggleTheme} className="w-9 h-9 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-accent/50 transition-all" aria-label="Toggle theme">
              {theme === "dark" ? <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="5" />
                  <line x1="12" y1="1" x2="12" y2="3" />
                  <line x1="12" y1="21" x2="12" y2="23" />
                  <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
                  <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
                  <line x1="1" y1="12" x2="3" y2="12" />
                  <line x1="21" y1="12" x2="23" y2="12" />
                  <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
                  <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
                </svg> : <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
                </svg>}
            </button>}
        </div>
      </div>
    </nav>;
}
function Router() {
  return <Switch>
      <Route path={"/"} component={Home} />
      <Route path={"/history"} component={History} />
      <Route path={"/signin"} component={SignIn} />
      <Route path={"/404"} component={NotFound} />
      <Route component={NotFound} />
    </Switch>;
}
function App() {
  // Google sign-in errors used to land on "/" and vanish silently.
  // Show them and send the user to the sign-in page to retry.
  useEffect(() => {
    const authError = parseAuthCallbackError(window.location.href);
    if (!authError) return;
    // On /signin the page itself shows the error inline; elsewhere
    // a toast is enough (redirecting would lose it).
    if (window.location.pathname !== "/signin") {
      toast.error(friendlyAuthError(authError, window.location.origin));
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, []);
  return <ErrorBoundary>
      <ThemeProvider defaultTheme="light" switchable>
        <TooltipProvider>
          <Toaster />
          <Navbar />
          <main className="pt-16">
            <Router />
          </main>
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>;
}
export default App;