import { describe, it, expect, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/components/providers/ErrorProvider", () => ({ useError: () => ({ showError: vi.fn() }) }));

import { AddExerciseForm } from "../AddExerciseForm";

async function fillAndSave(onAdd = vi.fn().mockResolvedValue([]), rateLastSet = false) {
  render(<AddExerciseForm definitions={{}} existingSets={[]} sessionDate={new Date(0)} onAdd={onAdd} rateLastSet={rateLastSet} />);
  fireEvent.click(screen.getByRole("button", { name: /Add exercise/ }));
  fireEvent.change(screen.getByLabelText("Exercise"), { target: { value: "Curl" } });
  fireEvent.change(screen.getByLabelText("Weight, set 1"), { target: { value: "20" } });
  fireEvent.change(screen.getByLabelText("Reps, set 1"), { target: { value: "10" } });
  return onAdd;
}

describe("AddExerciseForm last-set rating", () => {
  it("asks how the last set felt when it can progress the weight, defaulting to Normal", async () => {
    const onAdd = await fillAndSave(undefined, true);
    expect(screen.getByRole("radio", { name: "Normal" })).toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: "Hard" }));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save exercise" })); });
    expect(onAdd.mock.calls[0][0][0].rating).toBe("hard");
  });

  it("doesn't ask in History, where weights never change", async () => {
    const onAdd = await fillAndSave();
    expect(screen.queryByRole("radio", { name: "Normal" })).not.toBeInTheDocument();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save exercise" })); });
    expect(onAdd.mock.calls[0][0][0].rating).toBeUndefined();
  });

  it("shows a note the save returns, e.g. the weight for next time", async () => {
    await fillAndSave(vi.fn().mockResolvedValue({ prs: [], note: "Curl: 25 lb next time" }), true);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save exercise" })); });
    expect(screen.getByText("Curl: 25 lb next time")).toBeInTheDocument();
  });
});
