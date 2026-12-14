// @vitest-environment node
import { describe, it, expect, beforeEach } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { FirestoreRest } from "../firestore-rest";
import { WorkoutStore } from "../workout-store";
import { registerWorkoutTools, parseDate, weekdayOf } from "../tools";
import { FakeFirestore } from "./fake-firestore";

const U = "users/u1";
let fake: FakeFirestore;
let client: Client;

function benchSet(id: string, weight: number, reps: number, setNumber = 1) {
  return {
    id, exerciseName: "Bench Press", definitionId: "d-bench", exerciseOrder: 1, setNumber, targetWeight: weight, actualWeight: weight,
    targetReps: reps, actualReps: reps, completed: true, timestamp: new Date("2026-12-01T12:00:00Z"), notes: null, rating: "normal", phase: "main",
  };
}

function day(week: number) {
  return {
    programId: "p1", programName: "Strength", week, dayOfWeek: "Monday",
    exercises: [{ id: `e-bench-${week}`, definitionId: "d-bench", order: 1, phase: "main", sets: 3, repMin: 6, repMax: { type: "count", value: 8 }, restSeconds: 120, notes: null }],
  };
}

beforeEach(async () => {
  fake = new FakeFirestore();
  fake.seed(`${U}/settings/prefs`, { currentWeeks: { p1: 2 }, defaultRestSeconds: 90, soundEnabled: true });
  fake.seed(`${U}/programs/p1`, { name: "Strength", totalWeeks: 4, createdAt: new Date("2026-11-01"), archived: false, weights: { "d-bench": { currentWeight: 185, hardStreak: 0 } } });
  const def = { equipmentDetail: null, progressionRule: "add_5lb", isUnilateral: false, isTimeBased: false, currentWeight: 135, hardStreak: 0, createdAt: new Date(), updatedAt: new Date() };
  fake.seed(`${U}/exerciseDefinitions/d-bench`, { ...def, name: "Bench Press", equipmentType: "barbell_45", muscleGroups: ["Chest"] });
  fake.seed(`${U}/exerciseDefinitions/d-row`, { ...def, name: "Dumbbell Row", equipmentType: "dumbbell", muscleGroups: ["Back"], currentWeight: 60 });
  fake.seed(`${U}/workouts/p1_2_Monday`, day(2));
  fake.seed(`${U}/workouts/p1_3_Monday`, day(3));
  fake.seed(`${U}/sessions/s-old`, {
    programId: "p1", programName: "Strength", week: 1, dayOfWeek: "Monday", date: new Date("2026-12-01T12:00:00Z"), completed: true, durationSeconds: 3000,
    sets: [benchSet("set-a", 175, 8), benchSet("set-b", 175, 8, 2)],
    progressionChanges: [{ definitionId: "d-bench", before: { currentWeight: 175, hardStreak: 0 }, after: { currentWeight: 185, hardStreak: 0 } }],
  });
  fake.seed(`${U}/settings/lastPerformance`, {
    version: 1, entries: { "bench press": { sessionId: "s-old", dateMs: Date.parse("2026-12-01T12:00:00Z"), sets: [benchSet("set-a", 175, 8)] } },
  });
  fake.seed(`${U}/personalRecords/Bench Press_weight`, { exerciseName: "Bench Press", recordType: "weight", value: 180, date: new Date("2026-11-20") });

  const server = new McpServer({ name: "test", version: "0" });
  registerWorkoutTools(server, new WorkoutStore(new FirestoreRest({ projectId: "p", idToken: "tok", fetchFn: fake.fetch }), "u1"));
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  client = new Client({ name: "test-client", version: "0" });
  await client.connect(b);
});

async function call(name: string, args: Record<string, unknown> = {}) {
  const res = (await client.callTool({ name, arguments: args })) as { content: { text: string }[]; isError?: boolean };
  const text = res.content[0].text;
  if (res.isError) return { error: text };
  return JSON.parse(text);
}

