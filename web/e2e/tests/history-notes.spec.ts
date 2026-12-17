// A set's note lives behind an icon button (a different icon when there is one) and opens in a
// dialog, so the history table fits without scrolling sideways.
import { expect, test, type Page } from "@playwright/test";

test.describe("history: set notes", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto("/test-preview/history-workspace");
    await page.locator("main[data-hydrated]").waitFor();
  });

  const dialog = (page: Page) => page.getByRole("dialog", { name: "Note" });
  const addButton = (page: Page) => page.getByRole("button", { name: "Add note, Back Squat set 1" });
  const editButton = (page: Page) => page.getByRole("button", { name: "Edit note, Back Squat set 1" });

  test("adding a note in the dialog changes the icon and is saved", async ({ page }) => {
    await expect(addButton(page).locator("svg")).toHaveAttribute("data-icon", "note-empty");
    await addButton(page).click();
    await dialog(page).getByRole("textbox").fill("Belt on");
    await dialog(page).getByRole("button", { name: "Done" }).click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(editButton(page).locator("svg")).toHaveAttribute("data-icon", "note");
    await expect(page.getByText("1 unsaved change")).toBeVisible();
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("✓ Saved")).toBeVisible();
    await editButton(page).click();
    await expect(dialog(page).getByRole("textbox")).toHaveValue("Belt on");
  });

  test("closing an untouched note closes straight away", async ({ page }) => {
    await addButton(page).click();
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toHaveCount(0);
    await expect(page.getByText("unsaved change")).toHaveCount(0);
  });

  test("cancelling typed text asks first", async ({ page }) => {
    await addButton(page).click();
    await dialog(page).getByRole("textbox").fill("Belt on");
    await dialog(page).getByRole("button", { name: "Cancel" }).click();
    await page.getByRole("button", { name: "Keep editing" }).click();
    await expect(dialog(page).getByRole("textbox")).toHaveValue("Belt on");
    await dialog(page).getByRole("button", { name: "Cancel" }).click();
    await page.getByRole("button", { name: "Discard", exact: true }).click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(addButton(page)).toBeVisible();
  });

  test("on a phone the dialog's buttons are above the bottom nav", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await addButton(page).click();
    await dialog(page).getByRole("textbox").fill("Belt on");
    await dialog(page).getByRole("button", { name: "Done" }).click({ timeout: 5000 });
    await expect(editButton(page)).toBeVisible();
  });

  for (const width of [1440, 1280, 1024]) {
    test(`the sets table doesn't scroll sideways at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      const overflow = () => page.getByRole("region", { name: "Selected session" }).locator("table")
        .evaluate((t) => t.parentElement!.scrollWidth - t.parentElement!.clientWidth);
      await expect.poll(overflow).toBeLessThanOrEqual(0);
    });
  }
});
