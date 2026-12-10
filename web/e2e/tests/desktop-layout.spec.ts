// Layout by width: the nav is a bottom bar when narrow and a top bar when wide, and cards flatten
// into sections with divider lines. Only styling changes; the content is the same.
import { expect, test } from "@playwright/test";

const DESKTOP = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 844 };

test.describe("top bar", () => {
  test("at desktop width the nav is a top bar with the app name and tabs in a row", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await page.goto("/test-preview/bottom-nav");

    const nav = page.getByRole("navigation");
    const navBox = (await nav.boundingBox())!;
    expect(navBox.y).toBe(0);
    expect(navBox.height).toBeLessThanOrEqual(64);
    await expect(nav.getByText("Workout Tracker")).toBeVisible();

    const home = (await nav.getByRole("link", { name: "Home" }).boundingBox())!;
    const history = (await nav.getByRole("link", { name: /history/i }).boundingBox())!;
    const settings = (await nav.getByRole("link", { name: /settings/i }).boundingBox())!;
    expect(Math.abs(home.y - settings.y)).toBeLessThan(4);
    expect(home.x).toBeLessThan(history.x);
    expect(history.x).toBeLessThan(settings.x);
    // Icon and label sit side by side, not stacked.
    expect(home.height).toBeLessThan(44);

    await expect(nav.getByRole("link", { name: /^v\d/ })).toHaveAttribute("href", "/changelog");
  });

  test("the top bar has every section, the phone bar has the three that matter", async ({ page }) => {
    const all = ["Home", "Programs", "Exercises", "History", "Body", "Equipment", "Settings"];
    // On a phone, Programs, Exercises, Body and Equipment are reached from Settings.
    for (const [size, sections] of [[DESKTOP, all], [PHONE, ["Home", "History", "Settings"]]] as const) {
      await page.setViewportSize(size);
      await page.goto("/test-preview/bottom-nav");
      const tabs = page.getByRole("navigation").getByRole("link").filter({ visible: true }).filter({ hasNotText: /^v\d|Workout Tracker/ });
      await expect(tabs).toHaveText([...sections], { useInnerText: true });
      for (const tab of await tabs.all()) {
        const box = (await tab.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(size.width);
      }
    }
  });

  test("page content starts below the top bar", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await page.goto("/history");
    await expect(page.getByText("Sign in to view history.")).toBeVisible();

    const navBox = (await page.getByRole("navigation").boundingBox())!;
    const shellTop = await page.locator(".app-shell").evaluate((el) => parseFloat(getComputedStyle(el).paddingTop));
    expect(shellTop).toBeGreaterThanOrEqual(navBox.height);
  });

  test("on a phone the nav stays at the bottom without the app name", async ({ page }) => {
    await page.setViewportSize(PHONE);
    await page.goto("/test-preview/bottom-nav");

    const nav = page.getByRole("navigation");
    const navBox = (await nav.boundingBox())!;
    expect(navBox.y + navBox.height).toBeGreaterThan(PHONE.height - 2);
    await expect(nav.getByText("Workout Tracker")).toBeHidden();
  });
});

test.describe("flat sections", () => {
  test("a program card is a flat section with a top divider at desktop width", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await page.goto("/test-preview/program-card");

    const card = page.getByTestId("program-card");
    const style = await card.evaluate((el) => {
      const s = getComputedStyle(el);
      return { bg: s.backgroundColor, top: s.borderTopWidth, left: s.borderLeftWidth, radius: s.borderTopLeftRadius };
    });
    expect(style.bg).toBe("rgba(0, 0, 0, 0)");
    expect(style.top).toBe("1px");
    expect(style.left).toBe("0px");
    expect(style.radius).toBe("0px");
  });

  test("a program card keeps its card look on a phone", async ({ page }) => {
    await page.setViewportSize(PHONE);
    await page.goto("/test-preview/program-card");

    const bg = await page.getByTestId("program-card").evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(bg).not.toBe("rgba(0, 0, 0, 0)");
  });
});

test.describe("home layout", () => {
  test("Home shows the workout cards and the overview on a desktop", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await page.goto("/test-preview/home-layout");
    for (const text of ["Banner placeholder", "Training placeholder", "Overview placeholder"]) {
      await expect(page.getByText(text)).toBeVisible();
    }
  });

  test("Home hides the overview on a phone", async ({ page }) => {
    await page.setViewportSize(PHONE);
    await page.goto("/test-preview/home-layout");
    for (const text of ["Banner placeholder", "Training placeholder"]) {
      await expect(page.getByText(text)).toBeVisible();
    }
    await expect(page.getByText("Overview placeholder")).toBeHidden();
  });
});
