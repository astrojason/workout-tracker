// A machine is broken (swap the exercise) or in use (do it later), mid-workout.

import { test, expect, type Page } from "@playwright/test";

async function logSet(page: Page) {
    await page.getByRole("button", { name: /complete set/i }).click();
    await page.getByRole("button", { name: /save/i }).click();
}
const openSwap = (page: Page) => page.getByRole("button", { name: "Swap / Do Later" }).last().click();
const heading = (page: Page, name: string) => page.getByRole("heading", { name, exact: true });

test.describe("Swap or put off an exercise mid-workout", () => {
    test.beforeEach(async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto("/test-preview/swap-exercise");
        await expect(heading(page, "Machine Chest Press")).toBeVisible();
    });

    test("suggests exercises for the same muscles first, but not on the same machine", async ({ page }) => {
        await openSwap(page);
        const similar = page.getByRole("region", { name: "Same muscles" }).getByRole("button");
        await expect(similar).toHaveText([/Dumbbell Bench Press/, /Cable Fly/]);
        const others = page.getByRole("region", { name: "Everything else" });
        await expect(others.getByRole("button", { name: /Incline Chest Press/ })).toContainText("Same machine");
        await expect(others.getByRole("button", { name: /Seated Row/ })).toContainText("Already in today's workout");

        await page.getByLabel("Search exercises").fill("goblet");
        await expect(page.getByRole("region").getByRole("button")).toHaveText([/Goblet Squat/]);
    });

    test("swapping part-way starts the new exercise from set 1 at its own weight, then carries on", async ({ page }) => {
        await logSet(page);
        await openSwap(page); // from the rest screen
        await page.getByRole("button", { name: /Dumbbell Bench Press/ }).click();
        await expect(page.getByText("Dumbbell Bench Press - Set 1 of 3")).toBeVisible();
        await page.getByRole("button", { name: /skip rest/i }).click();

        await expect(heading(page, "Dumbbell Bench Press")).toBeVisible();
        await expect(page.getByText("Set 1 of 3")).toBeVisible();
        await expect(page.getByText(/50 lb/).first()).toBeVisible();
        await expect(page.getByRole("button", { name: /Another set of/ })).toHaveCount(0);

        for (let i = 0; i < 3; i++) {
            await logSet(page);
            const skip = page.getByRole("button", { name: /skip rest/i });
            if (i < 2) await skip.click();
        }
        await expect(heading(page, "Seated Row")).toBeVisible();
    });

    test("do later puts it after the next exercise and resumes at the set you were on", async ({ page }) => {
        await logSet(page);
        await page.getByRole("button", { name: /skip rest/i }).click();
        await openSwap(page);
        await page.getByRole("button", { name: /Do It Later/ }).click();
        await expect(heading(page, "Seated Row")).toBeVisible();
        await expect(page.getByText("Set 1 of 3")).toBeVisible();

        for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Skip", exact: true }).click();
        await expect(heading(page, "Machine Chest Press")).toBeVisible();
        await expect(page.getByText("Set 2 of 3")).toBeVisible();

        for (let i = 0; i < 2; i++) await page.getByRole("button", { name: "Skip", exact: true }).click();
        await expect(heading(page, "Curl")).toBeVisible();
        await openSwap(page);
        await expect(page.getByRole("button", { name: /Do It Later/ })).toHaveCount(0); // nothing left to do first
    });
});