describe("dates", () => {
  it("stores a plain date at noon UTC and names its weekday", () => {
    expect(parseDate("2026-12-14").toISOString()).toBe("2026-12-14T12:00:00.000Z");
    expect(weekdayOf("2026-12-14", parseDate("2026-12-14"))).toBe("Monday");
  });
  it("rejects a bad date", () => {
    expect(() => parseDate("yesterday")).toThrow(/Invalid date/);
  });
});

describe("tool list", () => {
  it("offers reads, writes, and deletes only for logged workouts", async () => {
    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name);
    expect(names).toEqual(expect.arrayContaining(["list_programs", "get_program_week", "log_workout", "update_session", "delete_session", "update_planned_exercise"]));
    const destructive = tools.filter((t) => t.annotations?.destructiveHint).map((t) => t.name).sort();
    expect(destructive).toEqual(["delete_session", "delete_session_exercise"]);
    expect(names.some((n) => /delete_(program|measurement|exercise$)/.test(n))).toBe(false);
  });
});

describe("reading", () => {
  it("lists programs with their current week", async () => {
    expect(await call("list_programs")).toEqual([{ programId: "p1", name: "Strength", totalWeeks: 4, currentWeek: 2, archived: false }]);
  });

  it("shows the current week's plan with the program's working weight", async () => {
    const week = await call("get_program_week", { programId: "p1" });
    expect(week.week).toBe(2);
    expect(week.days[0].exercises[0]).toMatchObject({ exerciseId: "e-bench-2", name: "Bench Press", sets: 3, reps: "6-8", weight: 185 });
  });

  it("explains an unknown program id", async () => {
    expect((await call("get_program_week", { programId: "nope" })).error).toMatch(/No program with id "nope"/);
  });

  it("summarises logged sessions", async () => {
    const [s] = await call("list_sessions");
    expect(s).toMatchObject({ sessionId: "s-old", program: "Strength", exercises: [{ name: "Bench Press", sets: "175x8, 175x8" }] });
  });
});

describe("log_workout", () => {
  it("logs a program day, updates the last-performance summary and records PRs", async () => {
    const res = await call("log_workout", {
      date: "2026-12-14", programId: "p1", durationMinutes: 45,
      exercises: [{ name: "bench press", sets: [{ weight: 190, reps: 5 }, { weight: 190, reps: 5, rating: "hard" }] }],
    });
    expect(res.error).toBeUndefined();
    const saved = fake.read(`${U}/sessions/${res.sessionId}`)!;
    expect(saved).toMatchObject({ programId: "p1", programName: "Strength", week: 2, dayOfWeek: "Monday", completed: true, durationSeconds: 2700 });
    const sets = saved.sets as Record<string, unknown>[];
    expect(sets[1]).toMatchObject({ exerciseName: "Bench Press", definitionId: "d-bench", actualWeight: 190, actualReps: 5, rating: "hard", setNumber: 2, equipmentType: "barbell_45" });

    const summary = fake.read(`${U}/settings/lastPerformance`) as { entries: Record<string, { sessionId: string }> };
    expect(summary.entries["bench press"].sessionId).toBe(res.sessionId);

    expect(res.newPRs).toContainEqual({ exerciseName: "Bench Press", type: "weight", value: 190, previousBest: 180 });
    expect(fake.read(`${U}/personalRecords/Bench Press_weight`)).toMatchObject({ value: 190 });
    // Program weights are not progressed by logging.
    expect((fake.read(`${U}/programs/p1`) as { weights: Record<string, { currentWeight: number }> }).weights["d-bench"].currentWeight).toBe(185);
  });

  it("logs a custom workout when no program is given", async () => {
    const res = await call("log_workout", { date: "2026-12-12", exercises: [{ name: "Dumbbell Row", sets: [{ weight: 60, reps: 10 }] }] });
    expect(fake.read(`${U}/sessions/${res.sessionId}`)).toMatchObject({ programId: "custom", programName: "Custom Workout", week: 1, dayOfWeek: "Saturday" });
  });

  it("refuses an exercise that isn't in the library and suggests close names", async () => {
    const res = await call("log_workout", { exercises: [{ name: "Bench", sets: [{ weight: 100, reps: 5 }] }] });
    expect(res.error).toMatch(/No exercise named "Bench".*Did you mean: Bench Press/);
    expect([...fake.docs.keys()].filter((k) => k.includes("/sessions/"))).toHaveLength(1);
  });

  it("refuses to log when the account's summary is missing, like the app", async () => {
    fake.docs.delete(`${U}/settings/lastPerformance`);
    const res = await call("log_workout", { exercises: [{ name: "Bench Press", sets: [{ weight: 100, reps: 5 }] }] });
    expect(res.error).toMatch(/last-performance summary is missing/);
  });
});

