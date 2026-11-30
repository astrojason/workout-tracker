import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { DEFAULT_EQUIPMENT_CONFIG } from "@/lib/equipment-calculator";
import type { ResolvedExercise } from "@/lib/types";

const { showError, updateExerciseDefinitionMeta, getGymMachines } = vi.hoisted(() => ({
  showError: vi.fn(),
  updateExerciseDefinitionMeta: vi.fn(),
  getGymMachines: vi.fn(),
}));
vi.mock("@/components/providers/ErrorProvider", () => ({ useError: () => ({ showError }) }));
vi.mock("@/lib/firestore", () => ({
  updateExerciseDefinitionMeta, getGymMachines,
  createGymMachine: vi.fn(), updateGymMachine: vi.fn(), deleteGymMachine: vi.fn(),
}));

import { WorkoutEquipment } from "../WorkoutEquipment";

const swing: ResolvedExercise = {
  id: "swing", definitionId: "swing-def", order: 1, name: "KB Swing", phase: "main",
  equipmentType: "kettlebell", equipmentDetail: null, muscleGroups: [],
  sets: 3, repMin: 10, repMax: { type: "count", value: 12 }, restSeconds: 60,
  progressionRule: "add_5lb", isUnilateral: false, isTimeBased: false, notes: null,
  currentWeight: 53, hardStreak: 0,
};

function setup() {
  const props = {
    userId: "u1", exercise: swing, config: DEFAULT_EQUIPMENT_CONFIG, definitions: {},
    onSaveConfig: vi.fn().mockResolvedValue(true), onDefinitionsChanged: vi.fn(), onRefit: vi.fn(), onClose: vi.fn(),
  };
  render(<WorkoutEquipment {...props} />);
  return props;
}

async function switchTo(value: string, todayOnly = false) {
  fireEvent.change(screen.getByLabelText("Equipment for KB Swing"), { target: { value } });
  if (todayOnly) fireEvent.click(screen.getByRole("radio", { name: "Just this workout" }));
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Use for KB Swing" })); });
}

beforeEach(() => {
  vi.clearAllMocks();
  getGymMachines.mockResolvedValue([]);
  updateExerciseDefinitionMeta.mockResolvedValue(undefined);
});

describe("WorkoutEquipment", () => {
  it("saves a switch to the exercise for future workouts, then re-fits this one", async () => {
    const props = setup();
    await switchTo("type:powerblock");
    expect(updateExerciseDefinitionMeta).toHaveBeenCalledWith("u1", "swing-def", { equipmentType: "powerblock", equipmentItemId: null, machineId: null });
    expect(props.onDefinitionsChanged).toHaveBeenCalled();
    expect(props.onRefit).toHaveBeenCalledWith(DEFAULT_EQUIPMENT_CONFIG, expect.objectContaining({
      switches: [expect.objectContaining({ definitionId: "swing-def", todayOnly: false })],
    }));
  });

  it("leaves the exercise alone for a one-off switch", async () => {
    const props = setup();
    await switchTo("type:powerblock", true);
    expect(updateExerciseDefinitionMeta).not.toHaveBeenCalled();
    expect(props.onRefit).toHaveBeenCalledWith(DEFAULT_EQUIPMENT_CONFIG, expect.objectContaining({
      switches: [expect.objectContaining({ todayOnly: true })],
    }));
  });

  it("shows the error and doesn't re-fit when saving the switch fails", async () => {
    const failure = new Error("permission-denied");
    updateExerciseDefinitionMeta.mockRejectedValue(failure);
    const props = setup();
    await switchTo("type:powerblock");
    expect(showError).toHaveBeenCalledWith(failure);
    expect(props.onRefit).not.toHaveBeenCalled();
  });

  it("re-fits the workout once the equipment is saved", async () => {
    const props = setup();
    fireEvent.click(screen.getByRole("button", { name: "53 lb" }));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save equipment" })); });
    const saved = props.onSaveConfig.mock.calls[0][0];
    expect(saved.kettlebells).not.toEqual(DEFAULT_EQUIPMENT_CONFIG.kettlebells);
    expect(props.onRefit).toHaveBeenCalledWith(saved, expect.anything());
  });
});
