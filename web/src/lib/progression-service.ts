import type { ResolvedExercise, CompletedSet, UserEquipmentConfig } from "./types";
import { barWeight } from "./types";
import { calculateBarbell, calculateLandmine, nearestPowerBlock, DEFAULT_EQUIPMENT_CONFIG, KETTLEBELL_WEIGHTS } from "./equipment-calculator";
import { findItem } from "./equipment-items";
import { lightestLoad } from "./minimum-load";
import { equipmentLoads, nextBand, nextLoad, previousLoad, weightIncrement } from "./progression-choices";

// Snaps a computed weight down to the nearest achievable equipment value.
// Barbell/landmine already floor by construction (calculateBarbell/calculateLandmine
// search downward for an exact plate match). PowerBlock needs the explicit roundDown
// flag since its default behavior rounds to nearest. Equipment types with no snap
// function (dumbbell, kettlebell, band, bodyweight, gripper, assisted_pullup) pass through.
// Never 0 for weighted equipment: below its lightest load, that load is the answer.
export function roundDownToAchievable(weight: number, exercise: ResolvedExercise, config?: UserEquipmentConfig): number {
  const snapped = weight <= 0 ? 0 : snapDown(weight, exercise, config);
  return snapped > 0 ? snapped : lightestLoad(exercise, config ?? DEFAULT_EQUIPMENT_CONFIG) ?? 0;
}

function snapDown(weight: number, exercise: ResolvedExercise, config?: UserEquipmentConfig): number {
  const item = findItem(config, exercise.equipmentItemId);
  if (item?.kind === "plate_loaded") {
    const base = item.baseWeight ?? 0;
    return (item.sides ?? 1) === 1 ? calculateLandmine(weight, base, config).achievedWeight : calculateBarbell(weight, base, config).achievedWeight;
  }
  if (item?.kind === "fixed") {
    const fits = [...(item.weights ?? [])].sort((a, b) => b - a).find((w) => w <= weight);
    return fits ?? weight;
  }
  const bw = barWeight(exercise.equipmentType);
  if (bw !== null) {
    const name = exercise.name.toLowerCase();
    const isLandmine = name.includes("landmine") || name.includes("meadows");
    return isLandmine
      ? calculateLandmine(weight, bw, config).achievedWeight
      : calculateBarbell(weight, bw, config).achievedWeight;
  }
  if (exercise.equipmentType === "powerblock") {
    return nearestPowerBlock(weight, config, true);
  }
  return weight;
}

export interface ProgressionResult {
  currentWeight: number;
  hardStreak: number;
  equipmentDetail?: string; // "Next band": the band to move to; absent when the band holds
}

// Runs once, at workout completion, against the last completed set logged for one
// exercise occurrence. Only numeric weight-increment progression rules (add_5lb,
// add_2.5lb, add_10lb) are auto-progressed here; band/rep/time-based rules are
// left untouched (no numeric weight to move).
//
// State machine (final set NOT AMRAP):
//   normal → +1x increment, hardStreak resets to 0
//   easy   → +2x increment (it's the final set), hardStreak resets to 0
//   hard   → hardStreak++; on the 3rd consecutive hard, -1x increment and reset to 0;
//            otherwise weight holds
//   skipped/failed → treated the same as "hard" (no rating to read, and the set
//     wasn't actually completed at target, so it can't count as a success signal)
//
// AMRAP final set (lastSetAmrap or repMax.type === "failure"): the set's easy/normal/hard
// rating is ignored — AMRAP is inherently supposed to feel hard. Instead, projects a 1RM
// via Epley (estimated1RM = actualWeight * (1 + reps/30), reps capped at 2x the target) from the AMRAP performance,
// then targets the standard percentage of that 1RM for the set's target rep count — the
// Epley formula's own inverse (30 / (30 + reps)), reusing the same formula already used
// for 1RM PRs elsewhere rather than maintaining a separate %1RM table.
//
// Time away: `daysSincePrevious` is how long it had been since this exercise was last done.
// Progress is only earned on a regular cadence — after more than 14 days the weight is
// held (never raised), and after more than 28 days it drops one increment, whatever the rating.
export const HOLD_AFTER_DAYS = 14;
export const DELOAD_AFTER_DAYS = 28;

