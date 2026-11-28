import { test, expect } from "@playwright/test";
import { pullUpWorkout } from "../fixtures/workout-fixtures";

// Full Chromium supports notifications; the default headless shell does not.
test.use({ channel: "chromium" });

test("opt in from Settings and deliver a notification through the real service worker", async ({ page, context, baseURL }) => {
  await context.grantPermissions(["notifications"], { origin: baseURL });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/test-preview/settings-desktop");
  await page.locator("main[data-hydrated]").waitFor();
  const toggle = page.getByRole("switch", { name: "Rest notifications" });
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await expect(page.getByText("✓ Rest notifications on")).toBeVisible();

  await page.addInitScript((workout) => {
    localStorage.setItem("activeWorkout", JSON.stringify({
      workout,
      resolvedWeights: {},
      currentExerciseIndex: 0,
      currentSetNumber: 2,
      completedSets: [],
      isResting: true,
      restTimeRemaining: 60,
      startTime: new Date().toISOString(),
      prsAchieved: [],
    }));
    localStorage.setItem("activeWorkoutRestEnd", new Date(Date.now() + 60000).toISOString());
  }, pullUpWorkout);
  await page.clock.install();
  await page.goto("/");
  // The rest screen no longer carries the switch or the explanation.
  await expect(page.getByRole("button", { name: "Skip Rest" })).toBeVisible();
  await expect(page.getByRole("switch", { name: "Rest notifications" })).toHaveCount(0);
  await expect(page.getByText(/Keep the app open for rest alerts|Rest alerts are delivered/)).toHaveCount(0);
  await page.clock.fastForward(61000);
  await expect(page.getByRole("button", { name: "Skip Rest" })).not.toBeVisible();
  await expect.poll(() => page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    const notifications = await registration.getNotifications({ tag: "workout-rest-complete" });
    return notifications.map((notification) => notification.title);
  })).toEqual(["Rest complete"]);
});
