// "Final Set AMRAP" in the exercise editor makes only the last set AMRAP: the other sets keep the
// rep range. It used to save the whole exercise as to-failure, so every set showed AMRAP.
import { expect, test } from "@playwright/test";

test("Final Set AMRAP keeps the rep range and flags only the last set", async ({ page }) => {
  await page.goto("/test-preview/exercise-editor");
  await page.locator("main[data-hydrated]").waitFor();
  const editor = page.getByRole("dialog", { name: "Edit Exercise" });
  await editor.getByRole("switch", { name: "Final Set AMRAP" }).click();
  await expect(editor.getByRole("switch", { name: "Final Set AMRAP" })).toHaveAttribute("aria-checked", "true");
  await editor.getByRole("button", { name: "Save" }).click();
  const saved = JSON.parse(await page.getByTestId("saved-occurrence").textContent() ?? "{}");
  expect(saved.repMax).toEqual({ type: "count", value: 8 });
  expect(saved.lastSetAmrap).toBe(true);
});
