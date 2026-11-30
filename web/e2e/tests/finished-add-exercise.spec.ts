// Adding an exercise on the Workout complete screen: its sets join the summary, and an exercise
// in the program shows the weight it progressed to from the last set's rating.
import { expect, test } from "@playwright/test";

test.describe("add an exercise after finishing a workout", () => {
  test("logs the exercise and shows its next weight", async ({ page }) => {
    await page.goto("/test-preview/finished-add-exercise");
    await expect(page.getByRole("heading", { name: "Workout Complete!" })).toBeVisible();

    await page.getByRole("button", { name: "Add exercise" }).click();
    const form = page.getByRole("form", { name: "Add exercise" });
    await form.getByLabel("Exercise").fill("DB Curl");
    await form.getByLabel("Weight, set 1").fill("30");
    await form.getByLabel("Reps, set 1").fill("10");
    await expect(form.getByRole("radio", { name: "Normal" })).toBeChecked();
    await form.getByRole("button", { name: "Save exercise" }).click();

    await expect(page.getByRole("status")).toContainText("Added DB Curl (1 set)");
    await expect(page.getByText("DB Curl: 35 lb next time")).toBeVisible();
    await expect(page.getByTestId("summary")).toContainText("DB Curl");
  });

  test("an exercise that isn't in the program is just logged", async ({ page }) => {
    await page.goto("/test-preview/finished-add-exercise");
    await page.getByRole("button", { name: "Add exercise" }).click();
    const form = page.getByRole("form", { name: "Add exercise" });
    await form.getByLabel("Exercise").fill("Farmer Carry");
    await form.getByLabel("Weight, set 1").fill("50");
    await form.getByLabel("Reps, set 1").fill("1");
    await form.getByRole("button", { name: "Save exercise" }).click();
    await expect(page.getByRole("status")).toContainText("Added Farmer Carry (1 set)");
    await expect(page.getByText(/next time/)).toHaveCount(0);
    await expect(page.getByTestId("summary")).toContainText("Farmer Carry");
  });
});
