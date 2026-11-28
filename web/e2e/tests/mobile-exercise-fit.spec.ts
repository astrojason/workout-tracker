// On a small phone the whole in-exercise screen fits without scrolling: the exercise, its plates,
// notes, what's up next, and the Complete Set button.
import { test, expect } from "@playwright/test";
import type { ResolvedWorkout } from "@/lib/types";
import { landminePress, meadowsRow } from "../fixtures/workout-fixtures";

const workout: ResolvedWorkout = {
  id: "fit_1_monday", programId: "fit", programName: "Reacher Build", week: 1, dayOfWeek: "Monday",
  exercises: [
    { ...landminePress, name: "Barbell Bench Press", equipmentType: "barbell_45", id: "exercise-1", order: 1, currentWeight: 185, notes: "Pause on the chest, drive feet into the floor" },
    { ...meadowsRow, id: "exercise-2", order: 2 },
  ],
  isChecklist: false,
};

test.use({ viewport: { width: 375, height: 667 } });

test("the exercise screen fits a 375×667 phone without scrolling", async ({ page }) => {
  await page.addInitScript((w) => {
    localStorage.setItem("activeWorkout", JSON.stringify({
      workout: w, resolvedWeights: { "exercise-1": 185, "exercise-2": 90 }, currentExerciseIndex: 0, currentSetNumber: 3,
      completedSets: [], isResting: false, restTimeRemaining: 0, startTime: new Date().toISOString(), prsAchieved: [],
    }));
  }, workout);
  await page.goto("/");
  await expect(page.getByText("Set 3 of 3")).toBeVisible();
  await expect(page.getByRole("group", { name: "Plate loading instructions" })).toBeInViewport({ ratio: 1 });
  await expect(page.getByText("Pause on the chest")).toBeInViewport({ ratio: 1 });
  await expect(page.getByText("Up Next")).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: "Complete Set" })).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: "End Workout" })).toBeInViewport({ ratio: 1 });
  const scrolls = await page.evaluate(() => document.scrollingElement!.scrollHeight > window.innerHeight + 1);
  expect(scrolls).toBe(false);
});
