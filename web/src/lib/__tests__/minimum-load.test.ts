import { describe, it, expect } from "vitest";
import { DEFAULT_EQUIPMENT_CONFIG } from "../equipment-calculator";
import { isWeighted, raiseUnsetWeights } from "../minimum-load";
import { computeNextWeight, roundDownToAchievable } from "../progression-service";
import type { CompletedSet, ResolvedExercise, UserEquipmentConfig } from "../types";

const config: UserEquipmentConfig = {
  ...DEFAULT_EQUIPMENT_CONFIG,
  kettlebells: [15, 25],
  items: [{ id: "arc", name: "FitArc", kind: "plate_loaded", baseWeight: 0, sides: 1 }, { id: "mat", name: "Mat", kind: "none" }],
};
const ex = (o: Partial<ResolvedExercise>): ResolvedExercise => ({
  id: "e", definitionId: "d", order: 1, name: "Lift", phase: "main", equipmentType: "barbell_45", equipmentDetail: null,
  muscleGroups: [], sets: 3, repMin: 8, repMax: { type: "count", value: 8 }, restSeconds: 60, progressionRule: "add_5lb",
  isUnilateral: false, isTimeBased: false, notes: null, currentWeight: 0, hardStreak: 2, ...o,
});
const hard: CompletedSet = {
  id: "s", exerciseName: "Lift", exerciseOrder: 1, setNumber: 3, targetWeight: 5, actualWeight: 5, targetReps: 8, actualReps: 8,
  completed: true, timestamp: new Date(), notes: null, rating: "hard",
};

describe("weighted equipment is never at 0 lb", () => {
  it("knows which equipment carries a weight", () => {
    for (const equipmentType of ["barbell_45", "powerblock", "dumbbell", "kettlebell", "machine", "pulley"] as const) {
      expect(isWeighted(ex({ equipmentType }), config), equipmentType).toBe(true);
    }
    for (const equipmentType of ["bodyweight", "band", "loop_band", "gripper", "assisted_pullup"] as const) {
      expect(isWeighted(ex({ equipmentType }), config), equipmentType).toBe(false);
    }
    expect(isWeighted(ex({ equipmentType: "machine", equipmentItemId: "mat" }), config)).toBe(false);
  });

  it("starts a weighted exercise with no weight at the lightest load of its equipment", () => {
    const list = raiseUnsetWeights([
      ex({}),
      ex({ equipmentType: "powerblock" }),
      ex({ equipmentType: "kettlebell" }),
      ex({ equipmentType: "machine", equipmentItemId: "arc" }),
      ex({ equipmentType: "machine", weightOptions: [20, 40] }),
    ], config);
    expect(list.map((e) => e.currentWeight)).toEqual([45, 5, 15, 0.5, 20]);
  });

  it("leaves set weights, unweighted equipment and equipment with no known loads alone", () => {
    const list = [ex({ equipmentType: "powerblock", currentWeight: 2 }), ex({ equipmentType: "bodyweight" }), ex({ equipmentType: "machine" })];
    expect(raiseUnsetWeights(list, config)).toEqual(list);
  });

  it("starts the Spud pulley at your lightest plate", () => {
    const withQuarter = { ...config, plates: [{ weight: 5, totalOwned: 2 }, { weight: 0.25, totalOwned: 1 }] };
    const pulley = ex({ equipmentType: "pulley" });
    expect(raiseUnsetWeights([pulley], withQuarter)[0].currentWeight).toBe(0.25);
    expect(raiseUnsetWeights([pulley], config)[0].currentWeight).toBe(0.5); // no quarter plate owned
    expect(roundDownToAchievable(0, pulley, withQuarter)).toBe(0.25);
  });

  it("lists a 0.25 lb plate, owned by nobody until they add it", () => {
    expect(DEFAULT_EQUIPMENT_CONFIG.plates.find((p) => p.weight === 0.25)).toEqual({ weight: 0.25, totalOwned: 0 });
  });

  it("never progresses down to 0", () => {
    const db = ex({ equipmentType: "powerblock", currentWeight: 5 });
    expect(computeNextWeight(db, hard, config).currentWeight).toBe(5);
    expect(computeNextWeight(ex({ equipmentType: "kettlebell", currentWeight: 5 }), hard, config).currentWeight).toBe(15);
    const arc = ex({ equipmentType: "machine", equipmentItemId: "arc", currentWeight: 0.5, progressionRule: "add_weight" });
    expect(computeNextWeight(arc, hard, config).currentWeight).toBe(0.5);
    expect(roundDownToAchievable(0, ex({}), config)).toBe(45);
    expect(roundDownToAchievable(0, ex({ equipmentType: "assisted_pullup" }), config)).toBe(0);
  });
});
