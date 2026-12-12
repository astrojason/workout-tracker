// On a phone the bottom bar keeps Home, History and Settings; Programs, Exercises, Body and
// Equipment live in Settings. On desktop the top bar still has every tab.
import { expect, test } from "@playwright/test";

const MOVED = ["Programs", "Exercises", "Body", "Equipment"];

test("phone footer has only Home, History and Settings", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/history");
  const nav = page.getByRole("navigation");
  for (const name of ["Home", "History", "Settings"]) await expect(nav.getByRole("link", { name })).toBeVisible();
  for (const name of MOVED) await expect(nav.getByRole("link", { name })).toBeHidden();
});

test("Settings links to the pages that left the footer", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/test-preview/settings-desktop");
  await page.locator("main[data-hydrated]").waitFor();
  const other = page.locator("#moved");
  for (const [title, href] of [["Programs", "/programs"], ["Exercise library", "/exercises"], ["Body measurements", "/body"], ["Equipment and gym machines", "/equipment"]]) {
    await expect(other.getByRole("link", { name: new RegExp(title) })).toHaveAttribute("href", href);
  }
});

test("Settings stays highlighted on a phone while on a page that moved into it", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/equipment");
  await expect(page.getByRole("navigation").getByRole("link", { name: "Settings" })).toHaveClass(/text-indigo-400/);
});

test("desktop top bar still has every tab", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  const nav = page.getByRole("navigation");
  for (const name of ["Home", ...MOVED, "History", "Settings"]) await expect(nav.getByRole("link", { name })).toBeVisible();
});

test("phone tabs share the bar's width equally", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/history");
  const nav = page.getByRole("navigation");
  const widths: number[] = [];
  for (const name of ["Home", "History", "Settings"]) widths.push((await nav.getByRole("link", { name }).boundingBox())!.width);
  expect(Math.max(...widths) - Math.min(...widths)).toBeLessThan(2);
  expect(widths[0]).toBeGreaterThan(90);
});

test("phone tabs are centred in thirds, and the version isn't in the bar", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/history");
  const nav = page.getByRole("navigation");
  const centres: number[] = [];
  for (const name of ["Home", "History", "Settings"]) {
    const box = (await nav.getByRole("link", { name }).boundingBox())!;
    centres.push(box.x + box.width / 2);
  }
  // The three tabs split the bar: centres a sixth, half and five sixths across.
  expect(Math.abs(centres[0] - 390 / 6)).toBeLessThan(4);
  expect(Math.abs(centres[1] - 390 / 2)).toBeLessThan(4);
  expect(Math.abs(centres[2] - (390 * 5) / 6)).toBeLessThan(4);
  await expect(nav.getByRole("link", { name: /^v\d/ })).toBeHidden();
});

test("Settings shows the version on a phone, linked to the changelog", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/test-preview/settings-desktop");
  await page.locator("main[data-hydrated]").waitFor();
  await expect(page.getByText(/^\d+\.\d+\.\d+$/)).toBeVisible();
  await expect(page.getByRole("link", { name: /What.s new/ })).toHaveAttribute("href", "/changelog");
});