describe("editing and deleting logged workouts", () => {
  it("corrects a set and rebuilds the summary", async () => {
    const res = await call("update_session", { sessionId: "s-old", sets: [{ setId: "set-b", reps: 6 }], durationMinutes: 40 });
    expect(res).toEqual({ sessionId: "s-old", sets: 2, changed: 1 });
    const saved = fake.read(`${U}/sessions/s-old`) as { sets: { id: string; actualReps: number }[]; durationSeconds: number };
    expect(saved.sets.find((s) => s.id === "set-b")!.actualReps).toBe(6);
    expect(saved.durationSeconds).toBe(2400);
  });

  it("reports an unknown set id without changing anything", async () => {
    expect((await call("update_session", { sessionId: "s-old", sets: [{ setId: "zzz", reps: 1 }] })).error).toMatch(/No set with id zzz/);
  });

  it("adds an exercise to a logged session", async () => {
    await call("add_exercise_to_session", { sessionId: "s-old", exercises: [{ name: "Dumbbell Row", sets: [{ weight: 60, reps: 10 }] }] });
    const sets = (fake.read(`${U}/sessions/s-old`) as { sets: { exerciseName: string; exerciseOrder: number }[] }).sets;
    expect(sets.at(-1)).toMatchObject({ exerciseName: "Dumbbell Row", exerciseOrder: 2 });
  });

  it("deletes a session and undoes the weight change it made", async () => {
    expect(await call("delete_session", { sessionId: "s-old" })).toEqual({ deleted: "s-old" });
    expect(fake.read(`${U}/sessions/s-old`)).toBeUndefined();
    expect((fake.read(`${U}/programs/p1`) as { weights: Record<string, { currentWeight: number }> }).weights["d-bench"].currentWeight).toBe(175);
    expect((fake.read(`${U}/settings/lastPerformance`) as { entries: object }).entries).toEqual({});
  });

  it("removes one exercise from a session", async () => {
    expect(await call("delete_session_exercise", { sessionId: "s-old", exerciseName: "Bench Press" })).toEqual({ sessionId: "s-old", removedSets: 2 });
    expect((fake.read(`${U}/sessions/s-old`) as { sets: unknown[] }).sets).toEqual([]);
  });
});

