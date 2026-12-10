import type { ResolvedExercise, UserEquipmentConfig } from "./types";
import { barWeight } from "./types";
import { roundDownToAchievable } from "./progression-service";
import { equipmentLoads } from "./progression-choices";
import { sharesMuscleGroup } from "./between-exercise-rest";
import { DEFAULT_EQUIPMENT_CONFIG } from "./equipment-calculator";
import { findItem } from "./equipment-items";
import { DEFAULT_WARMUP_RULES, isBodyweight, warmupGroup, type WarmupGroupRule, type WarmupRules } from "./warmup-rules";

// Warm-ups: every exercise outside the warm-up phase gets warm-up sets built from its CURRENT work
// weight, so warm-ups follow progression instead of staying fixed. None for an exercise marked
// `skipWarmup` (one program day) or `warmup: "none"` (always), a bodyweight exercise (the warm-up
// would be the same exercise, so a program's own row for it is dropped too unless it's lighter), a
// group whose rule is None, or (with once-per-workout on) a lift already warmed up earlier in the workout
// or one whose main muscle an earlier exercise has already worked (its program rows are dropped too).
//
// Where a warm-up comes from:
//   - the program has a warm-up row for the lift → that row is replaced by the ramp when the
//     lift's rule is a ramp, or else capped at the work weight, in the row's place
//   - otherwise one is generated and placed right before the exercise
//
// Safety rules (a warm-up must never hurt you):
//   - every loaded step is strictly below the work weight AND at most the rules' limit (85% by default)
//   - weights round DOWN to something the equipment can load
//   - weights strictly increase; a step that duplicates or doesn't exceed the one before is dropped
//   - warm-up steps carry no progression and are never AMRAP, so they can't change a stored weight
//   - a warm-up is never at the work weight: when there's no lighter load to use (work weight is
//     about the bar, bands, time-based, no weight set yet) or the steps would be tiny (under the
//     rules' minimum step, or a work weight under the minimum), there is no warm-up
//   - pull-up assist is the opposite way round: more bands is easier, so it warms up on more bands
// Which sets, how heavy and how long to rest come from the user's warm-up rules (warmup-rules.ts):
// one rule per equipment group, plus the limit and rest shared by all. The defaults: a ramp for
// bars and the PowerBlock, one lighter set for fixed weights, and none where there's no load to lighten.

type Step = { weight: number; reps: number };

const isPlateLoaded = (e: ResolvedExercise, config?: UserEquipmentConfig) =>
  barWeight(e.equipmentType) !== null || findItem(config, e.equipmentItemId)?.kind === "plate_loaded";

// The empty bar or implement a ramp can start from.
function emptyWeight(e: ResolvedExercise, config?: UserEquipmentConfig): number | null {
  const item = findItem(config, e.equipmentItemId);
  if (item?.kind === "plate_loaded") return item.baseWeight ?? 0;
  return barWeight(e.equipmentType);
}

// The heaviest weight at or under `limit` that the equipment actually makes, or null.
function floorLoad(e: ResolvedExercise, limit: number, config?: UserEquipmentConfig): number | null {
  if (limit <= 0) return null;
  if (isPlateLoaded(e, config) || e.equipmentType === "powerblock") {
    const w = roundDownToAchievable(limit, e, config);
    return w > 0 && w <= limit + 1e-9 ? w : null;
  }
  const loads = equipmentLoads(e, config ?? DEFAULT_EQUIPMENT_CONFIG);
  if (!loads) {
    // Loaded, but no list of weights to choose from (a pulley): round down to 5 lb.
    const w = Math.floor(limit / 5) * 5;
    return w > 0 ? w : null;
  }
  return [...loads].reverse().find((l) => l > 0 && l <= limit + 1e-9) ?? null;
}

