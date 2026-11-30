import { describe, it, expect, vi, beforeEach } from "vitest";
import type { CompletedSet, ExerciseDefinition, Workout, WorkoutSessionDoc } from "../types";
import { DEFAULT_EQUIPMENT_CONFIG } from "../equipment-calculator";

const { getAllWorkoutsForProgram, getSession, updateProgramExerciseWeight, setSessionProgressionChanges } = vi.hoisted(() => ({
  getAllWorkoutsForProgram: vi.fn(),
  getSession: vi.fn(),
  updateProgramExerciseWeight: vi.fn(),
  setSessionProgressionChanges: vi.fn(),
}));
vi.mock("../firestore", () => ({ getAllWorkoutsForProgram, getSession, updateProgramExerciseWeight, setSessionProgressionChanges }));

import { addedExerciseProgression, progressAddedExercise } from "../finished-workout-extra";

const curl: ExerciseDefinition = {
  id: "curl", name: "DB Curl", muscleGroups: [], equipmentType: "powerblock", equipmentDetail: null,
  progressionRule: "add_5lb", isUnilateral: false, isTimeBased: false, currentWeight: 25, hardStreak: 0,
  createdAt: new Date(0), updatedAt: new Date(0),
};

const set = (n: number, weight: number, reps: number, rating?: CompletedSet["rating"]): CompletedSet => ({
  id: `s${n}`, exerciseName: "DB Curl", definitionId: "curl", exerciseOrder: 9, setNumber: n,
  targetWeight: weight, actualWeight: weight, targetReps: reps, actualReps: reps,
  completed: true, timestamp: new Date(0), notes: null, ...(rating ? { rating } : {}),
});

const START = { currentWeight: 25, hardStreak: 0 };

describe("addedExerciseProgression", () => {
  it("moves up from the weight actually used, by the last set's rating", () => {
    expect(addedExerciseProgression(curl, [set(1, 30, 10), set(2, 30, 10, "normal")], START, DEFAULT_EQUIPMENT_CONFIG))
      .toEqual({ currentWeight: 35, hardStreak: 0 });
  });

  it("counts a hard last set toward the hard streak and holds the weight", () => {
    expect(addedExerciseProgression(curl, [set(1, 25, 8, "hard")], START, DEFAULT_EQUIPMENT_CONFIG))
      .toEqual({ currentWeight: 25, hardStreak: 1 });
  });

  it("is null when nothing changes", () => {
    const flat = { ...curl, progressionRule: "none" as const };
    expect(addedExerciseProgression(flat, [set(1, 25, 8, "normal")], START, DEFAULT_EQUIPMENT_CONFIG)).toBeNull();
  });
});

const workout = (definitionIds: string[]): Workout => ({
  id: "w", programId: "p", programName: "P", week: 1, dayOfWeek: "Monday",
  exercises: definitionIds.map((definitionId, i) => ({ id: `e${i}`, definitionId, order: i + 1, phase: "main", sets: 3, repMin: 8, repMax: { type: "count", value: 10 }, restSeconds: 60, notes: null })),
});

describe("progressAddedExercise", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getSession.mockResolvedValue({ id: "s", progressionChanges: [] } as unknown as WorkoutSessionDoc);
  });

  it("progresses the program weight when the exercise is in the program, and records it on the session", async () => {
    getAllWorkoutsForProgram.mockResolvedValue([workout(["squat"]), workout(["curl"])]);
    const change = await progressAddedExercise("u1", { sessionId: "s", programId: "p", definition: curl, sets: [set(1, 30, 10, "normal")], config: DEFAULT_EQUIPMENT_CONFIG });
    expect(updateProgramExerciseWeight).toHaveBeenCalledWith("u1", "p", "curl", 35, 0, undefined);
    expect(change).toEqual({ definitionId: "curl", before: START, after: { currentWeight: 35, hardStreak: 0 } });
    expect(setSessionProgressionChanges).toHaveBeenCalledWith("u1", "s", [change]);
  });

  it("only logs an exercise that isn't in the program", async () => {
    getAllWorkoutsForProgram.mockResolvedValue([workout(["squat"])]);
    const change = await progressAddedExercise("u1", { sessionId: "s", programId: "p", definition: curl, sets: [set(1, 30, 10, "normal")], config: DEFAULT_EQUIPMENT_CONFIG });
    expect(change).toBeNull();
    expect(updateProgramExerciseWeight).not.toHaveBeenCalled();
    expect(setSessionProgressionChanges).not.toHaveBeenCalled();
  });

  it("continues from this workout's earlier change to the same exercise, keeping the original before", async () => {
    getAllWorkoutsForProgram.mockResolvedValue([workout(["curl"])]);
    const earlier = { definitionId: "curl", before: START, after: { currentWeight: 30, hardStreak: 0 } };
    const other = { definitionId: "squat", before: { currentWeight: 100, hardStreak: 0 }, after: { currentWeight: 105, hardStreak: 0 } };
    getSession.mockResolvedValue({ id: "s", progressionChanges: [other, earlier] } as unknown as WorkoutSessionDoc);
    const change = await progressAddedExercise("u1", { sessionId: "s", programId: "p", definition: curl, sets: [set(1, 30, 8, "hard")], config: DEFAULT_EQUIPMENT_CONFIG });
    expect(change).toEqual({ definitionId: "curl", before: START, after: { currentWeight: 30, hardStreak: 1 } });
    expect(setSessionProgressionChanges).toHaveBeenCalledWith("u1", "s", [other, change]);
  });
});
