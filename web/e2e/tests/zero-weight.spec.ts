// A weighted exercise can't be set or logged at 0 lbs.
import { test, expect } from "@playwright/test";
import { landminePressWorkout } from "../fixtures/workout-fixtures";

const open = (weight: number) => async ({ page }: { page: import("@playwright/test").Page }) => {
    await page.addInitScript(({ workout, weight }) => {
        localStorage.setItem("activeWorkout", JSON.stringify({
            workout, resolvedWeights: { "exercise-1": weight }, currentExerciseIndex: 0, currentSetNumber: 1,
            completedSets: [], isResting: false, restTimeRemaining: 0, startTime: new Date().toISOString(), prsAchieved: [],
        }));
    }, { workout: landminePressWorkout, weight });
    await page.goto("/");
};

test.describe("no zero weights", () => {
    test.beforeEach(open(50));

    test("the weight editor stops at the bar and won't save 0", async ({ page }) => {
        await page.getByRole("button", { name: /edit weight/i }).click();
        const input = page.getByLabel("Weight (lbs)");
        await page.getByRole("button", { name: "-", exact: true }).click();
        await page.getByRole("button", { name: "-", exact: true }).click();
        await expect(input).toHaveValue("45");
        await input.fill("0");
        await expect(page.getByText("Enter a weight above 0")).toBeVisible();
        await expect(page.getByRole("button", { name: "Save" })).toBeDisabled();
    });

    test("a set can't be logged at 0", async ({ page }) => {
        await page.getByRole("button", { name: /complete set/i }).click();
        await page.getByLabel("Weight (lbs)").fill("0");
        await expect(page.getByText("Enter a weight above 0")).toBeVisible();
        await expect(page.getByRole("button", { name: "Save" })).toBeDisabled();
    });
});

test("the Spud pulley's weight editor stops at the lightest plate", async ({ page }) => {
    const pulley = { ...landminePressWorkout, exercises: landminePressWorkout.exercises.map((e) => ({ ...e, name: "Pulley Pushdown", equipmentType: "pulley" })) };
    await page.addInitScript((workout) => {
        localStorage.setItem("activeWorkout", JSON.stringify({
            workout, resolvedWeights: { "exercise-1": 5 }, currentExerciseIndex: 0, currentSetNumber: 1,
            completedSets: [], isResting: false, restTimeRemaining: 0, startTime: new Date().toISOString(), prsAchieved: [],
        }));
    }, pulley);
    await page.goto("/");
    await page.getByRole("button", { name: /edit weight/i }).click();
    await page.getByRole("button", { name: "-", exact: true }).click();
    await page.getByRole("button", { name: "-", exact: true }).click();
    await expect(page.getByLabel("Weight (lbs)")).toHaveValue("0.5"); // the default lightest plate owned
});

test.describe("a session already at 0", () => {
    test.beforeEach(open(0));

    test("still lets you set the weight", async ({ page }) => {
        await page.getByRole("button", { name: /edit weight/i }).click();
        await page.getByLabel("Weight (lbs)").fill("65");
        await page.getByRole("button", { name: "Save" }).click();
        await expect(page.getByText("65").first()).toBeVisible();
    });
});