function rampSteps(e: ResolvedExercise, workWeight: number, rule: WarmupGroupRule, rules: WarmupRules, config?: UserEquipmentConfig): Step[] {
  if (workWeight < rules.minWorkWeight) return [];
  const empty = rule.emptyBar ? emptyWeight(e, config) : null;
  const candidates: Step[] = [
    ...(empty !== null ? [{ weight: empty, reps: rule.emptyBarReps }] : []),
    ...rule.steps.flatMap(({ pct, reps }) => {
      const weight = floorLoad(e, (workWeight * pct) / 100, config);
      return weight === null ? [] : [{ weight, reps }];
    }),
  ];
  const steps: Step[] = [];
  for (const c of candidates) {
    const previous = steps.length > 0 ? steps[steps.length - 1].weight : 0;
    if (c.weight <= previous) continue;
    if (c.weight >= workWeight || c.weight > (workWeight * rules.maxPct) / 100 + 1e-9) continue;
    // Floor: a step barely heavier than the one before is not worth a set.
    if (steps.length > 0 && c.weight - previous < rules.minStep - 1e-9) continue;
    steps.push(c);
  }
  // The heaviest step must also be a real jump below the work set.
  while (steps.length > 0 && workWeight - steps[steps.length - 1].weight < rules.minStep - 1e-9) steps.pop();
  return steps;
}

// One lighter set, always on a weight the equipment has: about the rule's share of the work
// weight, or failing that the heaviest you have under the limit. Null when nothing is lighter.
function singleStep(work: ResolvedExercise, rule: WarmupGroupRule, rules: WarmupRules, config?: UserEquipmentConfig): Step | null {
  if (work.currentWeight < rules.minWorkWeight) return null;
  const weight = floorLoad(work, (work.currentWeight * rule.singlePct) / 100, config)
    ?? floorLoad(work, (work.currentWeight * rules.maxPct) / 100, config);
  return weight !== null && work.currentWeight - weight >= rules.minStep - 1e-9 ? { weight, reps: work.repMin } : null;
}

// Pull-up assist: the weight is a number of bands, and MORE bands is easier. The warm-up uses two
// and one more bands than the work set, as many as you own.
function assistedSteps(work: ResolvedExercise, config?: UserEquipmentConfig): Step[] {
  const owned = (config ?? DEFAULT_EQUIPMENT_CONFIG).assistedPullupBands;
  return [2, 1]
    .map((extra) => Math.min(owned, work.currentWeight + extra))
    .filter((bands, i, all) => bands > work.currentWeight && all.indexOf(bands) === i)
    .map((bands) => ({ weight: bands, reps: work.repMin }));
}

// The generated warm-up for one working exercise. With nothing lighter to use there is no
// warm-up: a set at the work weight is just the work again.
function stepsFor(work: ResolvedExercise, rules: WarmupRules, config?: UserEquipmentConfig): Step[] {
  if (work.equipmentType === "assisted_pullup" && !work.isTimeBased) return assistedSteps(work, config);
  if (isBodyweight(work, config)) return [];
  const group = warmupGroup(work, config);
  const rule = rules.groups[group];
  if (rule.mode === "none" || group === "unloaded") return [];
  return rule.mode === "ramp"
    ? rampSteps(work, work.currentWeight, rule, rules, config)
    : [singleStep(work, rule, rules, config)].filter((s): s is Step => s !== null);
}

function toWarmups(base: ResolvedExercise, steps: Step[], idPrefix: string, restSeconds: number, lastRestAfter: false | number | undefined): ResolvedExercise[] {
  return steps.map((step, i) => ({
    ...base,
    id: `${base.id}-${idPrefix}-${i + 1}`,
    phase: "warmup" as const,
    sets: 1,
    repMin: step.reps,
    repMax: { type: "count" as const, value: step.reps },
    currentWeight: step.weight,
    weight: undefined,
    progressionRule: "none",
    hardStreak: 0,
    lastSetAmrap: undefined,
    skipWarmup: undefined,
    restAfter: i < steps.length - 1 ? restSeconds : lastRestAfter,
  }));
}

