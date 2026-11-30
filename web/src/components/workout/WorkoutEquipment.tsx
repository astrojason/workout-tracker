"use client";

import type { ExerciseDefinition, ResolvedExercise, UserEquipmentConfig } from "@/lib/types";
import type { RefitOptions } from "@/lib/refit-session";
import { updateExerciseDefinitionMeta } from "@/lib/firestore";
import { useGymMachines } from "@/hooks/useGymMachines";
import { useError } from "@/components/providers/ErrorProvider";
import { GymMachinesManager } from "@/components/settings/GymMachinesManager";
import { WorkoutEquipmentSheet } from "./WorkoutEquipmentSheet";

// The equipment sheet in a live workout: saves go to Firestore, then `onRefit` re-fits the rest
// of the workout to what was saved.
export function WorkoutEquipment({ userId, exercise, config, onSaveConfig, definitions, onDefinitionsChanged, onRefit, onClose }: {
  userId: string;
  exercise?: ResolvedExercise; // absent in custom and checklist workouts (no exercise switcher)
  config: UserEquipmentConfig;
  onSaveConfig: (config: UserEquipmentConfig) => Promise<boolean>; // reports its own error
  definitions: Record<string, ExerciseDefinition>;
  onDefinitionsChanged: () => void; // an exercise or machine changed, so future workouts use it
  onRefit?: (config: UserEquipmentConfig, options: RefitOptions) => void; // a programmed workout to re-fit
  onClose: () => void;
}) {
  const { showError } = useError();
  const gym = useGymMachines(userId);

  const linkedCounts: Record<string, number> = {};
  for (const def of Object.values(definitions)) {
    if (def.machineId) linkedCounts[def.machineId] = (linkedCounts[def.machineId] ?? 0) + 1;
  }

  return (
    <WorkoutEquipmentSheet
      exercise={exercise}
      config={config}
      machines={gym.machines}
      onClose={onClose}
      onSaveConfig={async (next) => {
        const ok = await onSaveConfig(next);
        if (ok) onRefit?.(next, { machines: gym.machines });
        return ok;
      }}
      onSwitchEquipment={async (fields, todayOnly) => {
        if (!exercise) return false;
        if (!todayOnly) {
          try {
            await updateExerciseDefinitionMeta(userId, exercise.definitionId, fields);
          } catch (err) {
            showError(err);
            return false;
          }
          onDefinitionsChanged();
        }
        const machine = fields.machineId ? gym.machines.find((m) => m.id === fields.machineId) : undefined;
        onRefit?.(config, {
          machines: gym.machines,
          switches: [{ definitionId: exercise.definitionId, fields: { ...fields, weightOptions: machine?.plates ?? null }, todayOnly }],
        });
        return true;
      }}
      machinesSlot={(
        <GymMachinesManager
          machines={gym.machines}
          linkedCounts={linkedCounts}
          loading={gym.loading}
          busyId={gym.busyId}
          onCreate={gym.create}
          onUpdate={async (id, name, plates) => {
            const ok = await gym.update(id, name, plates);
            if (ok) {
              onDefinitionsChanged();
              onRefit?.(config, { machines: gym.machines.map((m) => (m.id === id ? { ...m, name, plates } : m)) });
            }
            return ok;
          }}
          onDelete={async (id) => {
            const ok = await gym.remove(id);
            if (ok) onDefinitionsChanged(); // deleting unlinks its exercises
            return ok;
          }}
        />
      )}
    />
  );
}
