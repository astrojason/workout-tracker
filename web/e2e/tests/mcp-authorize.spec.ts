// e2e/tests/mcp-authorize.spec.ts
// The OAuth consent page an MCP client (Claude) opens when the user adds this site as a connector:
// it says who is asking and where access goes, asks for sign-in, and offers to deny. A request the
// server rejects shows the server's own message instead.

import { test, expect } from "@playwright/test";

const QUERY = "client_id=abc&redirect_uri=https%3A%2F%2Fclaude.ai%2Fapi%2Fmcp%2Fauth_callback&response_type=code&code_challenge=x&code_challenge_method=S256&state=s1";

test.describe("MCP connector consent page", () => {
    test("shows the client, where access goes, and asks the user to sign in", async ({ page }) => {
        await page.route("**/api/oauth/authorize?**", (route) => route.fulfill({
            json: { clientName: "Claude", redirectHost: "claude.ai", denyUrl: "https://claude.ai/api/mcp/auth_callback?error=access_denied&state=s1" },
        }));
        await page.goto(`/oauth/authorize?${QUERY}`);

        await expect(page.getByRole("heading", { name: "Connect Claude to Workout Tracker" })).toBeVisible();
        await expect(page.getByText("claude.ai", { exact: true })).toBeVisible();
        await expect(page.getByRole("button", { name: "Sign in with Google" })).toBeVisible();
        await expect(page.getByRole("button", { name: "Deny" })).toBeVisible();
    });

    test("deny sends the user back to the client with access_denied", async ({ page }) => {
        await page.route("**/api/oauth/authorize?**", (route) => route.fulfill({
            json: { clientName: "Claude", redirectHost: "claude.ai", denyUrl: "https://claude.ai/api/mcp/auth_callback?error=access_denied&state=s1" },
        }));
        await page.route("https://claude.ai/**", (route) => route.fulfill({ body: "back at claude" }));
        await page.goto(`/oauth/authorize?${QUERY}`);

        await page.getByRole("button", { name: "Deny" }).click();
        await expect(page).toHaveURL(/claude\.ai\/api\/mcp\/auth_callback\?error=access_denied&state=s1/);
    });

    test("shows the server's error for a request it rejects", async ({ page }) => {
        await page.route("**/api/oauth/authorize?**", (route) => route.fulfill({
            status: 401, json: { error: "invalid_client", error_description: "Unknown client. Remove the connector and add it again." },
        }));
        await page.goto(`/oauth/authorize?${QUERY}`);

        await expect(page.getByText("Unknown client. Remove the connector and add it again.").first()).toBeVisible();
        await expect(page.getByRole("button", { name: "Sign in with Google" })).toHaveCount(0);
    });

    test("hides the app's bottom nav", async ({ page }) => {
        await page.route("**/api/oauth/authorize?**", (route) => route.fulfill({
            json: { clientName: "Claude", redirectHost: "claude.ai", denyUrl: "https://claude.ai/cb" },
        }));
        await page.goto(`/oauth/authorize?${QUERY}`);
        await expect(page.getByRole("heading", { name: /Connect Claude/ })).toBeVisible();
        await expect(page.getByRole("navigation")).toHaveCount(0);
    });
});
