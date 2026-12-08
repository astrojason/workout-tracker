"use client";

import { notFound } from "next/navigation";
import { useEffect, useState } from "react";
import { SessionEditor } from "@/components/history/SessionEditor";
import { useToast } from "@/components/ui/Toast";
import type { CompletedSet, WorkoutSessionDoc } from "@/lib/types";

const base = { targetWeight: 135, actualWeight: 135, targetReps: 5, actualReps: 5, completed: true, notes: null, rating: "normal", timestamp: new Date("2026-10-01T12:00:00Z") };
const initial = [
  { ...base, id: "s1", exerciseName: "Squat", exerciseOrder: 1, setNumber: 1 },
  { ...base, id: "b1", exerciseName: "Bench Press", exerciseOrder: 2, setNumber: 1 },
] as unknown as CompletedSet[];

const ignore = () => {};

export default function SessionExercisesTestPage() {
  const [sets, setSets] = useState(initial);
  const [saved, setSaved] = useState("nothing");
  const { toast, toaster } = useToast();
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

  const session = { id: "x", programId: "p", programName: "Block B", week: 1, dayOfWeek: "Monday", date: new Date("2026-10-01T12:00:00Z"), completed: true, durationSeconds: 600, sets } as unknown as WorkoutSessionDoc;

  return (
    <main className="mx-auto max-w-lg p-4" data-hydrated={hydrated || undefined}>
      <p>Saved rating: {saved}</p>
      <SessionEditor
        showSessionLink={false}
        session={session}
        definitions={{}}
        onDirtyChange={ignore}
        onSave={async (update) => {
          await new Promise((r) => setTimeout(r, 400));
          setSets(update.sets);
          setSaved(update.sets[0].rating ?? "none");
        }}
        onDelete={async () => {}}
        onAddExercise={async () => []}
        onDeleteExercise={remove}
        onExerciseDeleted={toast}
      />
      {toaster}
    </main>
  );
}
