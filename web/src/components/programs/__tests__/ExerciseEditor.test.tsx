import { describe, it, expect, vi, beforeEach, type MockedFunction } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { ErrorProvider } from "@/components/providers/ErrorProvider";
import type { EquipmentAnalysis } from "@/lib/equipment-photo";
import { ExerciseEditor, type ExerciseEditorResult } from "../ExerciseEditor";
import type { Exercise, ExerciseDefinition, GymMachine } from "@/lib/types";

// crypto.randomUUID is used to mint a new occurrence id on save
vi.spyOn(crypto, "randomUUID").mockReturnValue("new-exercise-id" as `${string}-${string}-${string}-${string}-${string}`);

function selects(container: HTMLElement): HTMLSelectElement[] {
  return Array.from(container.querySelectorAll("select"));
}

function numberInputs(container: HTMLElement): HTMLInputElement[] {
  return Array.from(container.querySelectorAll('input[type="number"]'));
}

// Toggle buttons (time-based, final-set AMRAP, unilateral) have no accessible text of
// their own, so they're located positionally among all buttons that aren't Close/Cancel/Save/steppers.
function toggleButtons(container: HTMLElement): HTMLButtonElement[] {
  return Array.from(container.querySelectorAll("button")).filter(
    (b) => !["Cancel", "Add", "Save", "-", "+"].includes(b.textContent ?? "") && b.getAttribute("aria-label") !== "Close"
  );
}

const benchDefinition: ExerciseDefinition = {
  id: "def-bench",
  name: "Bench Press",
  muscleGroups: ["chest"],
  equipmentType: "barbell_45",
  equipmentDetail: null,
  progressionRule: "add_5lb",
  isUnilateral: false,
  isTimeBased: false,
  currentWeight: 135,
  hardStreak: 0,
  createdAt: new Date(),
  updatedAt: new Date(),
};

const existingOccurrence: Exercise = {
  id: "ex-1",
  definitionId: "def-bench",
  order: 2,
  phase: "main",
  sets: 4,
  repMin: 6,
  repMax: { type: "count", value: 10 },
  restSeconds: 90,
  notes: "Pause at bottom",
};

