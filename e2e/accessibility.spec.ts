import { readdirSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("every lesson has no serious accessibility violations", async ({ page }) => {
  test.setTimeout(180_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const lessonIds = readdirSync("packages/content/lessons")
    .filter((file) => file.endsWith(".yaml"))
    .map((file) => file.slice(0, -".yaml".length));

  for (const lessonId of lessonIds) {
    await page.goto(`/lesson/${lessonId}`);
    await page.waitForTimeout(100);
    const results = await new AxeBuilder({ page }).analyze();
    const serious = results.violations.filter(
      (violation) => violation.impact === "serious" || violation.impact === "critical",
    );
    expect(serious, `${lessonId}: ${serious.map((violation) => violation.id).join(", ")}`).toEqual(
      [],
    );
  }
});

test("running knowledge exam passes accessibility and mobile checks", async ({ page }) => {
  await page.goto("/exam/kcna");
  await page.getByRole("button", { name: "Start exam" }).click();
  await expect(page.getByText("Answered 0 / 60")).toBeVisible();
  const results = await new AxeBuilder({ page }).analyze();
  const serious = results.violations.filter(
    (violation) => violation.impact === "serious" || violation.impact === "critical",
  );
  expect(serious, serious.map((violation) => violation.id).join(", ")).toEqual([]);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    ),
  ).toBe(false);
});

test("running lab exam passes accessibility and mobile checks", async ({ page }) => {
  await page.goto("/lab-exam/cka");
  await page.getByRole("button", { name: "Start lab" }).click();
  await expect(page.getByRole("button", { name: /Task 1 / }).first()).toBeVisible();
  const results = await new AxeBuilder({ page }).analyze();
  const serious = results.violations.filter(
    (violation) => violation.impact === "serious" || violation.impact === "critical",
  );
  expect(serious, serious.map((violation) => violation.id).join(", ")).toEqual([]);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    ),
  ).toBe(false);
});

test("knowledge review passes accessibility and mobile checks", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/exam/kcna");
  await page.getByRole("button", { name: "Start exam" }).click();
  for (let index = 0; index < 5; index += 1) {
    await page.getByRole("button", { name: "Next page" }).click();
  }
  await page.getByRole("button", { name: "Submit exam" }).click();
  await expect(page.getByText("Not passed")).toBeVisible();
  const results = await new AxeBuilder({ page }).analyze();
  const serious = results.violations.filter(
    (violation) => violation.impact === "serious" || violation.impact === "critical",
  );
  expect(serious, serious.map((violation) => violation.id).join(", ")).toEqual([]);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    ),
  ).toBe(false);
});

test("lab review passes accessibility and mobile checks", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/lab-exam/cka");
  await page.getByRole("button", { name: "Start lab" }).click();
  for (let index = 0; index < 2; index += 1) {
    await page.getByRole("button", { name: "Next page" }).click();
  }
  await page.getByRole("button", { name: "Submit lab exam" }).click();
  await expect(page.getByText("Not passed")).toBeVisible();
  const results = await new AxeBuilder({ page }).analyze();
  const serious = results.violations.filter(
    (violation) => violation.impact === "serious" || violation.impact === "critical",
  );
  expect(serious, serious.map((violation) => violation.id).join(", ")).toEqual([]);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    ),
  ).toBe(false);
});

test("populated practice and roadmap states pass accessibility checks", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/exam/kcna");
  await page.getByRole("button", { name: "Start exam" }).click();
  for (let index = 0; index < 5; index += 1) {
    await page.getByRole("button", { name: "Next page" }).click();
  }
  await page.getByRole("button", { name: "Submit exam" }).click();
  await expect(page.getByText("Not passed")).toBeVisible();

  for (const route of ["/practice", "/certification/kcna"]) {
    await page.goto(route);
    await page.waitForTimeout(100);
    const results = await new AxeBuilder({ page }).analyze();
    const serious = results.violations.filter(
      (violation) => violation.impact === "serious" || violation.impact === "critical",
    );
    expect(serious, `${route}: ${serious.map((violation) => violation.id).join(", ")}`).toEqual([]);
    await page.setViewportSize({ width: 390, height: 844 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      ),
      route,
    ).toBe(false);
  }
});

test("cluster change scene passes accessibility and mobile checks", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/lesson/deployments-101");
  await page.locator(".xterm-screen").click();
  await page.keyboard.type("kubectl create deployment web --image=nginx --replicas=1");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Change applied")).toBeVisible();
  const results = await new AxeBuilder({ page }).analyze();
  const serious = results.violations.filter(
    (violation) => violation.impact === "serious" || violation.impact === "critical",
  );
  expect(serious, serious.map((violation) => violation.id).join(", ")).toEqual([]);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    ),
  ).toBe(false);
});

test("key pages have no serious accessibility violations", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const route of [
    "/",
    "/lesson/containers-101",
    "/exam/kcna",
    "/lab-exam/cka",
    "/certification/kcna",
  ]) {
    await page.goto(route);
    await page.waitForTimeout(200);
    const results = await new AxeBuilder({ page }).analyze();
    const serious = results.violations.filter(
      (violation) => violation.impact === "serious" || violation.impact === "critical",
    );
    expect(serious, `${route}: ${serious.map((violation) => violation.id).join(", ")}`).toEqual([]);
  }
});
