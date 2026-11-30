"use client";

import { useState } from "react";
import { WorkoutComplete } from "@/components/workout/WorkoutComplete";
import { AddExerciseForm } from "@/components/history/AddExerciseForm";
import { addedExerciseProgression } from "@/lib/finished-workout-extra";
import { DEFAULT_EQUIPMENT_CONFIG } from "@/lib/equipment-calculator";
import type { ActiveSession, ExerciseDefinition, ResolvedExercise } from "@/lib/types";

const def = (o: Partial<ExerciseDefinition>): ExerciseDefinition => ({
  id: "d", name: "Lift", muscleGroups: [], equipmentType: "powerblock", equipmentDetail: null,
  progressionRule: "add_5lb", isUnilateral: false, isTimeBased: false, currentWeight: 25, hardStreak: 0,
  createdAt: new Date(0), updatedAt: new Date(0), ...o,
});
// DB Curl is in the program; Farmer Carry is in the library but not the program.
const DEFINITIONS: Record<string, ExerciseDefinition> = {
  curl: def({ id: "curl", name: "DB Curl" }),
  carry: def({ id: "carry", name: "Farmer Carry", progressionRule: "add_5lb" }),
};
const IN_PROGRAM = new Set(["curl"]);

const squat: ResolvedExercise = {
  id: "squat", definitionId: "squat", order: 1, name: "Goblet Squat", phase: "main", equipmentType: "kettlebell",
  equipmentDetail: null, muscleGroups: [], sets: 1, repMin: 10, repMax: { type: "count", value: 12 }, restSeconds: 60,
  progressionRule: "add_weight", isUnilateral: false, isTimeBased: false, notes: null, currentWeight: 35, hardStreak: 0,
};

// In-memory stand-in for Home's finished workout: the real screen and form, with the add applied
// locally (no Firestore) using the same progression the app runs.
export function FinishedAddExercisePreview() {
  const [session, setSession] = useState<ActiveSession>(() => ({
    workout: { id: "w", programId: "p", programName: "Preview Program", week: 1, dayOfWeek: "Monday", exercises: [squat] },
    resolvedWeights: { squat: 35 }, currentExerciseIndex: 0, currentSetNumber: 2, isResting: false, restTimeRemaining: 0,
    startTime: new Date(Date.now() - 1800_000), prsAchieved: [], ended: true,
    completedSets: [{
      id: "s1", exerciseName: "Goblet Squat", definitionId: "squat", exerciseOrder: 1, setNumber: 1, targetWeight: 35, actualWeight: 35,
      targetReps: 10, actualReps: 10, completed: true, timestamp: new Date(), notes: null, rating: "normal",
    }],
  }));

  return (
    <WorkoutComplete
      session={session}
      onDone={() => {}}
      addExerciseSlot={(
        <AddExerciseForm
          definitions={DEFINITIONS}
          existingSets={session.completedSets}
          sessionDate={session.startTime}
          rateLastSet
          onAdd={async (sets) => {
            setSession((s) => ({ ...s, completedSets: [...s.completedSets, ...sets] }));
            const definition = sets[0].definitionId ? DEFINITIONS[sets[0].definitionId] : undefined;
            if (!definition || !IN_PROGRAM.has(definition.id)) return { prs: [], note: null };
            const result = addedExerciseProgression(definition, sets, { currentWeight: definition.currentWeight, hardStreak: definition.hardStreak }, DEFAULT_EQUIPMENT_CONFIG);
            return { prs: [], note: result ? `${definition.name}: ${result.currentWeight} lb next time` : null };
          }}
        />
      )}
    />
  );
}
