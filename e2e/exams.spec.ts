import { expect, test } from "@playwright/test";
import { trackPageErrors } from "./helpers";

test("roadmap exposes core units and certification tracks", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { name: "Core roadmap" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Certification tracks" })).toBeVisible();
  await expect(page.getByRole("article", { name: /Unit 12:/ })).toBeVisible();
  await expect(page.getByRole("article", { name: "KCNA certification track" })).toBeVisible();
});

test("hands-on certification lab starts and reviews tasks", async ({ page }) => {
  const pageErrors = trackPageErrors(page);
  await page.goto("/lab-exam/cka");

  await expect(page.getByRole("heading", { name: "CKA lab" })).toBeVisible();
  await expect(page.getByText("15 tasks", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Start lab" }).click();
  await expect(page.getByRole("button", { name: /^Task 1 / })).toBeVisible();
  await expect(page.getByText("Page 1 of 3")).toBeVisible();
  await expect(page.locator(".xterm-screen")).toBeVisible();
  await page.getByRole("button", { name: "Next page" }).click();
  await expect(page.getByText("Page 2 of 3")).toBeVisible();
  await page.getByRole("button", { name: "Next page" }).click();
  await expect(page.getByText("Page 3 of 3")).toBeVisible();
  await page.getByRole("button", { name: "Submit lab exam" }).click();
  await expect(page.getByText("Not passed")).toBeVisible();
  await expect(page.getByText("Review ready")).toBeVisible();
  await expect(page.getByText("0%")).toBeVisible();
  await expect(page.locator("[data-correct]").first()).toBeVisible();
  await page.getByRole("link", { name: "Practice missed questions" }).click();
  await expect(page.getByText("CKA hands-on")).toBeVisible();

  await page.goto("/certification/cka");
  await expect(page.getByText("Readiness trend")).toBeVisible();
  await expect(page.getByText("Trend starts after your next session")).toBeVisible();
  expect(pageErrors).toEqual([]);
});

test("certification roadmaps map domains and readiness", async ({ page }) => {
  const pageErrors = trackPageErrors(page);
  await page.goto("/certification/kcna");

  await expect(page.getByRole("heading", { name: "KCNA" })).toBeVisible();
  await expect(page.getByText("Readiness", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Kubernetes fundamentals" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Start knowledge exam →" })).toBeVisible();

  await page.goto("/certification/cka");
  await expect(page.getByRole("heading", { name: "CKA" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Workloads and scheduling" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Start hands-on exam →" })).toBeVisible();
  expect(pageErrors).toEqual([]);
});

test("hands-on-only exam routes to the lab runner", async ({ page }) => {
  const pageErrors = trackPageErrors(page);
  await page.goto("/exam/cka");

  await expect(page.getByRole("heading", { name: "CKA" })).toBeVisible();
  await expect(page.getByText("Hands-on only")).toBeVisible();
  await page.getByRole("link", { name: "Start hands-on exam" }).click();
  await expect(page.getByRole("heading", { name: "CKA lab" })).toBeVisible();
  expect(pageErrors).toEqual([]);
});

test("certification mock exam starts, submits, and reviews", async ({ page }) => {
  const pageErrors = trackPageErrors(page);
  await page.goto("/exam/kcna");

  await expect(page.getByRole("heading", { name: "KCNA" })).toBeVisible();
  await expect(page.getByText("60 questions", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Start exam" }).click();
  await expect(page.getByText("Answered 0 / 60")).toBeVisible();
  await expect(page.getByText(/Page 1 of 6/)).toBeVisible();
  await page.getByRole("button", { name: "Next page" }).click();
  await expect(page.getByText(/Page 2 of 6/)).toBeVisible();
  await page.getByRole("button", { name: "Previous" }).click();
  await expect(page.getByText(/Page 1 of 6/)).toBeVisible();
  for (let pageNumber = 1; pageNumber < 6; pageNumber += 1) {
    await page.getByRole("button", { name: "Next page" }).click();
  }
  await expect(page.getByText(/Page 6 of 6/)).toBeVisible();
  await page.getByRole("button", { name: "Submit exam" }).click();
  await expect(page.getByText("Not passed")).toBeVisible();
  await expect(page.getByText(/Page 1 of 6/)).toBeVisible();
  await expect(page.getByText("0/60 correct")).toBeVisible();
  await expect(page.getByRole("link", { name: "Practice missed questions" })).toBeVisible();
  await page.getByRole("link", { name: "Practice missed questions" }).click();
  await expect(page.getByRole("heading", { name: "Practice queue" })).toBeVisible();
  await expect(page.getByText("60 due")).toBeVisible();
  expect(pageErrors).toEqual([]);
});

test("practice queue renders when empty", async ({ page }) => {
  const pageErrors = trackPageErrors(page);
  await page.goto("/practice");
  await expect(page.getByRole("heading", { name: "Practice queue" })).toBeVisible();
  await expect(page.getByText("Nothing due right now")).toBeVisible();
  expect(pageErrors).toEqual([]);
});
