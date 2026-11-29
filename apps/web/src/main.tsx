import "@kubelab/ui/tokens.css";
import "@kubelab/ui/reset.css";
import "./styles/app.css";

import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { ProgressProvider } from "./lib/progress-context";
import { applyTheme, readStoredTheme } from "./lib/theme";
import { router } from "./router";

applyTheme(readStoredTheme());

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  });
}

const rootElement = document.getElementById("root");

if (rootElement === null) {
  throw new Error("Root element not found");
}

createRoot(rootElement).render(
  <StrictMode>
    <ProgressProvider>
      <RouterProvider router={router} />
    </ProgressProvider>
  </StrictMode>,
);