describe("editing the plan", () => {
  it("changes an exercise in every week of a day", async () => {
    const res = await call("update_planned_exercise", { programId: "p1", week: 2, dayOfWeek: "Monday", exerciseId: "e-bench-2", allWeeks: true, changes: { sets: 4, repMax: "failure" } });
    expect(res).toEqual({ updatedWeeks: [2, 3] });
    for (const w of [2, 3]) {
      const ex = (fake.read(`${U}/workouts/p1_${w}_Monday`) as { exercises: Record<string, unknown>[] }).exercises[0];
      expect(ex).toMatchObject({ sets: 4, repMax: { type: "failure" } });
    }
  });

  it("adds an exercise at a position and renumbers the day", async () => {
    await call("add_planned_exercise", { programId: "p1", week: 2, dayOfWeek: "Monday", exerciseName: "Dumbbell Row", sets: 3, repMin: 10, repMax: 12, position: 1 });
    const exercises = (fake.read(`${U}/workouts/p1_2_Monday`) as { exercises: { definitionId: string; order: number; restSeconds: number }[] }).exercises;
    expect(exercises.map((e) => [e.definitionId, e.order])).toEqual([["d-row", 1], ["d-bench", 2]]);
    expect(exercises[0].restSeconds).toBe(90); // the user's default rest
  });

  it("removes an exercise from one week only", async () => {
    expect(await call("remove_planned_exercise", { programId: "p1", week: 3, dayOfWeek: "Monday", exerciseId: "e-bench-3" })).toEqual({ removedFromWeeks: [3] });
    expect((fake.read(`${U}/workouts/p1_3_Monday`) as { exercises: unknown[] }).exercises).toEqual([]);
    expect((fake.read(`${U}/workouts/p1_2_Monday`) as { exercises: unknown[] }).exercises).toHaveLength(1);
  });

  it("sets a working weight, keeping the hard streak", async () => {
    await call("set_program_weight", { programId: "p1", exerciseName: "Bench Press", weight: 195 });
    expect((fake.read(`${U}/programs/p1`) as { weights: Record<string, unknown> }).weights["d-bench"]).toEqual({ currentWeight: 195, hardStreak: 0 });
  });

  it("renames a program and its workouts and history follow", async () => {
    await call("rename_program", { programId: "p1", name: "Strength v2" });
    expect(fake.read(`${U}/programs/p1`)).toMatchObject({ name: "Strength v2" });
    expect(fake.read(`${U}/workouts/p1_3_Monday`)).toMatchObject({ programName: "Strength v2" });
    expect(fake.read(`${U}/sessions/s-old`)).toMatchObject({ programName: "Strength v2" });
  });

  it("moves to another week, within the program's length", async () => {
    expect(await call("set_current_week", { programId: "p1", week: 3 })).toEqual({ programId: "p1", currentWeek: 3 });
    expect(fake.read(`${U}/settings/prefs`)).toMatchObject({ currentWeeks: { p1: 3 }, defaultRestSeconds: 90 });
    expect((await call("set_current_week", { programId: "p1", week: 9 })).error).toMatch(/has 4 weeks/);
  });
});

describe("exercise library and body", () => {
  it("creates and renames an exercise, refusing duplicates", async () => {
    expect(await call("create_exercise", { name: "Goblet Squat", equipmentType: "kettlebell" })).toEqual({ created: "Goblet Squat" });
    expect((await call("create_exercise", { name: "goblet squat", equipmentType: "kettlebell" })).error).toMatch(/already in the library/);
    await call("update_exercise", { exerciseName: "Goblet Squat", changes: { name: "KB Goblet Squat", muscleGroups: ["Legs"] } });
    const names = (await call("list_exercises")).map((e: { name: string }) => e.name);
    expect(names).toContain("KB Goblet Squat");
  });

  it("logs a body measurement", async () => {
    const { measurementId } = await call("log_body_measurement", { date: "2026-12-14", weight: 201.4, waist: 34 });
    expect(fake.read(`${U}/bodyMeasurements/${measurementId}`)).toMatchObject({ weight: 201.4, waist: 34 });
  });
});

