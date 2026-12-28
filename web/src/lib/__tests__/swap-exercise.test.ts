import { describe, expect, it } from "vitest";
import type { ActiveSession, CompletedSet, ExerciseDefinition, ResolvedExercise, WorkoutSessionDoc } from "../types";
import { canDoLater, doLater, replacementDefinition, swapExercise } from "../swap-exercise";

const row = (id: string, order: number, o: Partial<ResolvedExercise> = {}): ResolvedExercise => ({
  id, definitionId: id, order, name: id, phase: "main", sets: 3, repMin: 8, repMax: { type: "count", value: 10 },
  restSeconds: 60, notes: "elbows in", muscleGroups: [id], equipmentType: "bodyweight", equipmentDetail: null,
  progressionRule: "add_5lb", isUnilateral: false, isTimeBased: false, currentWeight: 0, hardStreak: 0, ...o,
});
const def = (id: string, o: Partial<ExerciseDefinition> = {}): ExerciseDefinition => ({
  id, name: id, muscleGroups: ["chest"], equipmentType: "barbell_45", equipmentDetail: null, progressionRule: "add_5lb",
  isUnilateral: false, isTimeBased: false, currentWeight: 135, hardStreak: 0, createdAt: new Date(0), updatedAt: new Date(0), ...o,
});
const set = (name: string, exerciseOrder: number, setNumber: number, o: Partial<CompletedSet> = {}): CompletedSet => ({
  id: `${name}-${setNumber}`, exerciseName: name, definitionId: name, exerciseOrder, setNumber, targetWeight: 0, actualWeight: 0,
  targetReps: 8, actualReps: 8, completed: true, timestamp: new Date(0), notes: null, ...o,
});
const session = (exercises: ResolvedExercise[], o: Partial<ActiveSession> = {}): ActiveSession => ({
  workout: { id: "w", programId: "p", programName: "P", week: 1, dayOfWeek: "Monday", exercises },
  resolvedWeights: {}, currentExerciseIndex: 0, currentSetNumber: 1, completedSets: [], isResting: false,
  restTimeRemaining: 0, startTime: new Date(), prsAchieved: [], ...o,
});
const names = (s: { workout: { exercises: ResolvedExercise[] } }) => s.workout.exercises.map((e) => `${e.name}${e.phase === "warmup" ? ":w" : ""}`);

describe("swapExercise", () => {
  it("replaces an untouched exercise, carrying the schedule but not its notes", () => {
    const out = swapExercise(session([row("a", 1, { restAfter: 30, lastSetAmrap: true }), row("b", 2)]), def("x", { warmup: "none" }));
    expect(names(out)).toEqual(["x", "b"]);
    const x = out.workout.exercises[0];
    expect(x).toMatchObject({ order: 1, sets: 3, repMin: 8, restSeconds: 60, restAfter: 30, lastSetAmrap: true, notes: null });
    expect(out.resolvedWeights[x.id]).toBe(135);
  });

  it("keeps logged sets under the original and moves later sets' order with their exercise", () => {
    const out = swapExercise(session([row("z", 1), row("a", 2), row("b", 3)], {
      currentExerciseIndex: 1, currentSetNumber: 2, completedSets: [set("z", 1, 1), set("a", 2, 1)],
    }), def("x", { warmup: "none" }));
    expect(names(out)).toEqual(["z", "a", "x", "b"]);
    expect(out.workout.exercises[1]).toMatchObject({ swappedOut: true, sets: 1 });
    expect(out.workout.exercises.map((e) => e.order)).toEqual([1, 2, 3, 4]);
    expect(out.completedSets.map((s) => s.exerciseOrder)).toEqual([1, 2]);
    expect([out.currentExerciseIndex, out.currentSetNumber]).toEqual([2, 1]);
  });

  it("swapping during a warm-up replaces the whole lift, with warm-ups for the new one", () => {
    const out = swapExercise(session([
      row("a-w1", 1, { definitionId: "a", name: "a", phase: "warmup", sets: 1 }),
      row("a-w2", 2, { definitionId: "a", name: "a", phase: "warmup", sets: 1 }),
      row("a", 3), row("b", 4),
    ], { currentExerciseIndex: 1, completedSets: [set("a", 1, 1)] }), def("x"));
    const n = names(out);
    expect(n[0]).toBe("a:w");
    expect(n[1]).toBe("x:w");
    expect(n.slice(-2)).toEqual(["x", "b"]);
    expect(n.filter((v) => v === "a")).toEqual([]);
    expect(out.currentExerciseIndex).toBe(1);
    expect(out.workout.exercises.find((e) => e.name === "x" && e.phase === "main")!.sets).toBe(3);
  });

  it("uses default targets when swapping between reps and time", () => {
    const out = swapExercise(session([row("a", 1)]), def("plank", { isTimeBased: true, equipmentType: "bodyweight", currentWeight: 0 }));
    expect(out.workout.exercises[0]).toMatchObject({ repMin: 30, repMax: { type: "count", value: 30 } });
  });
});

describe("doLater", () => {
  it("moves the exercise after the next lift and its warm-ups, with its logged sets", () => {
    const s = session([row("a", 1), row("bw", 2, { definitionId: "b", name: "b", phase: "warmup" }), row("b", 3), row("c", 4)],
      { currentSetNumber: 2, completedSets: [set("a", 1, 1)] });
    const out = doLater(s);
    expect(names(out)).toEqual(["b:w", "b", "a", "c"]);
    expect(out.completedSets[0].exerciseOrder).toBe(3);
    expect([out.currentExerciseIndex, out.currentSetNumber]).toEqual([0, 1]);
  });

  it("takes its own warm-ups along, even when they aren't adjacent", () => {
    const w = (id: string, order: number) => row(`${id}w`, order, { definitionId: id, name: id, phase: "warmup" });
    expect(names(doLater(session([w("a", 1), w("b", 2), row("a", 3), row("b", 4)])))).toEqual(["b:w", "b", "a:w", "a"]);
  });

  it("isn't available in a workout with no exercises", () => {
    expect(canDoLater(session([]))).toBe(false);
  });

  it("isn't available on the last exercise", () => {
    const s = session([row("a", 1)]);
    expect(canDoLater(s)).toBe(false);
    expect(() => doLater(s)).toThrow();
  });
});

describe("replacementDefinition", () => {
  const history = [{
    id: "s", programId: "", programName: "", week: 1, dayOfWeek: "", date: new Date(), completed: true, durationSeconds: 0,
    sets: [set("x", 1, 1, { actualWeight: 155, rating: "easy" })],
  }] as WorkoutSessionDoc[];

  it("prefers the program's weight, then the weight last lifted, then the library's", () => {
    const program = { weights: { x: { currentWeight: 145, hardStreak: 1 } } };
    expect(replacementDefinition(def("x"), program, history, undefined).currentWeight).toBe(145);
    expect(replacementDefinition(def("x"), { weights: {} }, history, undefined).currentWeight).toBe(155);
    expect(replacementDefinition(def("x"), undefined, [], undefined).currentWeight).toBe(135);
  });
});
