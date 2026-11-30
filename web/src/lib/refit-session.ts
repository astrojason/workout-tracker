import type { ActiveSession, ExerciseDefinition, GymMachine, ResolvedExercise, UserEquipmentConfig } from "./types";
import { equipmentLoads } from "./progression-choices";
import { findItem } from "./equipment-items";
import { rampWarmups } from "./warmup-ramp";
import type { WarmupRules } from "./warmup-rules";

// Equipment changed mid-workout (Settings sections in the workout's equipment sheet): re-fit what's
// left of the workout to it. What's already done never changes:
//   - exercises before the current one, and every logged set, stay as they are
//   - the exercise in progress keeps its place; only its remaining sets' weight is re-fitted
//   - from the first exercise not started yet on, warm-ups are rebuilt from the new equipment,
//     except for a lift whose warm-up has already begun
// A weight the equipment can't make drops to the heaviest it can below it (never heavier), or
// the lightest it has when everything is heavier.

export type EquipmentFields = Pick<ExerciseDefinition, "equipmentType" | "equipmentItemId" | "machineId"> & {
  weightOptions?: number[] | null;
};

export interface EquipmentSwitch {
  definitionId: string;
  fields: EquipmentFields;
  // A one-off for this workout: the program's stored weight belongs to the usual equipment, so
  // the switched exercise doesn't progress it.
  todayOnly: boolean;
}

export interface RefitOptions {
  switches?: EquipmentSwitch[];
  machines?: GymMachine[]; // current gym machines, so a machine's new settings are used
}

const EPS = 1e-6;
const GENERATED = /-(warmup|ramp)-\d+$/;
const NO_LOAD_TYPES = new Set(["bodyweight", "band", "loop_band", "gripper"]);

function snap(weight: number, e: ResolvedExercise, config: UserEquipmentConfig): number {
  if (e.equipmentType === "assisted_pullup") return Math.min(weight, config.assistedPullupBands);
  if (!(weight > 0)) return weight;
  const loads = equipmentLoads(e, config);
  if (!loads || loads.length === 0) return weight;
  if (loads.some((l) => Math.abs(l - weight) < EPS)) return weight;
  return [...loads].reverse().find((l) => l < weight) ?? loads[0];
}

function hasNoLoad(e: ResolvedExercise, config: UserEquipmentConfig): boolean {
  const item = findItem(config, e.equipmentItemId);
  return item ? item.kind === "none" : NO_LOAD_TYPES.has(e.equipmentType);
}

// Takes rows back to how they were before warm-ups were generated: generated warm-ups go, and a
// program warm-up row the ramp replaced comes back as one row. A lift in `keep` (its warm-up has
// begun) keeps the warm-up sets it has left.
function unramp(rows: ResolvedExercise[], keep: Set<string>): ResolvedExercise[] {
  const out: ResolvedExercise[] = [];
  const restored = new Map<string, number>(); // program row id → index in out
  for (const e of rows) {
    const m = GENERATED.exec(e.id);
    if (!m || keep.has(e.definitionId)) { out.push(e); continue; }
    if (m[1] === "warmup") continue;
    const baseId = e.id.slice(0, m.index);
    const at = restored.get(baseId);
    if (at === undefined) {
      restored.set(baseId, out.length);
      out.push({ ...e, id: baseId });
    } else {
      out[at] = { ...out[at], restAfter: e.restAfter }; // the ramp's last set carries the row's rest
    }
  }
  return out;
}

export function refitSession(
  session: ActiveSession,
  config: UserEquipmentConfig,
  rules: WarmupRules,
  { switches = [], machines }: RefitOptions = {},
): ActiveSession {
  const rows = session.workout.exercises;
  const current = rows[session.currentExerciseIndex];
  const currentStarted = Boolean(current) && (
    session.completedSets.some((s) => s.exerciseOrder === current.order) || session.insertedSet?.exerciseId === current.id
  );
  const tailStart = session.currentExerciseIndex + (currentStarted ? 1 : 0);
  const weights = { ...session.resolvedWeights };

  const switchFor = new Map(switches.map((s) => [s.definitionId, s]));
  const machineById = new Map((machines ?? []).map((m) => [m.id, m]));

  // Equipment switches and machine settings, then the weight snapped to the equipment.
  const update = (e: ResolvedExercise): ResolvedExercise => {
    let next = e;
    const sw = switchFor.get(e.definitionId);
    if (sw) {
      next = { ...next, ...sw.fields, weightOptions: sw.fields.weightOptions ?? (sw.fields.machineId ? next.weightOptions : null) };
      if (sw.todayOnly) next = { ...next, progressionRule: "none" };
    }
    const machine = next.machineId ? machineById.get(next.machineId) : undefined;
    if (machine) next = { ...next, weightOptions: machine.plates };
    const planned = weights[e.id] ?? e.currentWeight;
    const weight = sw && hasNoLoad(next, config) ? 0 : snap(planned, next, config);
    weights[e.id] = weight;
    return { ...next, currentWeight: weight };
  };

  const head = rows.slice(0, tailStart).map((e, i) => (i === session.currentExerciseIndex ? update(e) : e));

  // Lifts warmed up already: their warm-up has been reached, and (once per workout) the lifts
  // already done.
  const warmupBegun = new Set(head.filter((e) => e.phase === "warmup").map((e) => e.definitionId));
  const warmed = new Set(warmupBegun);
  if (rules.oncePerWorkout) for (const e of head) warmed.add(e.definitionId);
  const tail = unramp(rows.slice(tailStart), warmupBegun).map(update);
  // Warm-up sets left over from a warm-up in progress pass through; the rest is ramped afresh.
  const isLeftover = (e: ResolvedExercise) => GENERATED.test(e.id) && warmupBegun.has(e.definitionId);
  const ramped: ResolvedExercise[] = [];
  for (let i = 0; i < tail.length;) {
    let j = i;
    const leftover = isLeftover(tail[i]);
    while (j < tail.length && isLeftover(tail[j]) === leftover) j++;
    const run = tail.slice(i, j);
    ramped.push(...(leftover ? run : rampWarmups(run, config, rules, warmed)));
    for (const e of run) if (e.phase === "warmup" || rules.oncePerWorkout) warmed.add(e.definitionId);
    i = j;
  }
  const offset = head.reduce((max, e) => Math.max(max, e.order), 0);
  const rebuilt = ramped.map((e, i) => ({ ...e, order: offset + i + 1 }));
  for (const e of rebuilt) {
    if (!(e.id in weights) || e.phase === "warmup") weights[e.id] = e.currentWeight;
  }

  const exercises = [...head, ...rebuilt];
  const kept = new Set(exercises.map((e) => e.id));
  const resolvedWeights = Object.fromEntries(Object.entries(weights).filter(([id]) => kept.has(id)));
  return { ...session, workout: { ...session.workout, exercises }, resolvedWeights };
}