// Lifts whose main (first-listed) muscle an earlier exercise has already worked. Only the main one:
// triceps pushdowns must not cancel a bench press warm-up. Warm-up rows don't count as work.
function alreadyWarmLifts(exercises: ResolvedExercise[]): Set<string> {
  const worked: string[] = [];
  const seen = new Set<string>();
  const warm = new Set<string>();
  for (const e of exercises) {
    if (e.phase === "warmup") continue;
    if (!seen.has(e.definitionId) && sharesMuscleGroup(worked, e.muscleGroups.slice(0, 1))) warm.add(e.definitionId);
    seen.add(e.definitionId);
    worked.push(...e.muscleGroups);
  }
  return warm;
}

export function rampWarmups(exercises: ResolvedExercise[], config?: UserEquipmentConfig, rules: WarmupRules = DEFAULT_WARMUP_RULES): ResolvedExercise[] {
  const workByLift = new Map<string, ResolvedExercise>();
  for (const e of exercises) {
    if (e.phase !== "warmup" && !workByLift.has(e.definitionId)) workByLift.set(e.definitionId, e);
  }
  // A lift with a warm-up row anywhere in the workout is already covered by that row.
  const warmedLifts = new Set(exercises.filter((e) => e.phase === "warmup").map((e) => e.definitionId));

  const alreadyWarm = rules.oncePerWorkout ? alreadyWarmLifts(exercises) : new Set<string>();

  const rampedLifts = new Set<string>();
  const result: ResolvedExercise[] = [];
  for (const e of exercises) {
    if (e.phase !== "warmup") {
      if (!e.skipWarmup && e.warmup !== "none" && !warmedLifts.has(e.definitionId) && !alreadyWarm.has(e.definitionId)) {
        result.push(...toWarmups(e, stepsFor(e, rules, config), "warmup", rules.restSeconds, rules.restSeconds));
      }
      // Once per workout: a lift that comes back later gets no second warm-up.
      if (rules.oncePerWorkout) warmedLifts.add(e.definitionId);
      result.push(e);
      continue;
    }
    if (alreadyWarm.has(e.definitionId)) continue;
    // A program's own warm-up row: replaced by the ramp when the lift's rule is a ramp, otherwise
    // kept (capped at the work weight).
    const work = workByLift.get(e.definitionId);
    const rule = work ? rules.groups[warmupGroup(work, config)] : null;
    // A bodyweight row at the work's own load is just the lift again; a lighter one (before a
    // weighted pull-up, say) is kept.
    if (work && isBodyweight(work, config) && e.currentWeight >= work.currentWeight) continue;
    if (!work || work.currentWeight <= 0 || !rule) {
      result.push(e);
    } else if (work.equipmentType === "assisted_pullup" && !work.isTimeBased) {
      if (rampedLifts.has(e.definitionId)) continue;
      rampedLifts.add(e.definitionId);
      result.push(...toWarmups(e, assistedSteps(work, config), "ramp", rules.restSeconds, e.restAfter));
    } else if (rule.mode === "ramp" && warmupGroup(work, config) !== "unloaded") {
      if (rampedLifts.has(e.definitionId)) continue; // folded into the lift's single ramp
      rampedLifts.add(e.definitionId);
      result.push(...toWarmups(e, rampSteps(e, work.currentWeight, rule, rules, config), "ramp", rules.restSeconds, e.restAfter));
    } else {
      // A lighter row from the program stays, on a weight the equipment makes (rounded down to the
      // heaviest you own at or under it). A row at or above the work weight is not a warm-up, and
      // one with nothing you own under it can't be done (an unloaded row, at 0, has nothing to snap): both are dropped.
      const weight = e.currentWeight >= work.currentWeight ? null : e.currentWeight <= 0 ? 0 : floorLoad(e, e.currentWeight, config);
      if (weight !== null && weight < work.currentWeight) result.push(weight === e.currentWeight ? e : { ...e, currentWeight: weight, weight: e.weight === undefined ? undefined : weight });
    }
  }
  return result.map((e, i) => ({ ...e, order: i + 1 }));
}
