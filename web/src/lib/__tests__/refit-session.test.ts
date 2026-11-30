import { describe, it, expect } from "vitest";
import { DEFAULT_EQUIPMENT_CONFIG } from "../equipment-calculator";
import { rampWarmups } from "../warmup-ramp";
import { DEFAULT_WARMUP_RULES } from "../warmup-rules";
import { refitSession } from "../refit-session";
import type { ActiveSession, CompletedSet, ResolvedExercise, UserEquipmentConfig } from "../types";

function ex(overrides: Partial<ResolvedExercise>): ResolvedExercise {
  return {
    id: "e", definitionId: "def", order: 1, name: "Lift", phase: "main",
    equipmentType: "kettlebell", equipmentDetail: null, muscleGroups: [],
    sets: 3, repMin: 8, repMax: { type: "count", value: 10 }, restSeconds: 90,
    progressionRule: "add_5lb", isUnilateral: false, isTimeBased: false, notes: null,
    currentWeight: 0, hardStreak: 0,
    ...overrides,
  };
}

const config = (o: Partial<UserEquipmentConfig> = {}): UserEquipmentConfig => ({ ...DEFAULT_EQUIPMENT_CONFIG, ...o });

// A session as startWorkout builds it: warm-ups ramped from `exercises`, weights from each row.
function startSession(exercises: ResolvedExercise[], cfg: UserEquipmentConfig): ActiveSession {
  const ramped = rampWarmups(exercises, cfg, DEFAULT_WARMUP_RULES);
  return {
    workout: { id: "w", programId: "p", programName: "P", week: 1, dayOfWeek: "Monday", exercises: ramped },
    resolvedWeights: Object.fromEntries(ramped.map((e) => [e.id, e.currentWeight])),
    currentExerciseIndex: 0, currentSetNumber: 1, completedSets: [], isResting: false,
    restTimeRemaining: 0, startTime: new Date(0), prsAchieved: [],
  };
}

const done = (e: ResolvedExercise, setNumber: number, weight: number): CompletedSet => ({
  id: `${e.id}-${setNumber}`, exerciseName: e.name, exerciseOrder: e.order, setNumber,
  targetWeight: weight, actualWeight: weight, targetReps: e.repMin, actualReps: e.repMin,
  completed: true, timestamp: new Date(0), notes: null,
});

const swing = ex({ id: "swing", definitionId: "swing", name: "KB Swing", currentWeight: 53, warmup: "none" });
const goblet = ex({ id: "goblet", definitionId: "goblet", name: "Goblet Squat", currentWeight: 35, warmup: "none" });
const ROWS = [swing, goblet].map((e, i) => ({ ...e, order: i + 1 }));
const KB = config({ kettlebells: [35, 53] });

