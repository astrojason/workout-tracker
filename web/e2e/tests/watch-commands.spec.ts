// Commands from the Apple Watch reach the web app through the iOS app's WebView, which calls
// window.__nativeCommand. Simulated here with a fake ReactNativeWebView bridge.
import { expect, test, type Page } from "@playwright/test";
import { powerblockCurlWorkout } from "../fixtures/workout-fixtures";

type Sent = { type: string; payload: { set: number; restEndsAt: number | null } | null };

async function openWorkout(page: Page, state: { currentSetNumber: number; resting: boolean }) {
  await page.addInitScript(({ workout, state }) => {
    const w = window as unknown as { __sent: unknown[]; ReactNativeWebView: unknown };
    w.__sent = [];
    w.ReactNativeWebView = { postMessage: (m: string) => w.__sent.push(JSON.parse(m)) };
    localStorage.setItem("activeWorkout", JSON.stringify({
      workout, resolvedWeights: { "exercise-1": 25 }, currentExerciseIndex: 0, currentSetNumber: state.currentSetNumber, completedSets: [],
      isResting: state.resting, restTimeRemaining: state.resting ? 60 : 0, startTime: new Date().toISOString(), prsAchieved: [],
    }));
    if (state.resting) localStorage.setItem("activeWorkoutRestEnd", new Date(Date.now() + 60000).toISOString());
  }, { workout: powerblockCurlWorkout, state });
  await page.goto("/");
}

const sent = (page: Page) => page.evaluate(() => (window as unknown as { __sent: Sent[] }).__sent.filter((m) => m.type === "workoutState"));
const command = (page: Page, name: string) => page.evaluate((n) => (window as unknown as { __nativeCommand: (c: string) => void }).__nativeCommand(n), name);

test("skipRest from the watch ends the rest", async ({ page }) => {
  await openWorkout(page, { currentSetNumber: 2, resting: true });
  await expect(page.getByRole("button", { name: "Skip Rest" })).toBeVisible();
  await command(page, "skipRest");
  await expect(page.getByRole("button", { name: "Skip Rest" })).toBeHidden();
  await expect.poll(async () => (await sent(page)).at(-1)?.payload?.restEndsAt).toBeNull();
});

test("addRest from the watch moves the rest end later and tells the phone and watch", async ({ page }) => {
  await openWorkout(page, { currentSetNumber: 2, resting: true });
  await expect.poll(async () => (await sent(page)).at(-1)?.payload?.restEndsAt ?? null).not.toBeNull();
  const before = (await sent(page)).at(-1)!.payload!.restEndsAt!;
  await command(page, "addRest");
  await expect.poll(async () => (await sent(page)).at(-1)!.payload!.restEndsAt!).toBeGreaterThan(before + 25000);
});

test("completeSet from the watch logs the planned set and starts the rest", async ({ page }) => {
  await openWorkout(page, { currentSetNumber: 1, resting: false });
  await expect(page.getByRole("button", { name: "Complete Set" })).toBeVisible();
  await command(page, "completeSet");
  await expect(page.getByRole("button", { name: "Skip Rest" })).toBeVisible();
  await expect.poll(async () => (await sent(page)).at(-1)?.payload?.set).toBe(2);
});

test("an unknown watch command shows its error instead of being ignored", async ({ page }) => {
  await openWorkout(page, { currentSetNumber: 1, resting: false });
  await command(page, "bogus");
  await expect(page.getByText(/Unknown watch command: bogus/)).toBeVisible();
});

test("completeSet while resting shows the error on the phone", async ({ page }) => {
  await openWorkout(page, { currentSetNumber: 2, resting: true });
  await command(page, "completeSet");
  await expect(page.getByText(/Can.t log a set while resting/)).toBeVisible();
});
