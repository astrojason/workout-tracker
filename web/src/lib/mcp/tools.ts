import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { CUSTOM_PROGRAM_ID, CUSTOM_PROGRAM_NAME, exerciseKey } from "../custom-workout";
import { validateGymMachineInput } from "../gym-machines";
import { DAY_ORDER, scopeDefinitions, type CompletedSet, type EquipmentType, type Exercise, type ExerciseDefinition, type GymMachine, type Phase, type RepTarget, type Workout, type WorkoutSessionDoc } from "../types";
import type { WorkoutStore } from "./workout-store";

// The tools an MCP client (Claude) gets: read the plan and history, log and edit workouts, edit
// the plan, exercise library and gym machines. Deleting is limited to logged workouts (a session, or one
// exercise within one); programs, plans and measurements can't be deleted from here.

const PHASES = ["warmup", "main", "finisher", "cooldown", "mobility"] as const;
const EQUIPMENT_TYPES = [
  "barbell_45", "barbell_35", "barbell_ez", "powerblock", "dumbbell", "band", "kettlebell", "bodyweight",
  "assisted_pullup", "gripper", "pulley", "loop_band", "machine",
] as const;
const RATINGS = ["easy", "normal", "hard"] as const;

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, openWorldHint: false } as const;
const WRITE = { readOnlyHint: false, destructiveHint: false, openWorldHint: false } as const;
const DELETE = { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false } as const;

type ToolResult = { content: { type: "text"; text: string }[]; isError?: boolean };

function ok(value: unknown): ToolResult {
  return { content: [{ type: "text", text: JSON.stringify(value, null, 2) }] };
}

// Every failure goes back to the client as a tool error carrying the real message.
async function run(fn: () => Promise<unknown>): Promise<ToolResult> {
  try {
    return ok(await fn());
  } catch (err) {
    return { content: [{ type: "text", text: `Error: ${err instanceof Error ? err.message : String(err)}` }], isError: true };
  }
}

// ── Dates ──

// "2026-12-13" means that calendar day: stored at noon UTC so it lands on the same day in any
// US/European time zone. A full timestamp is stored as given.
export function parseDate(input: string | undefined, fallback = new Date()): Date {
  if (!input) return fallback;
  const d = /^\d{4}-\d{2}-\d{2}$/.test(input) ? new Date(`${input}T12:00:00Z`) : new Date(input);
  if (Number.isNaN(d.getTime())) throw new Error(`Invalid date "${input}". Use YYYY-MM-DD or an ISO timestamp.`);
  return d;
}

export function weekdayOf(input: string | undefined, date: Date): string {
  const day = input && /^\d{4}-\d{2}-\d{2}/.test(input) ? new Date(`${input.slice(0, 10)}T12:00:00Z`) : date;
  return day.toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
}

// ── Lookups ──

export function findDefinition(defs: ExerciseDefinition[], name: string): ExerciseDefinition {
  const key = exerciseKey(name);
  const exact = defs.find((d) => exerciseKey(d.name) === key);
  if (exact) return exact;
  const close = defs.filter((d) => exerciseKey(d.name).includes(key) || key.includes(exerciseKey(d.name))).map((d) => d.name);
  throw new Error(
    `No exercise named "${name}" in the library.` +
    (close.length ? ` Did you mean: ${close.slice(0, 8).join(", ")}?` : "") +
    " Use list_exercises to see names, or create_exercise to add it.",
  );
}

function findMachine(machines: GymMachine[], name: string): GymMachine {
  const m = machines.find((x) => exerciseKey(x.name) === exerciseKey(name));
  if (!m) throw new Error(`No gym machine named "${name}". Use list_gym_machines to see names, or create_gym_machine to add it.`);
  return m;
}

// What linking an exercise to a machine writes, the same as the app's exercise editor.
function machineLink(machine: GymMachine) {
  return { equipmentType: "machine" as const, machineId: machine.id, weightOptions: machine.plates };
}

function repTarget(repMax: number | "failure"): RepTarget {
  return repMax === "failure" ? { type: "failure" } : { type: "count", value: repMax };
}

function describeReps(e: Exercise): string {
  if (e.repMax.type === "failure") return "AMRAP";
  const base = e.repMin === e.repMax.value ? `${e.repMin}` : `${e.repMin}-${e.repMax.value}`;
  return e.lastSetAmrap ? `${base} (last set AMRAP)` : base;
}

// ── Output shapes ──

