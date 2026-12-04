import type { EquipmentType, ResolvedExercise, UserEquipmentConfig } from "./types";
import { findItem } from "./equipment-items";
import { powerBlockWeights } from "./equipment-calculator";
import { equipmentLoads, type ExerciseEquipment } from "./progression-choices";

// Weighted equipment can't be at 0 lb: there is always at least the empty bar, the lightest
// dumbbell or bell, or one plate.

const WEIGHTED_TYPES = new Set<EquipmentType>(["barbell_45", "barbell_35", "barbell_ez", "powerblock", "dumbbell", "kettlebell", "machine", "pulley"]);

export function isWeighted(e: Pick<ExerciseEquipment, "equipmentType" | "equipmentItemId">, config?: Pick<UserEquipmentConfig, "items">): boolean {
  const item = findItem(config, e.equipmentItemId);
  return item ? item.kind !== "none" : WEIGHTED_TYPES.has(e.equipmentType);
}

// The lightest weight above 0 the exercise's equipment makes. Null for unweighted equipment, and
// where the app has no list of loads (a machine with no weight options). For the pulley it's
// your lightest plate.
export function lightestLoad(e: ExerciseEquipment, config: UserEquipmentConfig): number | null {
  if (!isWeighted(e, config)) return null;
  // A PowerBlock lift starts on the PowerBlock, not on a lighter fixed dumbbell.
  if (e.equipmentType === "powerblock" && !findItem(config, e.equipmentItemId) && config.powerBlock.owned) return powerBlockWeights(config)[0];
  return equipmentLoads(e, config)?.find((l) => l > 0) ?? null;
}

// A weighted exercise with no weight set yet starts at its equipment's lightest load.
export function raiseUnsetWeights(exercises: ResolvedExercise[], config: UserEquipmentConfig): ResolvedExercise[] {
  return exercises.map((e) => {
    const min = e.currentWeight > 0 ? null : lightestLoad(e, config);
    return min === null ? e : { ...e, currentWeight: min };
  });
}
