import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { SetCompletionModal } from "../SetCompletionModal";
import type { ResolvedExercise } from "@/lib/types";

const exercise: ResolvedExercise = {
  id: "e", definitionId: "bench", order: 1, name: "Bench", phase: "main", equipmentType: "barbell_45", equipmentDetail: null,
  muscleGroups: [], sets: 3, repMin: 6, repMax: { type: "count", value: 8 }, restSeconds: 90, progressionRule: "add_5lb",
  isUnilateral: false, isTimeBased: false, notes: null, currentWeight: 135, hardStreak: 0,
};

function open(onSave = vi.fn()) {
  render(<SetCompletionModal exercise={exercise} setNumber={1} targetWeight={135} weighted onSave={onSave} onCancel={() => {}} />);
  return { weight: screen.getByLabelText("Weight (lbs)") as HTMLInputElement, reps: screen.getByLabelText("Reps Completed") as HTMLInputElement, onSave };
}

describe("SetCompletionModal number fields", () => {
  it("lets you clear the weight without a 0 appearing in front of what you type next", () => {
    const { weight } = open();
    fireEvent.change(weight, { target: { value: "" } });
    expect(weight.value).toBe("");
    fireEvent.change(weight, { target: { value: "5" } });
    expect(weight.value).toBe("5");
  });

  it("lets you clear the reps without a 0 appearing", () => {
    const { reps } = open();
    fireEvent.change(reps, { target: { value: "" } });
    expect(reps.value).toBe("");
  });

  it("saves the typed weight, and blocks saving while the weight is empty", () => {
    const { weight, onSave } = open();
    fireEvent.change(weight, { target: { value: "" } });
    expect(screen.getByRole("alert")).toHaveTextContent("Enter a weight above 0");
    fireEvent.change(weight, { target: { value: "140" } });
    fireEvent.click(screen.getByRole("button", { name: /^(save|done|log)/i }));
    expect(onSave.mock.calls[0][1]).toBe(140);
  });
});

describe("SetCompletionModal auto-fail", () => {
  it("marks the set failed when the reps are below the prescribed minimum", () => {
    const { reps, onSave } = open();
    fireEvent.change(reps, { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: /^(save|done|log)/i }));
    expect(onSave.mock.calls[0][2]).toBe(true);
  });
  it("does not fail a set at or above the minimum", () => {
    const { reps, onSave } = open();
    fireEvent.change(reps, { target: { value: "6" } });
    fireEvent.click(screen.getByRole("button", { name: /^(save|done|log)/i }));
    expect(onSave.mock.calls[0][2]).toBe(false);
  });
  it("lets you turn the failed toggle back off after it was set automatically", () => {
    const { reps, onSave } = open();
    fireEvent.change(reps, { target: { value: "5" } });
    fireEvent.click(screen.getByRole("switch", { name: "Failed Set" }));
    fireEvent.click(screen.getByRole("button", { name: /^(save|done|log)/i }));
    expect(onSave.mock.calls[0][2]).toBe(false);
  });
});
