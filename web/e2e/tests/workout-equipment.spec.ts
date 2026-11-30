// Editing equipment in the middle of a workout: the sheet opens over the workout, and saving
// re-fits the rest of the workout to the new equipment.
import { expect, test } from "@playwright/test";

test.describe("equipment during a workout", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/test-preview/workout-equipment");
    await expect(page.getByRole("heading", { name: "KB Swing" })).toBeVisible();
    await expect(page.getByText("Kettlebell: 53 lbs")).toBeVisible();
  });

  test("opens the equipment sheet over the workout and closes back to it", async ({ page }) => {
    await page.getByRole("button", { name: "Equipment", exact: true }).click();
    const sheet = page.getByRole("dialog", { name: "Equipment" });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByLabel("Equipment for KB Swing")).toBeVisible();
    await expect(sheet.getByRole("heading", { name: "Gym machines" })).toBeVisible();
    await sheet.getByRole("button", { name: "Close equipment" }).click();
    await expect(sheet).not.toBeVisible();
    await expect(page.getByRole("heading", { name: "KB Swing" })).toBeVisible();
  });

  test("removing a kettlebell re-fits the remaining sets", async ({ page }) => {
    await page.getByRole("button", { name: "Equipment", exact: true }).click();
    const sheet = page.getByRole("dialog", { name: "Equipment" });
    await sheet.getByRole("button", { name: "53 lb", exact: true }).click();
    await sheet.getByRole("button", { name: "Save equipment" }).click();
    await expect(sheet.getByText("Saved — the rest of the workout uses it")).toBeVisible();
    await sheet.getByRole("button", { name: "Close equipment" }).click();
    await expect(page.getByText("Kettlebell: 44 lbs")).toBeVisible();
  });

  test("switching the exercise's equipment for this workout", async ({ page }) => {
    await page.getByRole("button", { name: "Equipment", exact: true }).click();
    const sheet = page.getByRole("dialog", { name: "Equipment" });
    await sheet.getByLabel("Equipment for KB Swing").selectOption("type:powerblock");
    await sheet.getByRole("radio", { name: "Just this workout" }).check();
    await sheet.getByRole("button", { name: "Use for KB Swing" }).click();
    await expect(sheet.getByText(/KB Swing now uses PowerBlock .* for this workout/)).toBeVisible();
    await sheet.getByRole("button", { name: "Close equipment" }).click();
    await expect(page.getByText("PowerBlock: 50 lbs")).toBeVisible();
  });
});

test.describe("equipment in a custom workout", () => {
  test("opens your equipment and gym machines, without an exercise switcher", async ({ page }) => {
    await page.goto("/test-preview/custom-workout");
    await page.getByRole("button", { name: "Equipment", exact: true }).click();
    const sheet = page.getByRole("dialog", { name: "Equipment" });
    await expect(sheet.getByText("Kettlebells")).toBeVisible();
    await expect(sheet.getByRole("heading", { name: "Gym machines" })).toBeVisible();
    await expect(sheet.getByLabel(/^Equipment for/)).toHaveCount(0);
    await sheet.getByRole("button", { name: "Close equipment" }).click();
    await expect(page.getByRole("heading", { name: "Custom Workout" })).toBeVisible();
  });
});
