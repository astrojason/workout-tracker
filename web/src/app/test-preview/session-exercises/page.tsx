"use client";

import { notFound } from "next/navigation";
import { useEffect, useState } from "react";
import { SessionExercises } from "@/components/history/SessionExercises";
import type { CompletedSet } from "@/lib/types";

const base = { targetWeight: 135, actualWeight: 135, targetReps: 5, actualReps: 5, completed: true, notes: null, timestamp: new Date("2026-10-01T12:00:00Z") };
const initial = [
  { ...base, id: "s1", exerciseName: "Squat", exerciseOrder: 1, setNumber: 1 },
  { ...base, id: "b1", exerciseName: "Bench Press", exerciseOrder: 2, setNumber: 1 },
] as unknown as CompletedSet[];

export default function SessionExercisesTestPage() {
  const [sets, setSets] = useState(initial);
  // Set once React has hydrated, so tests don't click before handlers are attached.
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);

  // Browser-test fixture only. Production builds expose no preview UI or data.
  if (process.env.NODE_ENV !== "development") notFound();

  async function remove(ids: string[]) {
    await new Promise((r) => setTimeout(r, 400));
    if (ids.includes("b1")) throw new Error("Firestore said no");
    setSets((ss) => ss.filter((s) => !ids.includes(s.id)));
  }

  return (
    <main className="mx-auto max-w-lg p-4" data-hydrated={hydrated || undefined}>
      <SessionExercises sets={sets} hasRatings={false} onDeleteExercise={remove} />
    </main>
  );
}
