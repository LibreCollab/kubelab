import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { openClusterMap, trackPageErrors } from "./helpers";

test("sandbox switches presets, runs unguided commands, and applies manifests", async ({
  page,
}) => {
  const errors = trackPageErrors(page);
  await page.goto("/");
  await page.getByRole("link", { name: "Sandbox" }).click();
  await expect(page).toHaveURL(/\/sandbox$/);
  await expect(page.getByRole("heading", { name: "Cluster sandbox" })).toBeVisible();

  // Apply the starter manifest from the inline YAML editor
  await page.getByTestId("manifest-apply").click();
  await expect(page.getByTestId("manifest-status")).toContainText("deployment/demo configured");

  // Switch preset to broken-dns and verify reseeding
  await page.getByTestId("sandbox-preset-broken-dns").click();
  await expect(page.getByTestId("manifest-apply")).toContainText("fix-service.yaml");

  // Run an unguided kubectl command with Tab completion
  const terminalOutput = page.locator(".xterm-rows");
  await expect(terminalOutput).toContainText("Kubelab simulated cluster");
  await page.locator(".xterm-screen").click();
  await page.keyboard.type("kubectl get dep");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(terminalOutput).toContainText("kubectl get deployments");

  // Verify ClusterMap works in sandbox
  await openClusterMap(page);
  await page.keyboard.press("Escape");

  expect(errors).toEqual([]);
});

test("sandbox passes accessibility and mobile checks", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/sandbox");
  await expect(page.getByRole("heading", { name: "Cluster sandbox" })).toBeVisible();

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);

  const axe = await new AxeBuilder({ page }).analyze();
  const serious = axe.violations.filter(
    (violation) => violation.impact === "serious" || violation.impact === "critical",
  );
  expect(serious).toEqual([]);
});

test("progress backup exports, restores valid JSON, and rejects invalid JSON", async ({ page }) => {
  await page.goto("/");
  const summary = page.getByTestId("progress-summary");
  await expect(summary).toHaveAttribute("data-completed", "0");

  // Reject malformed JSON without changing progress
  await page.getByTestId("import-progress-input").setInputFiles({
    name: "bad.json",
    mimeType: "application/json",
    buffer: Buffer.from("{broken"),
  });
  await expect(page.getByTestId("backup-status")).toContainText("Invalid JSON file");
  await expect(summary).toHaveAttribute("data-completed", "0");

  // Restore a valid versioned backup and verify XP/completion updates
  const backup = {
    version: 1,
    exportedAt: "2026-11-29T00:00:00.000Z",
    lessons: [
      {
        lessonId: "containers-101",
        status: "completed",
        answers: {},
        xp: 50,
        completedAt: 1700000000000,
        updatedAt: 1700000000000,
      },
    ],
    meta: [{ key: "activityDates", value: ["2026-11-29"] }],
    examAttempts: [],
    labExamAttempts: [],
    reviewCards: [],
    readinessSnapshots: [],
  };
  await page.getByTestId("import-progress-input").setInputFiles({
    name: "backup.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(backup)),
  });
  await expect(page.getByTestId("backup-status")).toContainText("Restored backup (1 lessons)");
  await expect(summary).toHaveAttribute("data-completed", "1");
  await expect(summary).toHaveAttribute("data-xp", "50");

  // Trigger export
  const downloadPromise = page.waitForEvent("download");
  await page.getByTestId("export-progress").click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^kubelab-progress-.*\.json$/);
});

test("kubectl edit opens ManifestEditor with diff, cheatsheet filters, and ClusterMap inspects resources", async ({
  page,
}) => {
  const errors = trackPageErrors(page);
  await page.goto("/sandbox");
  await page.getByTestId("sandbox-preset-broken-dns").click();

  // Run kubectl edit service/api in terminal -> auto-opens service-api.yaml in ManifestEditor
  await page.locator(".xterm-screen").click();
  await page.keyboard.type("kubectl edit service/api");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("manifest-status")).toContainText("Loaded service-api.yaml");

  // Edit textarea and check Diff preview
  const textarea = page.getByTestId("manifest-textarea");
  const original = await textarea.inputValue();
  await textarea.fill(`${original}\n# edited`);
  await page.getByTestId("manifest-diff-toggle").click();
  await expect(page.getByTestId("manifest-diff")).toContainText("# edited");
  await page.getByTestId("manifest-diff-toggle").click();

  // Open cheatsheet and filter
  await page.getByTestId("kubectl-cheatsheet-toggle").click();
  await page.getByTestId("kubectl-cheatsheet-filter").fill("rollout");
  await expect(page.getByTestId("kubectl-cheatsheet")).toContainText("kubectl rollout undo");

  // Open ClusterMap and click a Pod to inspect Describe + Logs
  await openClusterMap(page);
  await page.locator('[data-testid^="cluster-pod-"]').first().click();
  await expect(page.getByTestId("cluster-inspector")).toContainText("kubectl describe pod");
  await page.getByTestId("cluster-inspector").getByRole("button", { name: "Logs" }).click();
  await expect(page.getByTestId("cluster-inspector")).toContainText("kubectl logs");
  await page.keyboard.press("Escape");

  expect(errors).toEqual([]);
});

test("theme toggle switches to light theme, persists across reload, and passes axe", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const themeColor = page.locator('meta[name="theme-color"]');
  await expect(themeColor).toHaveAttribute("content", "#111113");

  const toggle = page.getByTestId("theme-toggle");
  await toggle.click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(themeColor).toHaveAttribute("content", "#faf9f6");

  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(themeColor).toHaveAttribute("content", "#faf9f6");

  const axeLight = await new AxeBuilder({ page }).analyze();
  const seriousLight = axeLight.violations.filter(
    (violation) => violation.impact === "serious" || violation.impact === "critical",
  );
  expect(seriousLight).toEqual([]);

  await toggle.click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(themeColor).toHaveAttribute("content", "#111113");

  const axeDark = await new AxeBuilder({ page }).analyze();
  const seriousDark = axeDark.violations.filter(
    (violation) => violation.impact === "serious" || violation.impact === "critical",
  );
  expect(seriousDark).toEqual([]);
});