function sessionSummary(s: WorkoutSessionDoc) {
  const byExercise = new Map<string, CompletedSet[]>();
  for (const set of s.sets ?? []) byExercise.set(set.exerciseName, [...(byExercise.get(set.exerciseName) ?? []), set]);
  return {
    sessionId: s.id,
    date: s.date,
    program: s.programName,
    programId: s.programId,
    week: s.week,
    dayOfWeek: s.dayOfWeek,
    ...(s.variant ? { variant: s.variant } : {}),
    completed: s.completed,
    ...(s.skipped ? { skipped: true } : {}),
    durationMinutes: Math.round((s.durationSeconds ?? 0) / 60),
    exercises: [...byExercise].map(([name, sets]) => ({
      name,
      sets: sets.filter((x) => x.completed).map((x) => `${x.actualWeight > 0 ? `${x.actualWeight}x` : ""}${x.actualReps}${x.isTimeBased ? "s" : ""}`).join(", "),
    })),
  };
}

function sessionDetail(s: WorkoutSessionDoc) {
  return {
    ...sessionSummary(s),
    exercises: undefined,
    sets: (s.sets ?? []).map((x) => ({
      setId: x.id, exercise: x.exerciseName, setNumber: x.setNumber, phase: x.phase ?? "main",
      weight: x.actualWeight, reps: x.actualReps, ...(x.isTimeBased ? { unit: "seconds" } : {}),
      targetWeight: x.targetWeight, targetReps: x.targetReps, completed: x.completed,
      ...(x.skipped ? { skipped: true } : {}), ...(x.rating ? { rating: x.rating } : {}), ...(x.notes ? { notes: x.notes } : {}),
      ...(x.equipmentDetail ? { equipmentDetail: x.equipmentDetail } : {}),
    })),
  };
}

// ── Building logged sets ──

const setInput = z.object({
  weight: z.number().min(0).describe("Weight in lb (0 for bodyweight). For assisted pull-ups, the number of bands."),
  reps: z.number().int().min(0).describe("Reps done, or seconds held for a time-based exercise."),
  rating: z.enum(RATINGS).optional().describe("How hard the set felt. Default normal."),
  phase: z.enum(PHASES).optional().describe("Default main. Use warmup for warm-up sets."),
  completed: z.boolean().optional().describe("Default true. False for a set attempted and failed."),
  notes: z.string().optional(),
});

const exerciseInput = z.object({
  name: z.string().describe("Exercise name exactly as in the library (see list_exercises)."),
  sets: z.array(setInput).min(1),
});

export function buildSets(
  exercises: z.infer<typeof exerciseInput>[], defs: ExerciseDefinition[], timestamp: Date, firstOrder = 1,
): CompletedSet[] {
  return exercises.flatMap((ex, i) => {
    const def = findDefinition(defs, ex.name);
    return ex.sets.map((s, j): CompletedSet => ({
      id: crypto.randomUUID(),
      exerciseName: def.name,
      definitionId: def.id,
      exerciseOrder: firstOrder + i,
      setNumber: j + 1,
      targetWeight: s.weight,
      actualWeight: s.weight,
      targetReps: s.reps,
      actualReps: s.reps,
      completed: s.completed ?? true,
      timestamp,
      notes: s.notes ?? null,
      rating: s.rating ?? "normal",
      isTimeBased: def.isTimeBased,
      equipmentType: def.equipmentType,
      equipmentDetail: def.equipmentDetail ?? null,
      phase: s.phase ?? "main",
    }));
  });
}

// ── Plan editing ──

const planDay = {
  programId: z.string(),
  week: z.number().int().min(1),
  dayOfWeek: z.string().describe("e.g. Monday, or Daily"),
  variant: z.string().optional().describe("The day's variant (e.g. Gym / Home Gym), when it has several."),
  allWeeks: z.boolean().optional().describe("Apply the same change to this day in every week of the program that has it."),
};

const occurrenceChanges = z.object({
  sets: z.number().int().min(1).optional(),
  repMin: z.number().int().min(0).optional(),
  repMax: z.union([z.number().int().min(0), z.literal("failure")]).optional().describe("Top of the rep range, or \"failure\" for AMRAP."),
  lastSetAmrap: z.boolean().optional(),
  restSeconds: z.number().int().min(0).optional(),
  phase: z.enum(PHASES).optional(),
  notes: z.string().nullable().optional(),
  position: z.number().int().min(1).optional().describe("Move to this 1-based position in the day."),
});

function renumber(exercises: Exercise[]): Exercise[] {
  return exercises.map((e, i) => ({ ...e, order: i + 1 }));
}

function placeAt(exercises: Exercise[], ex: Exercise, position?: number): Exercise[] {
  const sorted = [...exercises].sort((a, b) => a.order - b.order);
  const at = position === undefined ? sorted.length : Math.min(Math.max(position - 1, 0), sorted.length);
  sorted.splice(at, 0, ex);
  return renumber(sorted);
}