describe("ExerciseEditor", () => {
  let onSave: MockedFunction<(result: ExerciseEditorResult) => void>;
  let onCancel: MockedFunction<() => void>;

  beforeEach(() => {
    onSave = vi.fn();
    onCancel = vi.fn();
  });

  // ── new exercise (creating a definition) ─────────────────────────────────

  describe("creating a new exercise", () => {
    it("saves an optional brand on the new definition", () => {
      render(<ExerciseEditor exercise={null} maxOrder={3} definitions={[]} onSave={onSave} onCancel={onCancel} />);
      fireEvent.change(screen.getByPlaceholderText("e.g. Bench Press"), { target: { value: "Pulldown" } });
      fireEvent.change(screen.getByLabelText("Brand (optional)"), { target: { value: " Lifecycle " } });
      fireEvent.click(screen.getByRole("button", { name: "Add" }));
      const result = onSave.mock.calls[0][0] as ExerciseEditorResult;
      expect(result.kind === "new" && result.definition.brand).toBe("Lifecycle");
    });

    it("identifies the exercise from name and brand alone, without a photo", async () => {
      const onIdentify = vi.fn().mockResolvedValue({
        name: "Lat Pulldown", equipmentType: "pulley", equipmentDetail: null, muscleGroups: ["back", "lats"],
        isUnilateral: false, isTimeBased: false, suggestedWeight: 90, reasoning: "",
      });
      render(
        <ErrorProvider>
          <ExerciseEditor exercise={null} maxOrder={3} definitions={[]} onSave={onSave} onCancel={onCancel} onIdentify={onIdentify} />
        </ErrorProvider>
      );
      const identify = screen.getByRole("button", { name: /identify from name/i });
      expect(identify).toBeDisabled();
      fireEvent.change(screen.getByPlaceholderText("e.g. Bench Press"), { target: { value: "Pulldown" } });
      fireEvent.change(screen.getByLabelText("Brand (optional)"), { target: { value: "Lifecycle" } });
      expect(identify).not.toBeDisabled();
      fireEvent.click(identify);
      await waitFor(() => expect(onIdentify).toHaveBeenCalledWith({ name: "Pulldown", brand: "Lifecycle" }));
      await waitFor(() => expect(screen.getByPlaceholderText("e.g. Bench Press")).toHaveValue("Lat Pulldown"));
    });

    it("takes the weight options, progression and starting weight from the AI for a fixed-weight machine", async () => {
      const onIdentify = vi.fn().mockResolvedValue({
        name: "Lat Pulldown", equipmentType: "machine", equipmentDetail: null, muscleGroups: ["back"],
        isUnilateral: false, isTimeBased: false, suggestedWeight: 80, reasoning: "",
        weightOptions: [60, 70, 80, 100], progressionRule: "add_weight",
      });
      render(
        <ErrorProvider>
          <ExerciseEditor exercise={null} maxOrder={3} definitions={[]} onSave={onSave} onCancel={onCancel} onIdentify={onIdentify} />
        </ErrorProvider>
      );
      fireEvent.change(screen.getByPlaceholderText("e.g. Bench Press"), { target: { value: "Pulldown" } });
      fireEvent.click(screen.getByRole("button", { name: /identify from name/i }));
      await waitFor(() => expect(screen.getByLabelText("Weight options (lbs)")).toHaveValue("60, 70, 80, 100"));
      fireEvent.click(screen.getByRole("button", { name: "Add" }));
      const result = onSave.mock.calls[0][0] as ExerciseEditorResult;
      if (result.kind !== "new") throw new Error("expected kind 'new'");
      expect(result.definition).toMatchObject({
        equipmentType: "machine", weightOptions: [60, 70, 80, 100], progressionRule: "add_weight", currentWeight: 80,
      });
    });

    it("lets the weight options be typed as a comma-separated list", () => {
      const { container } = render(
        <ExerciseEditor exercise={null} maxOrder={3} definitions={[]} onSave={onSave} onCancel={onCancel} />
      );
      fireEvent.change(screen.getByPlaceholderText("e.g. Bench Press"), { target: { value: "Leg Press" } });
      fireEvent.change(selects(container)[2], { target: { value: "machine" } });
      fireEvent.change(screen.getByLabelText("Weight options (lbs)"), { target: { value: "50, 75,100 , 150, 75" } });
      fireEvent.click(screen.getByRole("button", { name: "Add" }));
      const result = onSave.mock.calls[0][0] as ExerciseEditorResult;
      if (result.kind !== "new") throw new Error("expected kind 'new'");
      expect(result.definition.weightOptions).toEqual([50, 75, 100, 150]);
    });

    describe("gym machines", () => {
      const lat: GymMachine = { id: "m-lat", name: "Lat Pulldown", plates: [10, 20, 30, 42.5], createdAt: new Date(), updatedAt: new Date() };

      it("has no machine picker without machines, or for non-machine equipment", () => {
        render(<ExerciseEditor exercise={null} maxOrder={3} definitions={[]} onSave={onSave} onCancel={onCancel} />);
        expect(screen.queryByLabelText("Gym machine")).toBeNull();
      });

      it("links the new exercise to the chosen machine and uses its weights instead of typed ones", () => {
        const { container } = render(
          <ExerciseEditor exercise={null} maxOrder={3} definitions={[]} machines={[lat]} onSave={onSave} onCancel={onCancel} />
        );
        fireEvent.change(screen.getByPlaceholderText("e.g. Bench Press"), { target: { value: "Wide Pulldown" } });
        expect(screen.queryByLabelText("Gym machine")).toBeNull(); // only for machine equipment
        fireEvent.change(selects(container)[2], { target: { value: "machine" } });
        fireEvent.change(screen.getByLabelText("Gym machine"), { target: { value: "m-lat" } });
        expect(screen.queryByLabelText("Weight options (lbs)")).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Add" }));
        const result = onSave.mock.calls[0][0] as ExerciseEditorResult;
        if (result.kind !== "new") throw new Error("expected kind 'new'");
        expect(result.definition).toMatchObject({ equipmentType: "machine", machineId: "m-lat", weightOptions: [10, 20, 30, 42.5] });
      });

      it("keeps typed weights and no link when 'None' stays selected", () => {
        const { container } = render(
          <ExerciseEditor exercise={null} maxOrder={3} definitions={[]} machines={[lat]} onSave={onSave} onCancel={onCancel} />
        );
        fireEvent.change(screen.getByPlaceholderText("e.g. Bench Press"), { target: { value: "Leg Press" } });
        fireEvent.change(selects(container)[2], { target: { value: "machine" } });
        fireEvent.change(screen.getByLabelText("Weight options (lbs)"), { target: { value: "50, 75" } });
        fireEvent.click(screen.getByRole("button", { name: "Add" }));
        const result = onSave.mock.calls[0][0] as ExerciseEditorResult;
        if (result.kind !== "new") throw new Error("expected kind 'new'");
        expect(result.definition.machineId).toBeNull();
        expect(result.definition.weightOptions).toEqual([50, 75]);
      });
    });

    it("saves brand as null when left blank", () => {
      render(<ExerciseEditor exercise={null} maxOrder={3} definitions={[]} onSave={onSave} onCancel={onCancel} />);
      fireEvent.change(screen.getByPlaceholderText("e.g. Bench Press"), { target: { value: "Pulldown" } });
      fireEvent.click(screen.getByRole("button", { name: "Add" }));
      const result = onSave.mock.calls[0][0] as ExerciseEditorResult;
      expect(result.kind === "new" && result.definition.brand).toBeNull();
    });

    it("sends the typed name and brand along with a photo scan", async () => {
      const onScanPhoto = vi.fn().mockResolvedValue({
        name: "Lat Pulldown", equipmentType: "pulley", equipmentDetail: null, muscleGroups: [],
        isUnilateral: false, isTimeBased: false, suggestedWeight: null, reasoning: "",
      });
      render(
        <ErrorProvider>
          <ExerciseEditor exercise={null} maxOrder={3} definitions={[]} onSave={onSave} onCancel={onCancel} onScanPhoto={onScanPhoto} />
        </ErrorProvider>
      );
      fireEvent.change(screen.getByPlaceholderText("e.g. Bench Press"), { target: { value: "Pulldown" } });
      fireEvent.change(screen.getByLabelText("Brand (optional)"), { target: { value: "Lifecycle" } });
      const file = new File(["x"], "p.png", { type: "image/png" });
      fireEvent.change(screen.getByTestId("equipment-photo-input"), { target: { files: [file] } });
      await waitFor(() => expect(onScanPhoto).toHaveBeenCalled());
      expect(onScanPhoto).toHaveBeenCalledWith(file, { name: "Pulldown", brand: "Lifecycle" });
    });

    it("disables Save until a name is entered, then saves with barbell defaults", () => {
      const { container } = render(
        <ExerciseEditor exercise={null} maxOrder={3} definitions={[]} onSave={onSave} onCancel={onCancel} />
      );

      const saveButton = screen.getByRole("button", { name: "Add" });
      expect(saveButton).toBeDisabled();

      fireEvent.change(screen.getByPlaceholderText("e.g. Bench Press"), { target: { value: "Squat" } });
      expect(saveButton).not.toBeDisabled();

      fireEvent.click(saveButton);

      expect(onSave).toHaveBeenCalledTimes(1);
      const result = onSave.mock.calls[0][0] as ExerciseEditorResult;
      expect(result.kind).toBe("new");
      if (result.kind !== "new") throw new Error("expected kind 'new'");
      expect(result.definition).toMatchObject({
        name: "Squat",
        brand: null,
        equipmentType: "barbell_45",
        equipmentDetail: null,
        progressionRule: "none",
        isUnilateral: false,
        isTimeBased: false,
        currentWeight: 45,
        hardStreak: 0,
      });
      expect(result.occurrence).toMatchObject({
        id: "new-exercise-id",
        order: 4,
        phase: "main",
        sets: 3,
        repMin: 8,
        repMax: { type: "count", value: 12 },
        restSeconds: 120,
        notes: null,
      });
    });

    it("resets the weight field to the new type's default when equipment type changes", () => {
      const { container } = render(
        <ExerciseEditor exercise={null} maxOrder={0} definitions={[]} onSave={onSave} onCancel={onCancel} />
      );

      // select order: [Exercise picker, Phase, Equipment]
      const equipmentSelect = selects(container)[2];
      fireEvent.change(equipmentSelect, { target: { value: "powerblock" } });

      const weightInput = numberInputs(container)[1];
      expect(weightInput.value).toBe("25");
    });

    it("shows an error and blocks Save when barbell weight is below the bar minimum", () => {
      const { container } = render(
        <ExerciseEditor exercise={null} maxOrder={0} definitions={[]} onSave={onSave} onCancel={onCancel} />
      );

      fireEvent.change(screen.getByPlaceholderText("e.g. Bench Press"), { target: { value: "Squat" } });
      const weightInput = numberInputs(container)[1];
      fireEvent.change(weightInput, { target: { value: "20" } });
      fireEvent.blur(weightInput);

      expect(screen.getByText(/Minimum weight for this bar is 45 lbs/i)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Add" })).toBeDisabled();
    });

    it("adjusts barbell weight to the nearest achievable plate combination and warns", () => {
      const { container } = render(
        <ExerciseEditor exercise={null} maxOrder={0} definitions={[]} onSave={onSave} onCancel={onCancel} />
      );

      const weightInput = numberInputs(container)[1];
      // 100.3 lbs isn't reachable with any combination of the default plate set.
      fireEvent.change(weightInput, { target: { value: "100.3" } });
      fireEvent.blur(weightInput);

      expect(screen.getByText(/isn't possible with available plates/i)).toBeInTheDocument();
      expect(weightInput.value).not.toBe("100.3");
    });

    it("snaps PowerBlock weight to the nearest weight it can be set to, and says so", () => {
      const { container } = render(
        <ExerciseEditor exercise={null} maxOrder={0} definitions={[]} onSave={onSave} onCancel={onCancel} />
      );

      fireEvent.change(selects(container)[2], { target: { value: "powerblock" } });
      const weightInput = numberInputs(container)[1];
      fireEvent.change(weightInput, { target: { value: "21" } });
      fireEvent.blur(weightInput);

      expect(weightInput.value).toBe("20");
      expect(screen.getByText(/Set to 20 lbs, the nearest weight your PowerBlock can be set to/i)).toBeInTheDocument();
    });

    it("saves the selected band color as equipmentDetail with zero starting weight", () => {
      const { container } = render(
        <ExerciseEditor exercise={null} maxOrder={0} definitions={[]} onSave={onSave} onCancel={onCancel} />
      );

      fireEvent.change(screen.getByPlaceholderText("e.g. Bench Press"), { target: { value: "Face Pull" } });
      fireEvent.change(selects(container)[2], { target: { value: "band" } });

      const bandSelect = selects(container)[3];
      fireEvent.change(bandSelect, { target: { value: "Blue" } });

      fireEvent.click(screen.getByRole("button", { name: "Add" }));

      const result = onSave.mock.calls[0][0] as ExerciseEditorResult;
      if (result.kind !== "new") throw new Error("expected kind 'new'");
      expect(result.definition.equipmentType).toBe("band");
      expect(result.definition.equipmentDetail).toBe("Blue");
      expect(result.definition.currentWeight).toBe(0);
    });

    it("Final Set AMRAP flags only the last set and keeps the rep range", () => {
      const { container } = render(
        <ExerciseEditor exercise={null} maxOrder={0} definitions={[]} onSave={onSave} onCancel={onCancel} />
      );

      fireEvent.change(screen.getByPlaceholderText("e.g. Bench Press"), { target: { value: "Pull-Up" } });
      const [, amrapToggle] = toggleButtons(container);
      fireEvent.click(amrapToggle);

      fireEvent.click(screen.getByRole("button", { name: "Add" }));

      const result = onSave.mock.calls[0][0] as ExerciseEditorResult;
      if (result.kind !== "new") throw new Error("expected kind 'new'");
      expect(result.occurrence.repMax).toEqual({ type: "count", value: 12 });
      expect(result.occurrence.lastSetAmrap).toBe(true);
    });

    it("opens an exercise saved to failure with Final Set AMRAP on, and saving fixes it to the rep range", () => {
      // What the switch used to save: repMax failure (every set AMRAP) plus lastSetAmrap.
      const def = { id: "row", name: "DB Single Arm Row", muscleGroups: [], equipmentType: "powerblock" as const, equipmentDetail: null, progressionRule: "add_5lb" as const, isUnilateral: true, isTimeBased: false, currentWeight: 40, hardStreak: 0, createdAt: new Date(), updatedAt: new Date() };
      render(
        <ExerciseEditor
          exercise={{ id: "e1", definitionId: "row", order: 1, phase: "main", sets: 3, repMin: 8, repMax: { type: "failure" }, lastSetAmrap: true, restSeconds: 90, notes: null, definitionName: "DB Single Arm Row" }}
          maxOrder={1} definitions={[def]} onSave={onSave} onCancel={onCancel}
        />
      );
      expect(screen.getByRole("switch", { name: "Final Set AMRAP" })).toHaveAttribute("aria-checked", "true");
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
      const result = onSave.mock.calls[0][0] as ExerciseEditorResult;
      expect(result.occurrence.repMax).toEqual({ type: "count", value: 12 });
      expect(result.occurrence.lastSetAmrap).toBe(true);
    });

    it("keeps an exercise to failure on every set as it is", () => {
      const def = { id: "dips", name: "Dips", muscleGroups: [], equipmentType: "bodyweight" as const, equipmentDetail: null, progressionRule: "none" as const, isUnilateral: false, isTimeBased: false, currentWeight: 0, hardStreak: 0, createdAt: new Date(), updatedAt: new Date() };
      render(
        <ExerciseEditor
          exercise={{ id: "e2", definitionId: "dips", order: 1, phase: "main", sets: 3, repMin: 1, repMax: { type: "failure" }, restSeconds: 90, notes: null, definitionName: "Dips" }}
          maxOrder={1} definitions={[def]} onSave={onSave} onCancel={onCancel}
        />
      );
      expect(screen.getByRole("switch", { name: "Final Set AMRAP" })).toHaveAttribute("aria-checked", "false");
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
      const result = onSave.mock.calls[0][0] as ExerciseEditorResult;
      expect(result.occurrence.repMax).toEqual({ type: "failure" });
      expect(result.occurrence.lastSetAmrap).toBeUndefined();
    });

    it("switches progression rule to add_time when Time Based is toggled on", () => {
      const { container } = render(
        <ExerciseEditor exercise={null} maxOrder={0} definitions={[]} onSave={onSave} onCancel={onCancel} />
      );

      fireEvent.change(screen.getByPlaceholderText("e.g. Bench Press"), { target: { value: "Plank" } });
      const [timeBasedToggle] = toggleButtons(container);
      fireEvent.click(timeBasedToggle);

      fireEvent.click(screen.getByRole("button", { name: "Add" }));

      const result = onSave.mock.calls[0][0] as ExerciseEditorResult;
      if (result.kind !== "new") throw new Error("expected kind 'new'");
      expect(result.definition.isTimeBased).toBe(true);
      expect(result.definition.progressionRule).toBe("add_time");
    });

    it("calls onCancel and does not save when Cancel is clicked", () => {
      render(<ExerciseEditor exercise={null} maxOrder={0} definitions={[]} onSave={onSave} onCancel={onCancel} />);

      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

      expect(onCancel).toHaveBeenCalledTimes(1);
      expect(onSave).not.toHaveBeenCalled();
    });

    it("sets occurrence.restAfter to false when Skip Rest Before Next Exercise is toggled on", () => {
      const { container } = render(
        <ExerciseEditor exercise={null} maxOrder={0} definitions={[]} onSave={onSave} onCancel={onCancel} />
      );

      fireEvent.change(screen.getByPlaceholderText("e.g. Bench Press"), { target: { value: "Face Pulls" } });
      // Toggle order when creating new: Time Based, Final Set AMRAP, Skip Rest Before Next Exercise, Unilateral
      const [, , skipRestToggle] = toggleButtons(container);
      fireEvent.click(skipRestToggle);

      fireEvent.click(screen.getByRole("button", { name: "Add" }));

      const result = onSave.mock.calls[0][0] as ExerciseEditorResult;
      if (result.kind !== "new") throw new Error("expected kind 'new'");
      expect(result.occurrence.restAfter).toBe(false);
    });
  });

  // ── editing an occurrence of an existing definition ──────────────────────

  describe("editing an occurrence of an existing exercise", () => {
    it("pre-fills the picker and weight from the definition, and preserves the occurrence id/order on save", () => {
      const { container } = render(
        <ExerciseEditor
          exercise={existingOccurrence}
          maxOrder={9}
          definitions={[benchDefinition]}
          onSave={onSave}
          onCancel={onCancel}
        />
      );

      expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();
      const weightInput = numberInputs(container)[1];
      expect(weightInput.value).toBe("135");

      fireEvent.click(screen.getByRole("button", { name: "Save" }));

      expect(onSave).toHaveBeenCalledTimes(1);
      const result = onSave.mock.calls[0][0] as ExerciseEditorResult;
      expect(result.kind).toBe("existing");
      if (result.kind !== "existing") throw new Error("expected kind 'existing'");
      expect(result.definitionId).toBe("def-bench");
      expect(result.occurrence.id).toBe("ex-1");
      expect(result.occurrence.order).toBe(2);
      expect(result.weight).toBe(135);
    });

    it("does not show metadata fields (equipment/progression) for an existing definition", () => {
      render(
        <ExerciseEditor
          exercise={existingOccurrence}
          maxOrder={9}
          definitions={[benchDefinition]}
          onSave={onSave}
          onCancel={onCancel}
        />
      );

      // Definition metadata is shown read-only, not as editable equipment/progression selects
      expect(screen.getByText(/barbell 45.*add 5lb/i)).toBeInTheDocument();
      expect(screen.getByText("Edit in Exercise Library →")).toBeInTheDocument();
    });

    it("editing the weight field produces a kind 'existing' result carrying the new shared weight", () => {
      const { container } = render(
        <ExerciseEditor
          exercise={existingOccurrence}
          maxOrder={9}
          definitions={[benchDefinition]}
          onSave={onSave}
          onCancel={onCancel}
        />
      );

      const weightInput = numberInputs(container)[1];
      fireEvent.change(weightInput, { target: { value: "140" } });
      fireEvent.blur(weightInput);

      fireEvent.click(screen.getByRole("button", { name: "Save" }));

      const result = onSave.mock.calls[0][0] as ExerciseEditorResult;
      if (result.kind !== "existing") throw new Error("expected kind 'existing'");
      expect(result.weight).toBe(140);
    });

    it("switching the picker to '+ New Exercise' reveals the name and metadata fields again", () => {
      const { container } = render(
        <ExerciseEditor
          exercise={existingOccurrence}
          maxOrder={9}
          definitions={[benchDefinition]}
          onSave={onSave}
          onCancel={onCancel}
        />
      );

      const picker = selects(container)[0];
      fireEvent.change(picker, { target: { value: "__new__" } });

      expect(screen.getByPlaceholderText("e.g. Bench Press")).toBeInTheDocument();
    });

    it("saves skipWarmup when Skip Warm-Up Sets is checked, and round-trips it", () => {
      const { unmount } = render(
        <ExerciseEditor exercise={existingOccurrence} maxOrder={9} definitions={[benchDefinition]} onSave={onSave} onCancel={onCancel} />
      );
      const box = screen.getByLabelText("Skip Warm-Up Sets") as HTMLInputElement;
      expect(box.checked).toBe(false);
      fireEvent.click(box);
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
      const saved = onSave.mock.calls[0][0] as ExerciseEditorResult;
      if (saved.kind !== "existing") throw new Error("expected kind 'existing'");
      expect(saved.occurrence.skipWarmup).toBe(true);
      unmount();

      render(
        <ExerciseEditor exercise={{ ...existingOccurrence, skipWarmup: true }} maxOrder={9} definitions={[benchDefinition]} onSave={onSave} onCancel={onCancel} />
      );
      expect((screen.getByLabelText("Skip Warm-Up Sets") as HTMLInputElement).checked).toBe(true);
      fireEvent.click(screen.getByLabelText("Skip Warm-Up Sets"));
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
      const cleared = onSave.mock.calls[1][0] as ExerciseEditorResult;
      if (cleared.kind !== "existing") throw new Error("expected kind 'existing'");
      expect(cleared.occurrence.skipWarmup).toBeUndefined();
    });

    it("doesn't offer Skip Warm-Up Sets on a warm-up exercise", () => {
      render(
        <ExerciseEditor exercise={{ ...existingOccurrence, phase: "warmup" }} maxOrder={9} definitions={[benchDefinition]} onSave={onSave} onCancel={onCancel} />
      );
      expect(screen.queryByLabelText("Skip Warm-Up Sets")).toBeNull();
    });

    it("pre-checks Skip Rest Before Next Exercise when the occurrence has restAfter:false, and preserves it untouched", () => {
      const noRestOccurrence: Exercise = { ...existingOccurrence, restAfter: false };
      render(
        <ExerciseEditor
          exercise={noRestOccurrence}
          maxOrder={9}
          definitions={[benchDefinition]}
          onSave={onSave}
          onCancel={onCancel}
        />
      );

      // Save without touching the toggle — the pre-checked state should round-trip.
      fireEvent.click(screen.getByRole("button", { name: "Save" }));

      const result = onSave.mock.calls[0][0] as ExerciseEditorResult;
      if (result.kind !== "existing") throw new Error("expected kind 'existing'");
      expect(result.occurrence.restAfter).toBe(false);
    });

    it("clearing Skip Rest Before Next Exercise on a restAfter:false occurrence restores normal rest", () => {
      const noRestOccurrence: Exercise = { ...existingOccurrence, restAfter: false };
      const { container } = render(
        <ExerciseEditor
          exercise={noRestOccurrence}
          maxOrder={9}
          definitions={[benchDefinition]}
          onSave={onSave}
          onCancel={onCancel}
        />
      );

      // Toggle order when editing an existing definition (Time Based/Unilateral
      // are new-exercise-only): Final Set AMRAP, Skip Rest Before Next Exercise.
      const [, skipRestToggle] = toggleButtons(container);
      fireEvent.click(skipRestToggle);

      fireEvent.click(screen.getByRole("button", { name: "Save" }));

      const result = onSave.mock.calls[0][0] as ExerciseEditorResult;
      if (result.kind !== "existing") throw new Error("expected kind 'existing'");
      expect(result.occurrence.restAfter).toBeUndefined();
    });
  });

  // ── equipment photo scan ─────────────────────────────────────────────────

  describe("scanning an equipment photo", () => {
    const analysis: EquipmentAnalysis = {
      name: "Seated Cable Row", equipmentType: "dumbbell", equipmentDetail: null,
      muscleGroups: ["back", "biceps"], isUnilateral: true, isTimeBased: false,
      suggestedWeight: 30, reasoning: "Based on your Dumbbell Row at 35 lbs",
    };

    function renderWithScan(onScanPhoto?: () => Promise<EquipmentAnalysis>) {
      return render(
        <ErrorProvider>
          <ExerciseEditor exercise={null} maxOrder={0} definitions={[]} onSave={onSave} onCancel={onCancel} onScanPhoto={onScanPhoto} />
        </ErrorProvider>
      );
    }
    function pick() {
      const input = document.querySelector('input[type="file"]') as HTMLInputElement;
      fireEvent.change(input, { target: { files: [new File(["x"], "row.jpg", { type: "image/jpeg" })] } });
    }

    it("offers no photo upload when scanning isn't available", () => {
      renderWithScan(undefined);
      expect(document.querySelector('input[type="file"]')).toBeNull();
    });

    it("fills in the new exercise and its suggested working weight from the photo", async () => {
      renderWithScan(vi.fn().mockResolvedValue(analysis));
      pick();

      await waitFor(() => expect((screen.getByPlaceholderText("e.g. Bench Press") as HTMLInputElement).value).toBe("Seated Cable Row"));
      expect((screen.getByPlaceholderText("e.g. Chest, Triceps") as HTMLInputElement).value).toBe("back, biceps");

      fireEvent.click(screen.getByRole("button", { name: "Add" }));
      const result = onSave.mock.calls[0][0] as ExerciseEditorResult;
      if (result.kind !== "new") throw new Error("expected kind 'new'");
      expect(result.definition).toMatchObject({
        name: "Seated Cable Row", equipmentType: "dumbbell", isUnilateral: true, currentWeight: 30,
        muscleGroups: ["back", "biceps"],
      });
    });

    it("is hidden when editing an existing library exercise", () => {
      render(
        <ErrorProvider>
          <ExerciseEditor exercise={existingOccurrence} maxOrder={0} definitions={[benchDefinition]} onSave={onSave} onCancel={onCancel}
            onScanPhoto={vi.fn()} />
        </ErrorProvider>
      );
      expect(document.querySelector('input[type="file"]')).toBeNull();
    });
  });
});
