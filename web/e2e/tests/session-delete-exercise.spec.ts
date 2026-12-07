// The phone session page: delete one logged exercise without deleting the workout.
import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/test-preview/session-exercises");
  await page.locator("main[data-hydrated]").waitFor();
});

test("asks first, shows progress, then removes only that exercise", async ({ page }) => {
  await page.getByRole("button", { name: "Delete exercise Squat" }).click();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("link", { name: "Progress" })).toHaveCount(2);

  await page.getByRole("button", { name: "Delete exercise Squat" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByRole("button", { name: "Deleting..." })).toBeVisible();
  await expect(page.getByText("Deleted Squat")).toBeVisible();
  await expect(page.getByRole("link", { name: "Progress" })).toHaveCount(1);
  await expect(page.getByText("Bench Press", { exact: true })).toBeVisible();
});

test("a failed delete shows the error and keeps the exercise", async ({ page }) => {
  await page.getByRole("button", { name: "Delete exercise Bench Press" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByText("Firestore said no")).toBeVisible();
  await expect(page.getByRole("link", { name: "Progress" })).toHaveCount(2);
});
