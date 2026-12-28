import type {
  ActiveSession, CompletedSet, ExerciseDefinition, Program, ResolvedExercise, UserEquipmentConfig, WorkoutSessionDoc,
} from "./types";
import { resolveExercise, scopeDefinitions } from "./types";
import { sharesMuscleGroup } from "./between-exercise-rest";
import { suggestCustomWeight } from "./custom-workout";
import { DEFAULT_EQUIPMENT_CONFIG } from "./equipment-calculator";
import { buildPreviousPerformanceMap, seedAssistedWeights } from "./last-performance";
import { raiseUnsetWeights } from "./minimum-load";
import { rampWarmups } from "./warmup-ramp";
import { DEFAULT_WARMUP_RULES, type WarmupRules } from "./warmup-rules";

// Mid-workout changes for a machine that's broken (swap the exercise for another) or in use (do it
// later). Both change only today's session, never the program's plan.
//
// Logged sets point at their exercise by `order`, so after any change the exercises are renumbered
// by position and the logged sets' exerciseOrder is moved with them. History then lists the
// exercises in the order they were actually done.

export type SessionChange = Pick<ActiveSession,
  "workout" | "resolvedWeights" | "previousPerformances" | "completedSets" | "currentExerciseIndex" | "currentSetNumber">;

// The set to start an exercise at: 1, or where it was left off if it was put off part-way.
export function startingSetNumber(exercise: Pick<ResolvedExercise, "order">, completedSets: CompletedSet[]): number {
  return completedSets.reduce((n, s) => (s.exerciseOrder === exercise.order ? Math.max(n, s.setNumber + 1) : n), 1);
}

// A lift's rows from `start` on: a warm-up row brings the rest of its warm-up and its working row
// (which needn't be adjacent); any other row stands alone, as does a warm-up with no working row.
function liftRows(exercises: ResolvedExercise[], start: number): number[] {
  const first = exercises[start];
  if (first.phase !== "warmup") return [start];
  const work = exercises.findIndex((e, i) => i > start && e.phase !== "warmup" && e.definitionId === first.definitionId);
  if (work === -1) return [start];
  return exercises.flatMap((e, i) => (i >= start && i <= work && e.definitionId === first.definitionId ? [i] : []));
}

function rebuilt(session: ActiveSession, exercises: ResolvedExercise[], index: number): SessionChange {
  const newOrder = new Map(exercises.map((e, i) => [e.order, i + 1]));
  const completedSets = session.completedSets.map((s) => ({ ...s, exerciseOrder: newOrder.get(s.exerciseOrder) ?? s.exerciseOrder }));
  const renumbered = exercises.map((e, i) => ({ ...e, order: i + 1 }));
  return {
    workout: { ...session.workout, exercises: renumbered },
    resolvedWeights: session.resolvedWeights,
    previousPerformances: session.previousPerformances,
    completedSets,
    currentExerciseIndex: index,
    currentSetNumber: startingSetNumber(renumbered[index], completedSets),
  };
}

// Whether anything is left to do before the current exercise if it's put off.
export function canDoLater(session: ActiveSession): boolean {
  if (session.insertedSet || session.workout.exercises.length === 0) return false;
  const moving = liftRows(session.workout.exercises, session.currentExerciseIndex);
  return session.workout.exercises.some((_, i) => i > session.currentExerciseIndex && !moving.includes(i));
}

// Moves the current exercise (with the warm-ups it has left) to after the next one. Sets already
// logged stay with it, and it resumes from there.
export function doLater(session: ActiveSession): SessionChange {
  if (!canDoLater(session)) throw new Error("There's nothing after this exercise to do first.");
  const { exercises } = session.workout;
  const index = session.currentExerciseIndex;
  const moving = liftRows(exercises, index);
  const rest = exercises.filter((_, i) => !moving.includes(i));
  const nextEnd = Math.max(...liftRows(rest, index));
  const reordered = [...rest.slice(0, nextEnd + 1), ...moving.map((i) => exercises[i]), ...rest.slice(nextEnd + 1)];
  return rebuilt(session, reordered, index);
}

// The replacement as this program would do it: at the program's own weight for it, or, when the
// program has never used it, the weight last lifted anywhere.
export function replacementDefinition(
  definition: ExerciseDefinition,
  program: Pick<Program, "weights"> | undefined,
  lastPerformance: WorkoutSessionDoc[],
  config: UserEquipmentConfig | undefined,
): ExerciseDefinition {
  const scoped = scopeDefinitions({ [definition.id]: definition }, program)[definition.id];
  if ((program?.weights?.[definition.id]?.currentWeight ?? 0) > 0) return scoped;
  const last = suggestCustomWeight(definition, lastPerformance, config, new Date());
  return last ? { ...scoped, currentWeight: last.lastWeight, hardStreak: 0 } : scoped;
}

export interface SwapOptions {
  lastPerformance?: WorkoutSessionDoc[];
  equipmentConfig?: UserEquipmentConfig;
  warmupRules?: WarmupRules;
}

