// One app at every width: each screen reflows to fit a phone, and nothing is desktop-only.
import { expect, test } from "@playwright/test";

const PHONE = { width: 390, height: 844 };
const previews = [
  "overview", "programs-manager", "library-index", "exercise-report", "exercise-editor-panel", "equipment-workspace",
  "body-report", "settings-desktop", "history-workspace", "session-exercises", "gym-machines", "warmup-rules", "bottom-nav",
];

for (const preview of previews) {
  test(`${preview} fits a phone without sideways page scrolling`, async ({ page }) => {
    await page.setViewportSize(PHONE);
    const response = await page.goto(`/test-preview/${preview}`);
    test.skip(response?.status() === 404, "no such preview");
    await page.waitForLoadState("networkidle");
    // main/body can be wider than the screen even when the document clips it.
    const widest = await page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth));
    expect(widest).toBeLessThanOrEqual(PHONE.width);
  });
}

for (const [old, now] of [["/settings/exercises?edit=arc", "/exercises"], ["/settings/equipment", "/equipment"], ["/settings/machines", "/equipment"]]) {
  test(`${old} goes to ${now}`, async ({ page }) => {
    await page.goto(old);
    expect(new URL(page.url()).pathname).toBe(now);
  });
}