function applyChanges(e: Exercise, c: z.infer<typeof occurrenceChanges>): Exercise {
  const next: Exercise = { ...e };
  if (c.sets !== undefined) next.sets = c.sets;
  if (c.repMin !== undefined) next.repMin = c.repMin;
  if (c.repMax !== undefined) next.repMax = repTarget(c.repMax);
  if (c.restSeconds !== undefined) next.restSeconds = c.restSeconds;
  if (c.phase !== undefined) next.phase = c.phase;
  if (c.notes !== undefined) next.notes = c.notes;
  if (c.lastSetAmrap !== undefined) {
    if (c.lastSetAmrap) next.lastSetAmrap = true;
    else delete next.lastSetAmrap;
  }
  return next;
}

async function daysToEdit(store: WorkoutStore, a: { programId: string; week: number; dayOfWeek: string; variant?: string; allWeeks?: boolean }): Promise<Workout[]> {
  await store.requireProgram(a.programId);
  if (!a.allWeeks) {
    const w = await store.getWorkout(a.programId, a.week, a.dayOfWeek, a.variant);
    if (!w) throw new Error(`No ${a.dayOfWeek}${a.variant ? ` (${a.variant})` : ""} workout in week ${a.week}. Use get_program_week to see the days.`);
    return [w];
  }
  const all = await store.listWorkouts(a.programId);
  const days = all.filter((w) => w.dayOfWeek === a.dayOfWeek && (w.variant ?? undefined) === (a.variant ?? undefined));
  if (days.length === 0) throw new Error(`No ${a.dayOfWeek}${a.variant ? ` (${a.variant})` : ""} workout in any week.`);
  return days.sort((x, y) => x.week - y.week);
}

// ── Registration ──