describe("gym machines", () => {
  it("creates a machine with its weights, refusing a duplicate name or too few weights", async () => {
    expect(await call("create_gym_machine", { name: "Lat Pulldown", weights: [30, 10, 20, 42.5] })).toMatchObject({ created: "Lat Pulldown", weights: [10, 20, 30, 42.5] });
    expect((await call("create_gym_machine", { name: "lat pulldown", weights: [10, 20] })).error).toMatch(/already exists/);
    expect((await call("create_gym_machine", { name: "Leg Press", weights: [50] })).error).toMatch(/at least two weights/);
    expect(await call("list_gym_machines")).toEqual([{ name: "Lat Pulldown", weights: [10, 20, 30, 42.5], linkedExercises: [] }]);
  });

  it("creates an exercise on a machine, linked the way the app's editor does", async () => {
    await call("create_gym_machine", { name: "Lat Pulldown", weights: [10, 20, 30] });
    expect(await call("create_exercise", { name: "Pulldown", equipmentType: "machine", machine: "Lat Pulldown", brand: "Life Fitness", muscleGroups: ["Back"] }))
      .toEqual({ created: "Pulldown" });
    const [path] = [...fake.docs.keys()].filter((k) => k.includes("/gymMachines/"));
    const def = [...fake.docs.keys()].filter((k) => k.includes("/exerciseDefinitions/")).map((k) => fake.read(k)!).find((d) => d.name === "Pulldown")!;
    expect(def).toMatchObject({ equipmentType: "machine", machineId: path.split("/").at(-1), weightOptions: [10, 20, 30], brand: "Life Fitness", progressionRule: "add_weight" });
    expect(await call("list_gym_machines")).toEqual([{ name: "Lat Pulldown", weights: [10, 20, 30], linkedExercises: ["Pulldown"] }]);
  });

  it("refuses an unknown machine", async () => {
    expect((await call("create_exercise", { name: "Pulldown", equipmentType: "machine", machine: "Nope" })).error).toMatch(/No gym machine named "Nope"/);
  });

  it("links an existing exercise to a machine", async () => {
    await call("create_gym_machine", { name: "Row Machine", weights: [20, 40, 60] });
    await call("update_exercise", { exerciseName: "Dumbbell Row", changes: { machine: "Row Machine" } });
    expect(fake.read(`${U}/exerciseDefinitions/d-row`)).toMatchObject({ equipmentType: "machine", weightOptions: [20, 40, 60] });
  });

  it("renames a machine and changes its weights, and linked exercises follow", async () => {
    await call("create_gym_machine", { name: "Lat Pulldown", weights: [10, 20, 30] });
    await call("create_exercise", { name: "Pulldown", equipmentType: "machine", machine: "Lat Pulldown" });
    expect(await call("update_gym_machine", { machineName: "Lat Pulldown", name: "Pulldown Stack", weights: [15, 25, 35, 45] }))
      .toEqual({ updated: "Pulldown Stack", weights: [15, 25, 35, 45] });
    const def = [...fake.docs.keys()].filter((k) => k.includes("/exerciseDefinitions/")).map((k) => fake.read(k)!).find((d) => d.name === "Pulldown")!;
    expect(def.weightOptions).toEqual([15, 25, 35, 45]);
  });
});


describe("training days summary stays in sync", () => {
  const DAYS = `${U}/settings/trainingDays`;
  const entries = () => (fake.read(DAYS) as { entries: Record<string, { kind: string }> }).entries;

  beforeEach(() => {
    fake.seed(DAYS, { version: 1, entries: { "s-old": { dateMs: Date.parse("2026-12-01T12:00:00Z"), kind: "completed" } } });
  });

  it("logging a workout adds its day", async () => {
    const { sessionId } = await call("log_workout", { date: "2026-12-14", exercises: [{ name: "Bench Press", sets: [{ weight: 100, reps: 5 }] }] });
    expect(entries()[sessionId]).toEqual({ dateMs: Date.parse("2026-12-14T12:00:00Z"), kind: "completed" });
  });

  it("skipping a day adds it as a skip", async () => {
    const { sessionId } = await call("skip_day", { programId: "p1", dayOfWeek: "Monday", date: "2026-12-14" });
    expect(entries()[sessionId]).toMatchObject({ kind: "skipped" });
  });

  it("deleting a session removes its day", async () => {
    await call("delete_session", { sessionId: "s-old" });
    expect(entries()).toEqual({});
  });

  it("leaves a missing summary for the app to rebuild", async () => {
    fake.docs.delete(DAYS);
    await call("log_workout", { exercises: [{ name: "Bench Press", sets: [{ weight: 100, reps: 5 }] }] });
    expect(fake.read(DAYS)).toBeUndefined();
  });
});
