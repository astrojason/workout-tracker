// The phone session page: the same editor as desktop History, stacked to fit.
import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/test-preview/session-exercises");
  await page.locator("main[data-hydrated]").waitFor();
});

test("asks first, shows progress, then removes only that exercise", async ({ page }) => {
  await page.getByRole("button", { name: "Delete exercise Squat" }).click();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("button", { name: /^Delete exercise / })).toHaveCount(2);

  await page.getByRole("button", { name: "Delete exercise Squat" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByRole("button", { name: "Deleting..." })).toBeVisible();
  await expect(page.getByText("Deleted Squat")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Delete exercise / })).toHaveCount(1);
  await expect(page.getByRole("link", { name: "Bench Press" })).toBeVisible();
});

test("a failed delete shows the error and keeps the exercise", async ({ page }) => {
  await page.getByRole("button", { name: "Delete exercise Bench Press" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByText("Firestore said no")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Delete exercise / })).toHaveCount(2);
});

test("a logged set's difficulty can be changed on a phone", async ({ page }) => {
  await page.getByLabel("Rating, Squat set 1").selectOption("hard");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("✓ Saved")).toBeVisible();
  await expect(page.getByText("Saved rating: hard")).toBeVisible();
});

test("every field fits the phone screen without sideways scrolling", async ({ page }) => {
  for (const field of ["Weight", "Reps", "Rating", "Status", "Add note"]) {
    const box = await page.getByLabel(`${field}, Squat set 1`).boundingBox();
    expect(box!.x + box!.width).toBeLessThanOrEqual(390);
  }
});

test("leaving with unsaved edits asks first", async ({ page }) => {
  await page.getByLabel("Rating, Squat set 1").selectOption("easy");
  await page.getByRole("link", { name: "Squat" }).click();
  await expect(page.getByRole("heading", { name: "Discard changes" })).toBeVisible();
  await page.getByRole("button", { name: "Keep editing" }).click();
  await expect(page.getByLabel("Rating, Squat set 1")).toHaveValue("easy");
});