describe("refitSession", () => {
  it("snaps a remaining weight the new equipment can't make down to the nearest it can", () => {
    const session = startSession(ROWS, KB);
    const refit = refitSession(session, config({ kettlebells: [26, 35, 44] }), DEFAULT_WARMUP_RULES);
    expect(refit.resolvedWeights.swing).toBe(44);
    expect(refit.resolvedWeights.goblet).toBe(35);
  });

  it("uses the lightest load when everything is heavier than the planned weight", () => {
    const session = startSession(ROWS, KB);
    const refit = refitSession(session, config({ kettlebells: [44, 62] }), DEFAULT_WARMUP_RULES);
    expect(refit.resolvedWeights.goblet).toBe(44);
  });

  it("leaves finished exercises and logged sets alone", () => {
    const session = startSession(ROWS, KB);
    const [first] = session.workout.exercises;
    const mid: ActiveSession = {
      ...session, currentExerciseIndex: 1,
      completedSets: [1, 2, 3].map((n) => done(first, n, 53)),
    };
    const refit = refitSession(mid, config({ kettlebells: [26, 44] }), DEFAULT_WARMUP_RULES);
    expect(refit.resolvedWeights.swing).toBe(53);
    expect(refit.completedSets).toEqual(mid.completedSets);
    expect(refit.resolvedWeights.goblet).toBe(26);
  });

  it("re-fits the rest of the exercise in progress without moving it", () => {
    const session = startSession(ROWS, KB);
    const [first] = session.workout.exercises;
    const mid: ActiveSession = { ...session, currentSetNumber: 2, completedSets: [done(first, 1, 53)] };
    const refit = refitSession(mid, config({ kettlebells: [35, 44] }), DEFAULT_WARMUP_RULES);
    expect(refit.currentExerciseIndex).toBe(0);
    expect(refit.currentSetNumber).toBe(2);
    expect(refit.workout.exercises[0]).toMatchObject({ id: "swing", order: first.order });
    expect(refit.resolvedWeights.swing).toBe(44);
  });

  it("rebuilds warm-ups for lifts not started yet from the new equipment", () => {
    const bench = ex({ id: "bench", definitionId: "bench", name: "Bench Press", equipmentType: "barbell_45", currentWeight: 135 });
    const session = startSession([bench], DEFAULT_EQUIPMENT_CONFIG);
    // No 5s or 2.5s any more: the 40/60/80% steps have to land on 10 lb jumps.
    const noSmallPlates = config({ plates: DEFAULT_EQUIPMENT_CONFIG.plates.filter((p) => p.weight >= 10) });
    const refit = refitSession(session, noSmallPlates, DEFAULT_WARMUP_RULES);
    const expected = rampWarmups([bench], noSmallPlates, DEFAULT_WARMUP_RULES);
    expect(refit.workout.exercises.map((e) => [e.id, e.currentWeight])).toEqual(expected.map((e) => [e.id, e.currentWeight]));
    expect(refit.workout.exercises.map((e) => e.order)).toEqual(expected.map((_, i) => i + 1));
  });

  it("doesn't add a second warm-up for a lift whose warm-up has begun", () => {
    const bench = ex({ id: "bench", definitionId: "bench", name: "Bench Press", equipmentType: "barbell_45", currentWeight: 135 });
    const session = startSession([bench], DEFAULT_EQUIPMENT_CONFIG);
    const [firstWarmup] = session.workout.exercises;
    const mid: ActiveSession = { ...session, currentExerciseIndex: 1, completedSets: [done(firstWarmup, 1, 45)] };
    const refit = refitSession(mid, DEFAULT_EQUIPMENT_CONFIG, DEFAULT_WARMUP_RULES);
    expect(refit.workout.exercises.map((e) => e.id)).toEqual(session.workout.exercises.map((e) => e.id));
  });

  it("switches an exercise's equipment for the rest of the workout", () => {
    const session = startSession(ROWS, KB);
    const refit = refitSession(session, config({ fixedDumbbells: [30, 50] }), DEFAULT_WARMUP_RULES, {
      switches: [{ definitionId: "swing", fields: { equipmentType: "dumbbell", equipmentItemId: null, machineId: null }, todayOnly: false }],
    });
    const row = refit.workout.exercises.find((e) => e.id === "swing")!;
    expect(row.equipmentType).toBe("dumbbell");
    expect(row.progressionRule).toBe("add_5lb");
    expect(refit.resolvedWeights.swing).toBe(50);
  });

  it("doesn't progress the program weight from a one-off switch", () => {
    const session = startSession(ROWS, KB);
    const refit = refitSession(session, KB, DEFAULT_WARMUP_RULES, {
      switches: [{ definitionId: "swing", fields: { equipmentType: "dumbbell", equipmentItemId: null, machineId: null }, todayOnly: true }],
    });
    expect(refit.workout.exercises.find((e) => e.id === "swing")!.progressionRule).toBe("none");
  });

  it("drops the weight when switching to equipment with no load", () => {
    const session = startSession(ROWS, KB);
    const refit = refitSession(session, KB, DEFAULT_WARMUP_RULES, {
      switches: [{ definitionId: "goblet", fields: { equipmentType: "bodyweight", equipmentItemId: null, machineId: null }, todayOnly: false }],
    });
    expect(refit.resolvedWeights.goblet).toBe(0);
  });

  it("follows a gym machine's new weights", () => {
    const press = ex({ id: "press", definitionId: "press", name: "Chest Press", equipmentType: "machine", machineId: "m1", weightOptions: [50, 60, 70], currentWeight: 70, warmup: "none" });
    const session = startSession([press], KB);
    const refit = refitSession(session, KB, DEFAULT_WARMUP_RULES, {
      machines: [{ id: "m1", name: "Chest", plates: [45, 65, 85], createdAt: new Date(0), updatedAt: new Date(0) }],
    });
    expect(refit.workout.exercises[0].weightOptions).toEqual([45, 65, 85]);
    expect(refit.resolvedWeights.press).toBe(65);
  });

  it("caps assisted pull-up bands at what you own", () => {
    const pullup = ex({ id: "pu", definitionId: "pu", name: "Assisted Pull-up", equipmentType: "assisted_pullup", currentWeight: 3, warmup: "none" });
    const session = startSession([pullup], KB);
    const refit = refitSession(session, config({ assistedPullupBands: 2 }), DEFAULT_WARMUP_RULES);
    expect(refit.resolvedWeights.pu).toBe(2);
  });
});