// Replaces the current exercise with another, for all of its planned sets. Sets already logged stay
// under the original, which is kept as a finished row (`swappedOut`) so they still have an exercise.
export function swapExercise(
  session: ActiveSession,
  definition: ExerciseDefinition,
  { lastPerformance = [], equipmentConfig, warmupRules = DEFAULT_WARMUP_RULES }: SwapOptions = {},
): SessionChange {
  if (session.insertedSet) throw new Error("Finish or remove the custom set before swapping.");
  const { exercises } = session.workout;
  const index = session.currentExerciseIndex;
  const rows = liftRows(exercises, index);
  const workIndex = rows[rows.length - 1];
  const original = exercises[workIndex];

  // Only the schedule carries over. The original's notes, band and sheet weight are about that exercise.
  const reps = original.isTimeBased === definition.isTimeBased || original.repMax.type === "failure"
    ? { repMin: original.repMin, repMax: original.repMax }
    // Reps make no sense as seconds, or the other way round: use a plain default.
    : definition.isTimeBased
      ? { repMin: 30, repMax: { type: "count" as const, value: 30 } }
      : { repMin: 8, repMax: { type: "count" as const, value: 12 } };
  const resolved = resolveExercise({
    id: crypto.randomUUID(),
    definitionId: definition.id,
    order: original.order,
    phase: original.phase,
    sets: original.sets,
    ...reps,
    restSeconds: original.restSeconds,
    notes: null,
    ...(original.lastSetAmrap !== undefined ? { lastSetAmrap: original.lastSetAmrap } : {}),
    ...(original.restAfter !== undefined ? { restAfter: original.restAfter } : {}),
    ...(original.skipWarmup !== undefined ? { skipWarmup: original.skipWarmup } : {}),
  }, { [definition.id]: definition });
  const [replacement] = raiseUnsetWeights([resolved], equipmentConfig ?? DEFAULT_EQUIPMENT_CONFIG);

  // Warm-ups follow the usual rules, given the work done so far (a muscle already worked is warm).
  const logged = new Set(session.completedSets.filter((s) => s.completed).map((s) => s.exerciseOrder));
  const done = exercises.filter((e, i) => i <= index && e.phase !== "warmup" && logged.has(e.order));
  const warmups = replacement.phase === "warmup" ? [] : rampWarmups([...done, replacement], equipmentConfig, warmupRules)
    .filter((e) => e.id.startsWith(`${replacement.id}-`))
    // Negative orders: no logged set can point at a new row before renumbering.
    .map((e, i) => ({ ...e, order: -2 - i }));
  const added = [...warmups, { ...replacement, order: -1 }];

  const current = exercises[index];
  const loggedCurrent = session.completedSets.filter((s) => s.exerciseOrder === current.order).length;
  const kept = loggedCurrent > 0 ? [{ ...current, sets: loggedCurrent, swappedOut: true }] : [];

  const result = exercises.flatMap((e, i) => {
    if (i === index) return [...kept, ...(workIndex === index ? added : added.slice(0, -1))];
    if (i === workIndex) return added.slice(-1);
    return rows.includes(i) ? [] : [e];
  });

  const previous = buildPreviousPerformanceMap(added, lastPerformance);
  const change = rebuilt(session, result, index + kept.length);
  return {
    ...change,
    resolvedWeights: {
      ...session.resolvedWeights,
      ...Object.fromEntries(added.map((e) => [e.id, e.currentWeight])),
      ...seedAssistedWeights(added, previous),
    },
    previousPerformances: { ...session.previousPerformances, ...previous },
  };
}

export interface SwapChoice {
  definition: ExerciseDefinition;
  note: string | null; // why it may be a poor pick right now
}

// Library exercises to swap to: those sharing a muscle with the current one (its main muscle and
// the most overlap first), then the rest by name. One on the same gym machine isn't suggested.
export function swapChoices(
  current: ResolvedExercise,
  workout: ResolvedExercise[],
  definitions: Record<string, ExerciseDefinition>,
  search = "",
): { similar: SwapChoice[]; others: SwapChoice[] } {
  const query = search.trim().toLowerCase();
  const planned = new Set(workout.map((e) => e.definitionId));
  const main = current.muscleGroups.slice(0, 1);
  const score = (d: ExerciseDefinition) =>
    (planned.has(d.id) ? -1000 : 0)
    + (sharesMuscleGroup(main, d.muscleGroups.slice(0, 1)) ? 100 : 0)
    + (sharesMuscleGroup(main, d.muscleGroups) ? 10 : 0)
    + d.muscleGroups.filter((g) => sharesMuscleGroup([g], current.muscleGroups)).length;

  const similar: SwapChoice[] = [];
  const others: SwapChoice[] = [];
  for (const definition of Object.values(definitions)) {
    if (definition.id === current.definitionId || !definition.name.toLowerCase().includes(query)) continue;
    const sameMachine = Boolean(current.machineId && definition.machineId === current.machineId);
    const note = sameMachine ? "Same machine" : planned.has(definition.id) ? "Already in today's workout" : null;
    const suggested = !sameMachine && sharesMuscleGroup(current.muscleGroups, definition.muscleGroups);
    (suggested ? similar : others).push({ definition, note });
  }
  const byName = (a: SwapChoice, b: SwapChoice) => a.definition.name.localeCompare(b.definition.name);
  similar.sort((a, b) => score(b.definition) - score(a.definition) || byName(a, b));
  others.sort(byName);
  return { similar, others };
}
