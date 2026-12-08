import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { ErrorProvider } from "@/components/providers/ErrorProvider";

// Settings: every action that fails must show its error.

const fail = (what: string) => vi.fn().mockRejectedValue(new Error(`${what} failed`));
const hook = {
  settings: { defaultRestSeconds: 120, soundEnabled: true },
  updateUserSettings: fail("Saving the setting"),
};

vi.mock("@/lib/firebase", () => ({ db: {}, auth: {} }));
vi.mock("@/hooks/usePrograms", () => ({ usePrograms: () => hook }));
vi.mock("@/components/providers/AuthProvider", () => ({
  useAuth: () => ({ user: { uid: "u1", email: "you@example.com" }, signOut: vi.fn() }),
}));

import SettingsPage from "../page";

function renderPage() {
  return render(<ErrorProvider><SettingsPage /></ErrorProvider>);
}

beforeEach(() => vi.clearAllMocks());

describe("Settings error reporting", () => {
  it("shows a failed rest change", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "90s" }));
    expect(await screen.findByText(/Saving the setting failed/)).toBeTruthy();
  });

  it("shows a failed timer sound change", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("switch", { name: "Timer sound" }));
    await waitFor(() => expect(hook.updateUserSettings).toHaveBeenCalledWith({ soundEnabled: false }));
    expect(await screen.findByText(/Saving the setting failed/)).toBeTruthy();
  });
});
