"use client";

import { useState } from "react";
import { ActiveWorkout } from "@/components/workout/ActiveWorkout";
import { WorkoutEquipmentSheet } from "@/components/workout/WorkoutEquipmentSheet";
import { GymMachinesManager } from "@/components/settings/GymMachinesManager";
import { DEFAULT_EQUIPMENT_CONFIG } from "@/lib/equipment-calculator";
import { DEFAULT_WARMUP_RULES } from "@/lib/warmup-rules";
import { refitSession } from "@/lib/refit-session";
import { currentSetView } from "@/lib/inserted-set";
import type { ActiveSession, GymMachine, ResolvedExercise, UserEquipmentConfig } from "@/lib/types";

const exercise = (o: Partial<ResolvedExercise>): ResolvedExercise => ({
  id: "e", definitionId: "d", order: 1, name: "Lift", phase: "main",
  equipmentType: "kettlebell", equipmentDetail: null, muscleGroups: [],
  sets: 3, repMin: 10, repMax: { type: "count", value: 12 }, restSeconds: 60,
  progressionRule: "add_5lb", isUnilateral: false, isTimeBased: false, notes: null,
  currentWeight: 0, hardStreak: 0, warmup: "none",
  ...o,
});

const EXERCISES = [
  exercise({ id: "swing", definitionId: "swing", order: 1, name: "KB Swing", currentWeight: 53 }),
  exercise({ id: "press", definitionId: "press", order: 2, name: "Chest Press", equipmentType: "machine", machineId: "m1", weightOptions: [40, 50, 60], currentWeight: 50 }),
];

// In-memory stand-in for Home's active workout: the real workout screen and equipment sheet,
// with saves applied locally (no Firestore) and the same re-fit Home uses.
export function WorkoutEquipmentPreview() {
  const [config, setConfig] = useState<UserEquipmentConfig>({ ...DEFAULT_EQUIPMENT_CONFIG, kettlebells: [35, 44, 53], items: [] });
  const [machines, setMachines] = useState<GymMachine[]>([{ id: "m1", name: "Chest Press", plates: [40, 50, 60], createdAt: new Date(), updatedAt: new Date() }]);
  const [session, setSession] = useState<ActiveSession>(() => ({
    workout: { id: "w", programId: "p", programName: "Preview Program", week: 1, dayOfWeek: "Monday", exercises: EXERCISES },
    resolvedWeights: Object.fromEntries(EXERCISES.map((e) => [e.id, e.currentWeight])),
    currentExerciseIndex: 0, currentSetNumber: 1, completedSets: [], isResting: false,
    restTimeRemaining: 0, startTime: new Date(), prsAchieved: [],
  }));
  const noop = () => {};

  return (
    <ActiveWorkout
      session={session}
      onCompleteSet={noop} onSkipSet={noop} onSkipRest={noop} onEndWorkout={noop}
      onUpdateWeight={noop} onUpdateSets={noop} onInsertSet={noop} onDismiss={noop} onPause={noop}
      equipmentConfig={config}
      renderEquipment={(onClose) => (
        <WorkoutEquipmentSheet
          exercise={currentSetView(session)!.exercise}
          config={config}
          machines={machines}
          onClose={onClose}
          onSaveConfig={async (next) => {
            setConfig(next);
            setSession((s) => refitSession(s, next, DEFAULT_WARMUP_RULES, { machines }));
            return true;
          }}
          onSwitchEquipment={async (fields, todayOnly) => {
            const definitionId = currentSetView(session)!.exercise.definitionId;
            setSession((s) => refitSession(s, config, DEFAULT_WARMUP_RULES, { machines, switches: [{ definitionId, fields, todayOnly }] }));
            return true;
          }}
          machinesSlot={(
            <GymMachinesManager
              machines={machines}
              linkedCounts={{ m1: 1 }}
              loading={false}
              busyId={null}
              onCreate={async (name, plates) => { setMachines((ms) => [...ms, { id: `m${ms.length + 1}`, name, plates, createdAt: new Date(), updatedAt: new Date() }]); return true; }}
              onUpdate={async (id, name, plates) => {
                const next = machines.map((m) => (m.id === id ? { ...m, name, plates } : m));
                setMachines(next);
                setSession((s) => refitSession(s, config, DEFAULT_WARMUP_RULES, { machines: next }));
                return true;
              }}
              onDelete={async (id) => { setMachines((ms) => ms.filter((m) => m.id !== id)); return true; }}
            />
          )}
        />
      )}
    />
  );
}