export function computeNextWeight(
  exercise: ResolvedExercise,
  finalSet: CompletedSet,
  config?: UserEquipmentConfig,
  daysSincePrevious?: number,
): ProgressionResult {
  const fresh = progressFromRating(exercise, finalSet, config);
  if (daysSincePrevious === undefined || daysSincePrevious <= HOLD_AFTER_DAYS) return fresh;
  // After time away a band holds, like a weight would.
  const { equipmentDetail: _held, ...result } = fresh;

  const increment = weightIncrement(exercise.progressionRule);
  if (daysSincePrevious > DELOAD_AFTER_DAYS && increment) {
    const deloaded = roundDownToAchievable(exercise.currentWeight - increment, exercise, config);
    return { currentWeight: Math.min(result.currentWeight, deloaded), hardStreak: 0 };
  }
  // "Next weight step" drops back one of the equipment's own steps.
  if (daysSincePrevious > DELOAD_AFTER_DAYS && exercise.progressionRule === "add_weight" && config) {
    const back = previousLoad(exercise, exercise.currentWeight, config);
    if (back !== null) return { currentWeight: Math.min(result.currentWeight, back), hardStreak: 0 };
  }
  return { ...result, currentWeight: Math.min(result.currentWeight, exercise.currentWeight) };
}

