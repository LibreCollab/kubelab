import { Link, Outlet } from "@tanstack/react-router";
import { useState } from "react";

import { useProgress } from "../lib/progress-context";
import { applyTheme, readStoredTheme, type ThemeMode } from "../lib/theme";

export function RootLayout() {
  const { xp, streak } = useProgress();
  const [theme, setTheme] = useState<ThemeMode>(() => readStoredTheme());

  const handleToggleTheme = () => {
    const next: ThemeMode = theme === "dark" ? "light" : "dark";
    applyTheme(next);
    setTheme(next);
  };

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="site-header">
        <div className="site-header-inner">
          <Link to="/" className="brand">
            <span className="brand-mark" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" aria-hidden="true">
                <polygon
                  points="12,2.5 20.23,7.25 20.23,16.75 12,21.5 3.77,16.75 3.77,7.25"
                  stroke="var(--color-accent)"
                  strokeWidth="1.65"
                  strokeLinejoin="round"
                />
                <path
                  d="M12 2.5V12M20.23 16.75L12 12M3.77 16.75L12 12"
                  stroke="var(--color-accent)"
                  strokeWidth="1.35"
                  strokeOpacity="0.65"
                  strokeLinecap="round"
                />
                <circle cx="12" cy="12" r="2.5" fill="var(--color-accent)" />
              </svg>
            </span>
            <span className="brand-name">Kubelab</span>
            <span className="brand-sub">Interactive Kubernetes Lab</span>
          </Link>
          <nav className="site-nav" aria-label="Main">
            <Link to="/" activeProps={{ className: "is-active" }}>
              Roadmap
            </Link>
            <Link to="/practice" activeProps={{ className: "is-active" }}>
              Practice
            </Link>
            <Link to="/sandbox" activeProps={{ className: "is-active" }}>
              Sandbox
            </Link>
            <span className="header-stat" title="Total XP">
              {xp} XP
            </span>
            <span className="header-stat" title="Current streak">
              {streak}d streak
            </span>
            <button
              type="button"
              className="theme-toggle"
              data-testid="theme-toggle"
              aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
              aria-pressed={theme === "light"}
              onClick={handleToggleTheme}
            >
              {theme === "dark" ? "Light" : "Dark"}
            </button>
          </nav>
        </div>
      </header>
      <main id="main" className="site-main">
        <Outlet />
      </main>
      <footer className="site-footer">
        <span>LibreCollab · Kubelab</span>
        <span>Browser simulator · Apache-2.0</span>
      </footer>
    </div>
  );
}
