import { expect, test } from "@playwright/test";
import { trackPageErrors } from "./helpers";

test("roadmap lesson lists align at the top", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");

  const offsets = await page.locator("article").evaluateAll((cards) => {
    return cards.slice(0, 4).map((card) => {
      const list = card.querySelector('[data-testid^="unit-lessons-"]');
      if (list === null) {
        return Number.NaN;
      }
      return list.getBoundingClientRect().top - card.getBoundingClientRect().top;
    });
  });

  expect(Math.max(...offsets) - Math.min(...offsets)).toBeLessThan(2);
});

test("progress persists and unlocks the next lesson", async ({ page }) => {
  const pageErrors = trackPageErrors(page);
  await page.goto("/");

  const summary = page.getByTestId("progress-summary");
  await expect(summary).toHaveAttribute("data-completed", "0");
  await expect(page.locator('[data-lesson-id="images-101"]')).toHaveAttribute(
    "data-state",
    "locked",
  );

  await page.getByRole("link", { name: "Start the first lesson", exact: true }).click();
  await page.locator(".xterm-screen").click();
  await page.keyboard.type("kubectl run web --image=nginx --labels=app=web");
  await page.keyboard.press("Enter");
  await page.keyboard.type("kubectl get pod web");
  await page.keyboard.press("Enter");
  await page.getByLabel("An image is the template; a container is a running instance").check();

  await expect(page.getByText("Lesson complete")).toBeVisible();
  await page.reload();
  await expect(
    page.getByLabel("An image is the template; a container is a running instance"),
  ).toBeChecked();
  await expect(page.getByText("Lesson complete")).toBeVisible();

  await page.goto("/");
  await expect(summary).toHaveAttribute("data-completed", "1");
  await expect(summary).toHaveAttribute("data-xp", "10");
  await expect(summary).toHaveAttribute("data-streak", "1");
  await expect(page.locator('[data-lesson-id="images-101"]')).toHaveAttribute(
    "data-state",
    "current",
  );

  page.once("dialog", (dialog) => void dialog.accept());
  await page.getByRole("button", { name: "Reset progress" }).click();
  await expect(summary).toHaveAttribute("data-completed", "0");
  expect(pageErrors).toEqual([]);
});

test("brand mark returns to the roadmap", async ({ page }) => {
  await page.goto("/lesson/containers-101");
  await page.getByRole("link", { name: /Kubelab/ }).click();
  await expect(page).toHaveURL(/\/$/);
});

test("landing page navigates into the first lesson", async ({ page }) => {
  const pageErrors = trackPageErrors(page);

  await page.goto("/");

  await expect(
    page.getByRole("heading", { name: "Learn Kubernetes by running it." }),
  ).toBeVisible();

  await page.getByRole("link", { name: "Start the first lesson", exact: true }).click();

  await expect(page).toHaveURL(/\/lesson\/containers-101$/);
  await expect(page.getByRole("heading", { name: "Containers, images, and Pods" })).toBeVisible();
  expect(pageErrors).toEqual([]);
});

test("landing page fits a mobile viewport", async ({ page }) => {
  const pageErrors = trackPageErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");

  await expect(
    page.getByRole("link", { name: "Start the first lesson", exact: true }),
  ).toBeVisible();

  const overflows = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(overflows).toBe(false);
  expect(pageErrors).toEqual([]);
});

test("API health check is reachable through the dev proxy", async ({ request }) => {
  const response = await request.get("/api/healthz");
  expect(response.ok()).toBe(true);
  expect(await response.json()).toMatchObject({ status: "ok", service: "kubelab-api" });
});