export function registerWorkoutTools(server: McpServer, store: WorkoutStore): void {
  server.registerTool("list_programs", {
    title: "List programs",
    description: "The user's training programs with their id, length in weeks, current week and whether archived.",
    inputSchema: { includeArchived: z.boolean().optional() },
    annotations: READ_ONLY,
  }, ({ includeArchived }) => run(async () => {
    const [programs, settings] = await Promise.all([store.listPrograms(), store.getSettings()]);
    return programs
      .filter((p) => includeArchived || !p.archived)
      .map((p) => ({ programId: p.id, name: p.name, totalWeeks: p.totalWeeks, currentWeek: settings.currentWeeks[p.id] ?? 1, archived: !!p.archived }));
  }));

  server.registerTool("get_program_week", {
    title: "Get a program week",
    description: "The planned workouts for one week of a program: each day's exercises with sets, reps, rest, and the program's working weight. Defaults to the current week. Exercise ids from here are used by the plan-editing tools.",
    inputSchema: { programId: z.string(), week: z.number().int().min(1).optional() },
    annotations: READ_ONLY,
  }, ({ programId, week }) => run(async () => {
    const [program, settings, defs] = await Promise.all([store.requireProgram(programId), store.getSettings(), store.listDefinitions()]);
    const wk = week ?? settings.currentWeeks[programId] ?? 1;
    const scoped = scopeDefinitions(Object.fromEntries(defs.map((d) => [d.id, d])), program);
    const workouts = (await store.listWorkouts(programId, wk))
      .sort((a, b) => DAY_ORDER.indexOf(a.dayOfWeek) - DAY_ORDER.indexOf(b.dayOfWeek) || (a.variant ?? "").localeCompare(b.variant ?? ""));
    return {
      program: program.name, programId, week: wk, totalWeeks: program.totalWeeks,
      days: workouts.map((w) => ({
        dayOfWeek: w.dayOfWeek,
        ...(w.variant ? { variant: w.variant } : {}),
        ...(w.isChecklist ? { checklist: true } : {}),
        exercises: [...w.exercises].sort((a, b) => a.order - b.order).map((e) => {
          const def = scoped[e.definitionId];
          return {
            exerciseId: e.id, name: def?.name ?? `(missing definition ${e.definitionId})`, phase: e.phase,
            sets: e.sets, reps: describeReps(e), ...(def?.isTimeBased ? { unit: "seconds" } : {}), restSeconds: e.restSeconds,
            weight: e.phase === "warmup" && e.weight !== undefined ? e.weight : def?.currentWeight,
            ...(e.equipmentDetail ?? def?.progressedDetail ?? def?.equipmentDetail ? { equipmentDetail: def?.progressedDetail ?? e.equipmentDetail ?? def?.equipmentDetail } : {}),
            ...(e.notes ? { notes: e.notes } : {}),
          };
        }),
      })),
    };
  }));

  server.registerTool("list_sessions", {
    title: "List logged workouts",
    description: "Logged workout sessions, newest first, with each exercise's completed sets as weight x reps. Use get_session for set ids and full detail.",
    inputSchema: {
      since: z.string().optional().describe("Only sessions on or after this date (YYYY-MM-DD or ISO)."),
      until: z.string().optional().describe("Only sessions before this date."),
      limit: z.number().int().min(1).max(100).optional().describe("Default 20."),
    },
    annotations: READ_ONLY,
  }, ({ since, until, limit }) => run(async () => {
    const sessions = await store.listSessions({
      limit: limit ?? 20,
      since: since ? parseDate(since.slice(0, 10) === since ? `${since}T00:00:00Z` : since) : undefined,
      until: until ? parseDate(until.slice(0, 10) === until ? `${until}T00:00:00Z` : until) : undefined,
    });
    return sessions.map(sessionSummary);
  }));

  server.registerTool("get_session", {
    title: "Get a logged workout",
    description: "One logged session with every set, including set ids (used by update_session).",
    inputSchema: { sessionId: z.string() },
    annotations: READ_ONLY,
  }, ({ sessionId }) => run(async () => {
    const s = await store.getSession(sessionId);
    if (!s) throw new Error(`No session with id "${sessionId}"`);
    return sessionDetail(s);
  }));

  server.registerTool("get_exercise_history", {
    title: "Exercise history",
    description: "Every recent session that included an exercise, with its completed sets, oldest first.",
    inputSchema: { exerciseName: z.string(), sessionsToScan: z.number().int().min(1).max(200).optional().describe("How many recent sessions to look through. Default 60.") },
    annotations: READ_ONLY,
  }, ({ exerciseName, sessionsToScan }) => run(async () => {
    const def = findDefinition(await store.listDefinitions(), exerciseName);
    const sessions = await store.listSessions({ limit: sessionsToScan ?? 60 });
    return sessions.flatMap((s) => {
      const sets = (s.sets ?? []).filter((x) => x.completed && (x.definitionId ? x.definitionId === def.id : x.exerciseName === def.name));
      if (sets.length === 0) return [];
      return [{ date: s.date, sessionId: s.id, program: s.programName, sets: sets.map((x) => ({ weight: x.actualWeight, reps: x.actualReps, phase: x.phase ?? "main", ...(x.rating ? { rating: x.rating } : {}) })) }];
    }).reverse();
  }));

  server.registerTool("list_personal_records", {
    title: "Personal records",
    description: "Stored PRs (max weight, estimated 1RM, volume), optionally for one exercise.",
    inputSchema: { exerciseName: z.string().optional() },
    annotations: READ_ONLY,
  }, ({ exerciseName }) => run(async () => {
    const prs = await store.listPRs();
    const key = exerciseName ? exerciseKey(exerciseName) : null;
    return prs.filter((p) => !key || exerciseKey(p.exerciseName) === key)
      .sort((a, b) => a.exerciseName.localeCompare(b.exerciseName) || a.recordType.localeCompare(b.recordType));
  }));

  server.registerTool("list_exercises", {
    title: "List exercise library",
    description: "Every exercise in the user's library with its equipment, muscles, progression rule and default weight.",
    inputSchema: {},
    annotations: READ_ONLY,
  }, () => run(async () => {
    const [defs, machines] = await Promise.all([store.listDefinitions(), store.listMachines()]);
    const machineName = new Map(machines.map((m) => [m.id, m.name]));
    return defs.sort((a, b) => a.name.localeCompare(b.name)).map((d) => ({
      name: d.name, equipmentType: d.equipmentType, ...(d.equipmentDetail ? { equipmentDetail: d.equipmentDetail } : {}),
      ...(d.machineId && machineName.has(d.machineId) ? { machine: machineName.get(d.machineId) } : {}),
      ...(d.brand ? { brand: d.brand } : {}),
      muscleGroups: d.muscleGroups, progressionRule: d.progressionRule, isTimeBased: d.isTimeBased, isUnilateral: d.isUnilateral,
      defaultWeight: d.currentWeight,
    }));
  }));

  server.registerTool("list_body_measurements", {
    title: "Body measurements",
    description: "Body weight, body fat and tape measurements, oldest first.",
    inputSchema: { since: z.string().optional().describe("YYYY-MM-DD") },
    annotations: READ_ONLY,
  }, ({ since }) => run(async () => (await store.listMeasurements(since ? parseDate(since) : undefined)).map(({ id, ...m }) => ({ measurementId: id, ...m }))));

  server.registerTool("get_equipment", {
    title: "Owned equipment",
    description: "The user's equipment inventory: barbells, plates, dumbbells, kettlebells, bands and other items.",
    inputSchema: {},
    annotations: READ_ONLY,
  }, () => run(async () => (await store.getEquipment()) ?? "No equipment configured"));

  // ── Logging ──

  server.registerTool("log_workout", {
    title: "Log a workout",
    description:
      "Logs a completed workout to history, e.g. from \"I did 3x8 bench at 185 yesterday\". With programId it counts as that program's day " +
      "(week defaults to the current week, dayOfWeek to the date's weekday); without, it is a custom workout. Records any new PRs. " +
      "It does not progress the program's working weights: use set_program_weight for that.",
    inputSchema: {
      date: z.string().optional().describe("YYYY-MM-DD or ISO timestamp. Default now."),
      programId: z.string().optional(),
      week: z.number().int().min(1).optional(),
      dayOfWeek: z.string().optional(),
      variant: z.string().optional(),
      durationMinutes: z.number().min(0).optional(),
      exercises: z.array(exerciseInput).min(1),
    },
    annotations: WRITE,
  }, (a) => run(async () => {
    const date = parseDate(a.date);
    const defs = await store.listDefinitions();
    const sets = buildSets(a.exercises, defs, date);
    let program = { id: CUSTOM_PROGRAM_ID, name: CUSTOM_PROGRAM_NAME, week: 1 };
    if (a.programId) {
      const p = await store.requireProgram(a.programId);
      program = { id: p.id, name: p.name, week: a.week ?? (await store.getSettings()).currentWeeks[p.id] ?? 1 };
    }
    const sessionId = await store.createSession({
      programId: program.id, programName: program.name, week: program.week,
      dayOfWeek: a.dayOfWeek ?? weekdayOf(a.date, date),
      ...(a.variant ? { variant: a.variant } : {}),
      date, completed: true, durationSeconds: Math.round((a.durationMinutes ?? 0) * 60), sets,
    });
    const prs = await store.recordPRs(sets.filter((s) => s.phase !== "warmup"));
    return { sessionId, logged: sessionSummary({ ...(await store.getSession(sessionId))! }), newPRs: prs };
  }));

  server.registerTool("add_exercise_to_session", {
    title: "Add exercises to a logged workout",
    description: "Adds exercises (with their sets) to an already-logged session and records any new PRs.",
    inputSchema: { sessionId: z.string(), exercises: z.array(exerciseInput).min(1) },
    annotations: WRITE,
  }, ({ sessionId, exercises }) => run(async () => {
    const session = await store.getSession(sessionId);
    if (!session) throw new Error(`No session with id "${sessionId}"`);
    const date = session.date instanceof Date ? session.date : new Date();
    const firstOrder = Math.max(0, ...(session.sets ?? []).map((s) => s.exerciseOrder)) + 1;
    const added = buildSets(exercises, await store.listDefinitions(), date, firstOrder);
    await store.replaceSessionSets(sessionId, (sets) => [...sets, ...added]);
    return { sessionId, added: added.length, newPRs: await store.recordPRs(added.filter((s) => s.phase !== "warmup")) };
  }));

  server.registerTool("update_session", {
    title: "Edit a logged workout",
    description: "Corrects sets of a logged session (weight, reps, rating, completed) and/or its duration. Get set ids from get_session. PRs and program weights are not recalculated.",
    inputSchema: {
      sessionId: z.string(),
      durationMinutes: z.number().min(0).optional(),
      sets: z.array(z.object({
        setId: z.string(),
        weight: z.number().min(0).optional(),
        reps: z.number().int().min(0).optional(),
        rating: z.enum(RATINGS).optional(),
        completed: z.boolean().optional(),
        notes: z.string().nullable().optional(),
      })).optional(),
    },
    annotations: WRITE,
  }, ({ sessionId, durationMinutes, sets: edits }) => run(async () => {
    const byId = new Map((edits ?? []).map((e) => [e.setId, e]));
    const updated = await store.replaceSessionSets(sessionId, (sets) => {
      const missing = [...byId.keys()].filter((id) => !sets.some((s) => s.id === id));
      if (missing.length) throw new Error(`No set with id ${missing.join(", ")} in this session`);
      return sets.map((s) => {
        const e = byId.get(s.id);
        if (!e) return s;
        return {
          ...s,
          ...(e.weight !== undefined ? { actualWeight: e.weight } : {}),
          ...(e.reps !== undefined ? { actualReps: e.reps } : {}),
          ...(e.rating !== undefined ? { rating: e.rating } : {}),
          ...(e.completed !== undefined ? { completed: e.completed, ...(e.completed ? { skipped: false } : {}) } : {}),
          ...(e.notes !== undefined ? { notes: e.notes } : {}),
        };
      });
    }, durationMinutes !== undefined ? Math.round(durationMinutes * 60) : undefined);
    return { sessionId, sets: updated.length, changed: byId.size };
  }));

  server.registerTool("delete_session_exercise", {
    title: "Remove an exercise from a logged workout",
    description: "Deletes all of one exercise's sets from a logged session, keeping the rest. Undoes the weight change that exercise caused, if any. Confirm with the user first.",
    inputSchema: { sessionId: z.string(), exerciseName: z.string() },
    annotations: DELETE,
  }, ({ sessionId, exerciseName }) => run(async () => {
    const session = await store.getSession(sessionId);
    if (!session) throw new Error(`No session with id "${sessionId}"`);
    const ids = (session.sets ?? []).filter((s) => exerciseKey(s.exerciseName) === exerciseKey(exerciseName)).map((s) => s.id);
    if (ids.length === 0) throw new Error(`"${exerciseName}" is not in this session`);
    await store.deleteSessionSets(sessionId, ids);
    return { sessionId, removedSets: ids.length };
  }));

  server.registerTool("delete_session", {
    title: "Delete a logged workout",
    description: "Permanently deletes a logged session and undoes the program weight changes it caused (unless a later session has moved them on). Confirm with the user first.",
    inputSchema: { sessionId: z.string() },
    annotations: DELETE,
  }, ({ sessionId }) => run(async () => {
    await store.deleteSession(sessionId);
    return { deleted: sessionId };
  }));

  server.registerTool("skip_day", {
    title: "Mark a day skipped",
    description: "Records that a program day was deliberately not trained, so it shows as skipped instead of missing.",
    inputSchema: { programId: z.string(), dayOfWeek: z.string(), week: z.number().int().min(1).optional(), date: z.string().optional() },
    annotations: WRITE,
  }, (a) => run(async () => {
    const p = await store.requireProgram(a.programId);
    const week = a.week ?? (await store.getSettings()).currentWeeks[p.id] ?? 1;
    return { sessionId: await store.saveSkippedDay({ programId: p.id, programName: p.name, week, dayOfWeek: a.dayOfWeek, date: parseDate(a.date) }) };
  }));

  server.registerTool("log_body_measurement", {
    title: "Log body measurements",
    description: "Adds a body check-in: weight (lb), body fat %, and/or tape measurements (inches).",
    inputSchema: {
      date: z.string().optional(),
      weight: z.number().positive().optional(),
      bodyFatPercentage: z.number().positive().optional(),
      muscleMass: z.number().positive().optional(),
      chest: z.number().positive().optional(),
      waist: z.number().positive().optional(),
      hips: z.number().positive().optional(),
      leftBicep: z.number().positive().optional(),
      rightBicep: z.number().positive().optional(),
      leftThigh: z.number().positive().optional(),
      rightThigh: z.number().positive().optional(),
      leftCalf: z.number().positive().optional(),
      rightCalf: z.number().positive().optional(),
    },
    annotations: WRITE,
  }, ({ date, ...values }) => run(async () => {
    const clean = Object.fromEntries(Object.entries(values).filter(([, v]) => v !== undefined));
    if (Object.keys(clean).length === 0) throw new Error("Give at least one measurement");
    return { measurementId: await store.addMeasurement({ date: parseDate(date), ...clean }) };
  }));

  // ── Program & plan editing ──

  server.registerTool("set_current_week", {
    title: "Set current week",
    description: "Moves a program to a different week (what the app shows as this week).",
    inputSchema: { programId: z.string(), week: z.number().int().min(1) },
    annotations: WRITE,
  }, ({ programId, week }) => run(async () => {
    const p = await store.requireProgram(programId);
    if (week > p.totalWeeks) throw new Error(`${p.name} has ${p.totalWeeks} weeks`);
    await store.setCurrentWeek(programId, week);
    return { programId, currentWeek: week };
  }));

  server.registerTool("set_program_weight", {
    title: "Set working weight",
    description: "Sets an exercise's working weight in one program (what its next workout will prescribe).",
    inputSchema: { programId: z.string(), exerciseName: z.string(), weight: z.number().min(0) },
    annotations: WRITE,
  }, ({ programId, exerciseName, weight }) => run(async () => {
    const def = findDefinition(await store.listDefinitions(), exerciseName);
    return { exercise: def.name, ...(await store.setProgramExerciseWeight(programId, def.id, weight)) };
  }));

  server.registerTool("rename_program", {
    title: "Rename program",
    description: "Renames a program; its workouts and history follow.",
    inputSchema: { programId: z.string(), name: z.string().min(1) },
    annotations: WRITE,
  }, ({ programId, name }) => run(async () => {
    await store.renameProgram(programId, name.trim());
    return { programId, name: name.trim() };
  }));

  server.registerTool("archive_program", {
    title: "Archive or restore program",
    description: "Archives a program (hides it from the home screen) or restores it.",
    inputSchema: { programId: z.string(), archived: z.boolean() },
    annotations: WRITE,
  }, ({ programId, archived }) => run(async () => {
    await store.setProgramArchived(programId, archived);
    return { programId, archived };
  }));

  server.registerTool("update_planned_exercise", {
    title: "Edit a planned exercise",
    description: "Changes an exercise in a program day: sets, rep range, rest, phase, notes, or its position. Get exerciseId from get_program_week. With allWeeks, applies to the same exercise on this day in every week.",
    inputSchema: { ...planDay, exerciseId: z.string(), changes: occurrenceChanges },
    annotations: WRITE,
  }, (a) => run(async () => {
    const days = await daysToEdit(store, a);
    const target = days.find((w) => w.week === a.week)?.exercises.find((e) => e.id === a.exerciseId)
      ?? days.flatMap((w) => w.exercises).find((e) => e.id === a.exerciseId);
    if (!target) throw new Error(`No exercise ${a.exerciseId} on that day`);
    let updatedWeeks: number[] = [];
    for (const w of days) {
      const match = a.allWeeks ? w.exercises.find((e) => e.definitionId === target.definitionId) : w.exercises.find((e) => e.id === a.exerciseId);
      if (!match) continue;
      const others = w.exercises.filter((e) => e.id !== match.id);
      const changed = applyChanges(match, a.changes);
      const exercises = a.changes.position !== undefined
        ? placeAt(others, changed, a.changes.position)
        : w.exercises.map((e) => (e.id === match.id ? changed : e));
      await store.saveWorkout({ ...w, exercises });
      updatedWeeks = [...updatedWeeks, w.week];
    }
    return { updatedWeeks };
  }));

  server.registerTool("add_planned_exercise", {
    title: "Add an exercise to the plan",
    description: "Adds a library exercise to a program day. With allWeeks, adds it to this day in every week.",
    inputSchema: {
      ...planDay,
      exerciseName: z.string(),
      sets: z.number().int().min(1),
      repMin: z.number().int().min(0),
      repMax: z.union([z.number().int().min(0), z.literal("failure")]),
      restSeconds: z.number().int().min(0).optional().describe("Default: the user's default rest."),
      phase: z.enum(PHASES).optional().describe("Default main."),
      notes: z.string().optional(),
      lastSetAmrap: z.boolean().optional(),
      position: z.number().int().min(1).optional().describe("1-based position in the day. Default last."),
    },
    annotations: WRITE,
  }, (a) => run(async () => {
    const def = findDefinition(await store.listDefinitions(), a.exerciseName);
    const days = await daysToEdit(store, a);
    const rest = a.restSeconds ?? (await store.getSettings()).defaultRestSeconds;
    for (const w of days) {
      const ex: Exercise = {
        id: crypto.randomUUID(), definitionId: def.id, order: 0, phase: (a.phase ?? "main") as Phase, sets: a.sets,
        repMin: a.repMin, repMax: repTarget(a.repMax), restSeconds: rest, notes: a.notes ?? null,
        ...(a.lastSetAmrap ? { lastSetAmrap: true } : {}),
      };
      await store.saveWorkout({ ...w, exercises: placeAt(w.exercises, ex, a.position) });
    }
    return { exercise: def.name, addedToWeeks: days.map((w) => w.week) };
  }));

  server.registerTool("remove_planned_exercise", {
    title: "Remove an exercise from the plan",
    description: "Removes an exercise from a program day (history is untouched). With allWeeks, removes it from this day in every week.",
    inputSchema: { ...planDay, exerciseId: z.string() },
    annotations: WRITE,
  }, (a) => run(async () => {
    const days = await daysToEdit(store, a);
    const target = days.flatMap((w) => w.exercises).find((e) => e.id === a.exerciseId);
    if (!target) throw new Error(`No exercise ${a.exerciseId} on that day`);
    const removedFrom: number[] = [];
    for (const w of days) {
      const keep = w.exercises.filter((e) => (a.allWeeks ? e.definitionId !== target.definitionId : e.id !== a.exerciseId));
      if (keep.length === w.exercises.length) continue;
      await store.saveWorkout({ ...w, exercises: renumber([...keep].sort((x, y) => x.order - y.order)) });
      removedFrom.push(w.week);
    }
    return { removedFromWeeks: removedFrom };
  }));

  // ── Exercise library ──

  server.registerTool("create_exercise", {
    title: "Create an exercise",
    description: "Adds an exercise to the library so it can be logged and planned.",
    inputSchema: {
      name: z.string().min(1),
      equipmentType: z.enum(EQUIPMENT_TYPES),
      muscleGroups: z.array(z.string()).optional(),
      equipmentDetail: z.string().optional().describe("Band colour/size etc."),
      progressionRule: z.string().optional().describe("e.g. add_5lb, add_2.5lb, add_reps, add_time, maintain. Default add_5lb (add_reps for bodyweight, add_time for timed)."),
      isTimeBased: z.boolean().optional(),
      isUnilateral: z.boolean().optional(),
      defaultWeight: z.number().min(0).optional(),
      machine: z.string().optional().describe("A gym machine (see list_gym_machines) it is done on; sets equipmentType to machine and uses the machine's weights."),
      brand: z.string().optional().describe("Equipment maker/model, e.g. Life Fitness."),
    },
    annotations: WRITE,
  }, (a) => run(async () => {
    const defs = await store.listDefinitions();
    if (defs.some((d) => exerciseKey(d.name) === exerciseKey(a.name))) throw new Error(`"${a.name}" is already in the library`);
    const link = a.machine ? machineLink(findMachine(await store.listMachines(), a.machine)) : null;
    const equipmentType = (link?.equipmentType ?? a.equipmentType) as EquipmentType;
    const def = await store.createDefinition({
      name: a.name.trim(), equipmentType, muscleGroups: a.muscleGroups ?? [],
      equipmentDetail: a.equipmentDetail ?? null,
      ...(link ? { machineId: link.machineId, weightOptions: link.weightOptions } : {}),
      ...(a.brand ? { brand: a.brand.trim() } : {}),
      progressionRule: a.progressionRule ?? (a.isTimeBased ? "add_time" : equipmentType === "bodyweight" ? "add_reps" : equipmentType === "machine" ? "add_weight" : "add_5lb"),
      isTimeBased: a.isTimeBased ?? false, isUnilateral: a.isUnilateral ?? false,
      currentWeight: a.defaultWeight ?? 0, hardStreak: 0,
    });
    return { created: def.name };
  }));

  server.registerTool("update_exercise", {
    title: "Edit an exercise",
    description: "Changes a library exercise's name, equipment, muscles, progression rule or flags. Applies everywhere it is used.",
    inputSchema: {
      exerciseName: z.string(),
      changes: z.object({
        name: z.string().min(1).optional(),
        equipmentType: z.enum(EQUIPMENT_TYPES).optional(),
        equipmentDetail: z.string().nullable().optional(),
        muscleGroups: z.array(z.string()).optional(),
        progressionRule: z.string().optional(),
        isTimeBased: z.boolean().optional(),
        isUnilateral: z.boolean().optional(),
        machine: z.string().nullable().optional().describe("Link to this gym machine (sets equipmentType to machine), or null to unlink."),
        brand: z.string().nullable().optional(),
      }),
    },
    annotations: WRITE,
  }, ({ exerciseName, changes }) => run(async () => {
    const defs = await store.listDefinitions();
    const def = findDefinition(defs, exerciseName);
    if (changes.name && defs.some((d) => d.id !== def.id && exerciseKey(d.name) === exerciseKey(changes.name!))) {
      throw new Error(`"${changes.name}" is already in the library`);
    }
    const { machine, ...rest } = changes;
    const link = machine ? machineLink(findMachine(await store.listMachines(), machine)) : machine === null ? { machineId: null } : {};
    await store.updateDefinition(def.id, { ...rest, ...(rest.name ? { name: rest.name.trim() } : {}), ...link } as Partial<ExerciseDefinition>);
    return { updated: changes.name ?? def.name };
  }));

  // ── Gym machines ──

  server.registerTool("list_gym_machines", {
    title: "List gym machines",
    description: "The user's gym machines: each one's name, the weights its stack can be set to, and the exercises done on it.",
    inputSchema: {},
    annotations: READ_ONLY,
  }, () => run(async () => {
    const [machines, defs] = await Promise.all([store.listMachines(), store.listDefinitions()]);
    return machines.map((m) => ({ name: m.name, weights: m.plates, linkedExercises: defs.filter((d) => d.machineId === m.id).map((d) => d.name).sort() }));
  }));

  server.registerTool("create_gym_machine", {
    title: "Add a gym machine",
    description: "Adds a gym machine with the weights its stack can be set to (at least two; any steps). Link exercises to it with create_exercise or update_exercise.",
    inputSchema: { name: z.string().min(1), weights: z.array(z.number().positive()).describe("The selectable weights in lb, e.g. [10, 20, 30, 42.5].") },
    annotations: WRITE,
  }, ({ name, weights }) => run(async () => {
    const v = validateGymMachineInput(name, weights.join(", "), await store.listMachines());
    if (!v.ok) throw new Error(v.error);
    const m = await store.createMachine({ name: v.name, plates: v.plates });
    return { created: m.name, weights: m.plates };
  }));

  server.registerTool("update_gym_machine", {
    title: "Edit a gym machine",
    description: "Renames a gym machine and/or replaces its weights. Exercises linked to it use the new weights.",
    inputSchema: { machineName: z.string(), name: z.string().min(1).optional(), weights: z.array(z.number().positive()).optional() },
    annotations: WRITE,
  }, (a) => run(async () => {
    const machines = await store.listMachines();
    const m = findMachine(machines, a.machineName);
    const v = validateGymMachineInput(a.name ?? m.name, (a.weights ?? m.plates).join(", "), machines, m.id);
    if (!v.ok) throw new Error(v.error);
    const linked = (await store.listDefinitions()).filter((d) => d.machineId === m.id).map((d) => d.id);
    await store.updateMachine(m.id, { name: v.name, plates: v.plates }, linked);
    return { updated: v.name, weights: v.plates };
  }));
}
