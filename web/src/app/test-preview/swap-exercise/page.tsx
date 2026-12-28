"use client";

import { useEffect } from "react";
import { notFound } from "next/navigation";
import { ActiveWorkout } from "@/components/workout/ActiveWorkout";
import { useWorkout } from "@/hooks/useWorkout";
import type { Exercise, ExerciseDefinition } from "@/lib/types";

const def = (id: string, name: string, overrides: Partial<ExerciseDefinition> = {}): ExerciseDefinition => ({
  id, name, muscleGroups: ["chest"], equipmentType: "machine", equipmentDetail: null, progressionRule: "add_5lb",
  isUnilateral: false, isTimeBased: false, currentWeight: 100, hardStreak: 0, warmup: "none",
  createdAt: new Date(0), updatedAt: new Date(0), ...overrides,
});

const definitions = Object.fromEntries([
  def("press", "Machine Chest Press", { muscleGroups: ["chest", "triceps"], machineId: "press-1" }),
  def("incline", "Incline Chest Press", { machineId: "press-1" }),
  def("db-press", "Dumbbell Bench Press", { equipmentType: "dumbbell", currentWeight: 50, muscleGroups: ["chest", "triceps"] }),
  def("fly", "Cable Fly", { currentWeight: 30 }),
  def("row", "Seated Row", { muscleGroups: ["back"], currentWeight: 80 }),
  def("curl", "Curl", { muscleGroups: ["biceps"], currentWeight: 25 }),
  def("squat", "Goblet Squat", { muscleGroups: ["quads"], currentWeight: 60 }),
].map((d) => [d.id, d]));

const exercise = (definitionId: string, order: number): Exercise => ({
  id: `ex-${order}`, definitionId, order, phase: "main", sets: 3, repMin: 8, repMax: { type: "count", value: 10 },
  restSeconds: 60, notes: null,
});

export default function SwapExerciseTestPage() {
  // Browser-test fixture only. Production builds expose no preview UI or data.
  if (process.env.NODE_ENV !== "development") notFound();
  return <Preview />;
}

function Preview() {
  const workout = useWorkout("preview-user");
  const { startWorkout } = workout;
  useEffect(() => {
    startWorkout({
      id: "w", programId: "p", programName: "Push Pull", week: 1, dayOfWeek: "Monday",
      exercises: [exercise("press", 1), exercise("row", 2), exercise("curl", 3)],
    }, definitions);
  }, [startWorkout]);

  if (!workout.session) return null;
  return (
    <ActiveWorkout
      session={workout.session}
      onCompleteSet={workout.completeSet}
      onSkipSet={workout.skipSet}
      onSkipRest={workout.skipRest}
      onEndWorkout={() => {}}
      onUpdateWeight={workout.updateWeight}
      onUpdateSets={workout.updateSets}
      onInsertSet={workout.insertSet}
      canAddAnotherSet={workout.canAddAnotherSet}
      onAddAnotherSet={workout.addAnotherSet}
      definitions={definitions}
      onSwapExercise={async (d) => workout.swapExercise(d)}
      canDoLater={workout.canDoExerciseLater}
      onDoLater={workout.doExerciseLater}
      onDismiss={workout.dismissWorkout}
      onPause={workout.pauseWorkout}
    />
  );
}
