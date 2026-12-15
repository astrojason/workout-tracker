import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import ChangelogPage from "../page";

// The app is always dark, but Tailwind's `dark:` variant follows the OS setting, so dark-only
// colours must be used directly or a light-mode OS gets dark text on the dark background.
describe("Changelog page", () => {
  it("uses light text on the dark background regardless of the OS colour scheme", () => {
    render(<ChangelogPage />);
    const heading = screen.getByRole("heading", { name: "Changelog" });
    expect(heading.className).toContain("text-zinc-100");
    expect(heading.className).not.toContain("text-gray-900");
    expect(document.body.innerHTML).not.toMatch(/dark:/);
  });
});
