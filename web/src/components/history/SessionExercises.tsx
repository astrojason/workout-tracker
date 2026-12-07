"use client";

import { useState } from "react";
import { SessionExerciseTable } from "@/components/history/SessionExerciseTable";
import { DeleteExerciseModal } from "@/components/history/DeleteExerciseModal";
import { useToast } from "@/components/ui/Toast";
import { groupSetsByOccurrence, type SetGroup } from "@/lib/set-groups";
import type { CompletedSet } from "@/lib/types";

// A logged session's exercises on the session page, each of which can be deleted on its own.
export function SessionExercises({ sets, hasRatings, onDeleteExercise }: {
  sets: CompletedSet[];
  hasRatings: boolean;
  onDeleteExercise: (setIds: string[]) => Promise<void>;
}) {
  const [target, setTarget] = useState<SetGroup | null>(null);
  const { toast, toaster } = useToast();

  return (
    <div className="space-y-4">
      {groupSetsByOccurrence(sets).map((group) => (
        <SessionExerciseTable
          key={group.order}
          name={group.name}
          exerciseName={group.exerciseName}
          sets={group.sets}
          hasRatings={hasRatings}
          onDelete={() => setTarget(group)}
        />
      ))}
      {target && <DeleteExerciseModal group={target} onDelete={onDeleteExercise} onDeleted={toast} onClose={() => setTarget(null)} />}
      {toaster}
    </div>
  );
}