function progressFromRating(
  exercise: ResolvedExercise,
  finalSet: CompletedSet,
  config?: UserEquipmentConfig
): ProgressionResult {
  const isAmrapFinalSet =
    exercise.repMax.type === "failure" ||
    (exercise.lastSetAmrap === true && finalSet.setNumber === exercise.sets);

  // Fixed-weight machine: same double progression as kettlebells, but the next weight is the next
  // option the machine can actually be set to (gaps can be uneven). With no known options we hold
  // rather than guess a weight it can't select.
  const fixedItem = findItem(config, exercise.equipmentItemId);
  // (A plate-loaded item is stored as a machine but steps through its plate loads, below.)
  const weightStack = exercise.equipmentType === "machine" && fixedItem?.kind !== "plate_loaded";
  if (exercise.progressionRule === "add_weight" && (weightStack || fixedItem?.kind === "fixed")) {
    const finalSetOk = finalSet.completed && (isAmrapFinalSet
      ? finalSet.actualReps >= (finalSet.targetReps || exercise.repMin) * 2
      : exercise.repMax.type === "count" && finalSet.rating === "easy" && finalSet.actualReps >= exercise.repMax.value);
    // A linked fixed-weight item's weights win over the exercise's own options.
    const options = fixedItem?.kind === "fixed" ? fixedItem.weights ?? [] : exercise.weightOptions ?? [];
    const next = finalSetOk ? [...options].sort((x, y) => x - y).find((w) => w > exercise.currentWeight) : undefined;
    if (next !== undefined) return { currentWeight: next, hardStreak: 0 };
    return { currentWeight: exercise.currentWeight, hardStreak: exercise.hardStreak };
  }

  // Bands step up like kettlebells: hold the band while reps climb, then move to the next band
  // you own once the last set tops the rep range rated Easy (or an AMRAP set reaches 2x the target).
  if (exercise.progressionRule === "next_band") {
    const ready = finalSet.completed && (isAmrapFinalSet
      ? finalSet.actualReps >= (finalSet.targetReps || exercise.repMin) * 2
      : exercise.repMax.type === "count" && finalSet.rating === "easy" && finalSet.actualReps >= exercise.repMax.value);
    const next = ready ? nextBand(exercise.equipmentType, exercise.equipmentDetail, config ?? DEFAULT_EQUIPMENT_CONFIG) : null;
    if (next !== null) return { currentWeight: exercise.currentWeight, hardStreak: 0, equipmentDetail: next };
    return { currentWeight: exercise.currentWeight, hardStreak: exercise.hardStreak };
  }

  // Kettlebells only come in fixed bells, so the weight can't creep up: it holds while
  // you add reps, then jumps to the next bell. A normal last set must reach the top of
  // the rep range AND be rated Easy. An AMRAP last set has no top, and its rating is
  // inherently "hard", so it moves up once reps reach 2x the target (far too light).
  if (exercise.progressionRule === "add_weight" && exercise.equipmentType === "kettlebell") {
    let readyToMoveUp = false;
    if (finalSet.completed) {
      if (isAmrapFinalSet) {
        readyToMoveUp = finalSet.actualReps >= (finalSet.targetReps || exercise.repMin) * 2;
      } else if (exercise.repMax.type === "count") {
        readyToMoveUp = finalSet.rating === "easy" && finalSet.actualReps >= exercise.repMax.value;
      }
    }
    if (readyToMoveUp) {
      const bells = [...(config?.kettlebells ?? KETTLEBELL_WEIGHTS)].sort((a, b) => a - b);
      const nextBell = bells.find((w) => w > exercise.currentWeight);
      if (nextBell !== undefined) return { currentWeight: nextBell, hardStreak: 0 };
    }
    return { currentWeight: exercise.currentWeight, hardStreak: exercise.hardStreak };
  }

  // "Next weight step" on any other loaded equipment (plates, a plate-loaded item, dumbbells):
  // move through the weights it can actually make, by the same ratings as a fixed increment.
  if (exercise.progressionRule === "add_weight" && config && equipmentLoads(exercise, config)) {
    const rating = finalSet.completed ? finalSet.rating : "hard";
    const up = nextLoad(exercise, exercise.currentWeight, config);
    if (rating === "hard") {
      const hardStreak = exercise.hardStreak + 1;
      if (hardStreak >= 3) return { currentWeight: previousLoad(exercise, exercise.currentWeight, config) ?? exercise.currentWeight, hardStreak: 0 };
      return { currentWeight: exercise.currentWeight, hardStreak };
    }
    if (up === null) return { currentWeight: exercise.currentWeight, hardStreak: 0 };
    const twoUp = rating === "easy" ? nextLoad(exercise, up, config) : null;
    return { currentWeight: twoUp ?? up, hardStreak: 0 };
  }

  const increment = weightIncrement(exercise.progressionRule);
  if (!increment) {
    return { currentWeight: exercise.currentWeight, hardStreak: exercise.hardStreak };
  }

  if (finalSet.completed && isAmrapFinalSet) {
    const targetReps = finalSet.targetReps || exercise.repMin;
    // Epley overestimates at high reps, and doing more than 2x the target means the
    // weight was far too light — so count at most 2x the target reps.
    const reps = Math.min(finalSet.actualReps, targetReps * 2);
    const estimated1RM = finalSet.actualWeight * (1 + reps / 30);
    const rawNext = estimated1RM * (30 / (30 + targetReps));
    return { currentWeight: roundDownToAchievable(rawNext, exercise, config), hardStreak: 0 };
  }

  // Skipped/failed final set: no valid rating to read, and it wasn't actually
  // completed at target — treat the same as a "hard" outcome.
  const rating = finalSet.completed ? finalSet.rating : "hard";

  if (rating === "easy") {
    return { currentWeight: roundDownToAchievable(exercise.currentWeight + increment * 2, exercise, config), hardStreak: 0 };
  }

  if (rating === "hard") {
    const hardStreak = exercise.hardStreak + 1;
    if (hardStreak >= 3) {
      return { currentWeight: roundDownToAchievable(exercise.currentWeight - increment, exercise, config), hardStreak: 0 };
    }
    return { currentWeight: exercise.currentWeight, hardStreak };
  }

  // "normal" (or unrated, treated as normal)
  return { currentWeight: roundDownToAchievable(exercise.currentWeight + increment, exercise, config), hardStreak: 0 };
}

// Live, same-session bump: called right after a set is rated "easy" (and more sets
// remain for this exercise) so the very next set loads heavier immediately. This is
// session-local UI convenience only — it does not touch the persisted definition;
// computeNextWeight's end-of-session write-back is the source of truth going forward.
export function liveEasyBump(currentWeight: number, exercise: ResolvedExercise, config?: UserEquipmentConfig): number {
  if (exercise.progressionRule === "add_weight") return (config && nextLoad(exercise, currentWeight, config)) ?? currentWeight;
  const increment = weightIncrement(exercise.progressionRule);
  if (!increment) return currentWeight;
  return roundDownToAchievable(currentWeight + increment, exercise, config);
}
