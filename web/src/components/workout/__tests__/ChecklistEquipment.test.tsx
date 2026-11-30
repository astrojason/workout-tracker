import { describe, it, expect, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import type { ResolvedWorkout } from "@/lib/types";

vi.mock("@/components/providers/ErrorProvider", () => ({ useError: () => ({ showError: vi.fn() }) }));
vi.mock("@/lib/firestore", () => ({
  getTodayChecklistSession: vi.fn().mockResolvedValue(null),
  upsertChecklistSession: vi.fn(),
}));

import { ChecklistWorkout } from "../ChecklistWorkout";

const workout: ResolvedWorkout = { id: "w", programId: "p", programName: "Mobility", week: 1, dayOfWeek: "Daily", exercises: [] };

describe("ChecklistWorkout equipment", () => {
  it("opens the equipment sheet from the header", async () => {
    await act(async () => { render(<ChecklistWorkout workout={workout} userId="u1" onClose={vi.fn()} renderEquipment={(close) => <button onClick={close}>sheet open</button>} />); });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Equipment" })); });
    expect(screen.getByText("sheet open")).toBeInTheDocument();
    await act(async () => { fireEvent.click(screen.getByText("sheet open")); });
    expect(screen.queryByText("sheet open")).not.toBeInTheDocument();
  });

  it("has no Equipment button when equipment can't be edited", async () => {
    await act(async () => { render(<ChecklistWorkout workout={workout} userId="u1" onClose={vi.fn()} />); });
    expect(screen.queryByRole("button", { name: "Equipment" })).not.toBeInTheDocument();
  });
});
