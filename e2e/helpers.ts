import { expect, type Page } from "@playwright/test";

export function trackPageErrors(page: Page): Error[] {
  const errors: Error[] = [];
  page.on("pageerror", (error) => {
    errors.push(error);
  });
  return errors;
}

export async function openClusterMap(page: Page): Promise<void> {
  await page.getByTestId("cluster-status").click();
  await expect(page.getByTestId("cluster-map")).toBeVisible();
}
