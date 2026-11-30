import { describe, it, expect, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { WorkoutEquipmentSheet } from "../WorkoutEquipmentSheet";
import { DEFAULT_EQUIPMENT_CONFIG } from "@/lib/equipment-calculator";
import type { ResolvedExercise } from "@/lib/types";

const swing: ResolvedExercise = {
  id: "swing", definitionId: "swing-def", order: 1, name: "KB Swing", phase: "main",
  equipmentType: "kettlebell", equipmentDetail: null, muscleGroups: [],
  sets: 3, repMin: 10, repMax: { type: "count", value: 12 }, restSeconds: 60,
  progressionRule: "add_5lb", isUnilateral: false, isTimeBased: false, notes: null,
  currentWeight: 53, hardStreak: 0,
};

function setup(overrides: Partial<Parameters<typeof WorkoutEquipmentSheet>[0]> = {}) {
  const props = {
    exercise: swing,
    config: DEFAULT_EQUIPMENT_CONFIG,
    machines: [],
    onSaveConfig: vi.fn().mockResolvedValue(true),
    onSwitchEquipment: vi.fn().mockResolvedValue(true),
    onClose: vi.fn(),
    machinesSlot: <p>machines here</p>,
    ...overrides,
  };
  render(<WorkoutEquipmentSheet {...props} />);
  return props;
}

const toggleFor = (label: string) => within(screen.getByText(label).closest("div")!.parentElement!).getByRole("button");

describe("WorkoutEquipmentSheet", () => {
  it("shows the current exercise's equipment", () => {
    setup();
    expect(screen.getByRole("dialog", { name: "Equipment" })).toBeInTheDocument();
    const select = screen.getByLabelText("Equipment for KB Swing") as HTMLSelectElement;
    expect(select.value).toBe("type:kettlebell");
  });

  it("switches the exercise's equipment from now on by default", async () => {
    const props = setup();
    fireEvent.change(screen.getByLabelText("Equipment for KB Swing"), { target: { value: "type:powerblock" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Use for KB Swing" })); });
    expect(props.onSwitchEquipment).toHaveBeenCalledWith({ equipmentType: "powerblock", equipmentItemId: null, machineId: null }, false);
  });

  it("can switch just for this workout", async () => {
    const props = setup();
    fireEvent.change(screen.getByLabelText("Equipment for KB Swing"), { target: { value: "type:powerblock" } });
    await act(async () => { fireEvent.click(screen.getByRole("radio", { name: "Just this workout" })); });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Use for KB Swing" })); });
    expect(props.onSwitchEquipment).toHaveBeenCalledWith(expect.anything(), true);
  });

  it("doesn't offer a typed-in machine (add it under Gym machines instead)", () => {
    setup();
    expect(screen.queryByRole("option", { name: /Other machine/ })).not.toBeInTheDocument();
  });

  it("saves edits to what you own", async () => {
    const props = setup();
    expect(screen.queryByRole("button", { name: "Save equipment" })).not.toBeInTheDocument();
    await act(async () => { fireEvent.click(toggleFor("35 lb Bar")); });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save equipment" })); });
    expect(props.onSaveConfig).toHaveBeenCalledWith(expect.objectContaining({
      barbells: { ...DEFAULT_EQUIPMENT_CONFIG.barbells, has35lb: false },
    }));
  });

  it("asks before closing with unsaved edits", async () => {
    const props = setup();
    await act(async () => { fireEvent.click(toggleFor("35 lb Bar")); });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Close equipment" })); });
    expect(props.onClose).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Discard" })); });
    expect(props.onClose).toHaveBeenCalled();
  });

  it("closes straight away with nothing unsaved", async () => {
    const props = setup();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Close equipment" })); });
    expect(props.onClose).toHaveBeenCalled();
  });

  it("shows just your equipment when there's no current exercise (custom and checklist workouts)", () => {
    setup({ exercise: undefined });
    expect(screen.queryByText("This exercise")).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/^Equipment for/)).not.toBeInTheDocument();
    expect(screen.getByText("Kettlebells")).toBeInTheDocument();
  });

  it("includes the gym machines", () => {
    setup();
    expect(screen.getByText("machines here")).toBeInTheDocument();
  });
});
