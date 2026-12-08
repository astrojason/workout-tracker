"use client";

import { use, useMemo } from "react";
import { useAuth } from "@/components/providers/AuthProvider";
import { useExerciseDefinitions } from "@/hooks/useExerciseDefinitions";
import { DesktopExerciseReport } from "@/components/exercise/DesktopExerciseReport";

export default function ExerciseProgressPage({ params }: { params: Promise<{ name: string }> }) {
  const { name } = use(params);
  const exerciseName = decodeURIComponent(name);
  const { user } = useAuth();
  const { definitions, loading } = useExerciseDefinitions(user?.uid ?? null);
  // Current name -> definition, so history stays correct even if this exercise
  // gets renamed later (matched by id, not the name in the URL).
  const definition = useMemo(() => {
    const target = exerciseName.trim().toLowerCase();
    return Object.values(definitions).find((d) => d.name.trim().toLowerCase() === target) ?? null;
  }, [definitions, exerciseName]);

  if (!user) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <p className="text-gray-400">Sign in to view {exerciseName}.</p>
      </div>
    );
  }

  return (
    <div className="max-w-[1360px] mx-auto p-4 lg:p-8">
      {loading ? (
        <div role="status" className="flex justify-center py-24">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-500" aria-hidden="true" />
        </div>
      ) : (
        <DesktopExerciseReport key={definition?.id ?? exerciseName} userId={user.uid} name={exerciseName} definition={definition} />
      )}
    </div>
  );
}
