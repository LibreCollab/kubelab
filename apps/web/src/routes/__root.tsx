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
        <Link to="/" className="brand">
          <span className="brand-mark" aria-hidden="true">
            K
          </span>
          <span>Kubelab</span>
        </Link>
        <nav className="site-nav" aria-label="Main">
          <span className="header-stat" title="Total XP">
            {xp} XP
          </span>
          <span className="header-stat" title="Current streak">
            {streak}d streak
          </span>
          <Link to="/" activeProps={{ className: "is-active" }}>
            Roadmap
          </Link>
          <Link to="/practice" activeProps={{ className: "is-active" }}>
            Practice
          </Link>
          <Link to="/sandbox" activeProps={{ className: "is-active" }}>
            Sandbox
          </Link>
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
          <span className="badge badge-muted">pre-alpha</span>
        </nav>
      </header>
      <main id="main" className="site-main">
        <Outlet />
      </main>
      <footer className="site-footer">
        <span>Built by LibreCollab</span>
        <span>Apache-2.0</span>
      </footer>
    </div>
  );
}
