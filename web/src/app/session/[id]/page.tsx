"use client";

import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/providers/AuthProvider";
import { useError } from "@/components/providers/ErrorProvider";
import { getSession, deleteSession, deleteSessionExercise, updateSessionSets } from "@/lib/firestore";
import { SessionEditor } from "@/components/history/SessionEditor";
import { useToast } from "@/components/ui/Toast";
import type { WorkoutSessionDoc } from "@/lib/types";
import { Timestamp } from "firebase/firestore";
import Link from "next/link";
import { CoachSection } from "@/components/workout/CoachSection";
import { useExerciseDefinitions } from "@/hooks/useExerciseDefinitions";
import { addExerciseAfterTheFact } from "@/lib/add-exercise-to-session";

// The session page has nothing else to switch to; SessionEditor guards leaving by itself.
const ignoreDirty = () => {};

export default function SessionDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { user } = useAuth();
  const { showError } = useError();
  const router = useRouter();
  const { definitions, reload: reloadDefinitions } = useExerciseDefinitions(user?.uid ?? null);
  const [session, setSession] = useState<WorkoutSessionDoc | null>(null);
  const [loading, setLoading] = useState(true);
  const { toast, toaster } = useToast();

  useEffect(() => {
    if (!user) return;
    getSession(user.uid, id)
      .then((s) => setSession(s))
      .catch(showError)
      .finally(() => setLoading(false));
  }, [user, id, showError]);

  if (!user) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <p className="text-gray-400">Sign in to view session details.</p>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-500" />
      </div>
    );
  }

  if (!session) {
    return (
      <div className="max-w-lg mx-auto p-4">
        <Link href="/history" className="text-indigo-400 text-sm mb-4 inline-block">&larr; Back to History</Link>
        <p className="text-gray-400 text-center py-12">Session not found.</p>
      </div>
    );
  }

  const date = session.date instanceof Timestamp
    ? session.date.toDate()
    : new Date(session.date as unknown as string);

  const completedSets = session.sets?.filter((s) => s.completed) ?? [];

  return (
    <div className="max-w-lg lg:max-w-[1100px] mx-auto p-4">
      <Link href="/history" className="text-indigo-400 text-sm mb-4 inline-block">&larr; Back to History</Link>

      <SessionEditor
        key={session.id}
        showSessionLink={false}
        session={session}
        definitions={definitions}
        onDirtyChange={ignoreDirty}
        onSave={async (update) => {
          await updateSessionSets(user.uid, session.id, update);
          setSession((s) => (s ? { ...s, ...update } : s));
        }}
        onDelete={async () => {
          await deleteSession(user.uid, session.id);
          router.push("/history");
        }}
        onAddExercise={async (sets) => {
          const prs = await addExerciseAfterTheFact(user.uid, session.id, sets);
          setSession((s) => (s ? { ...s, sets: [...(s.sets ?? []), ...sets] } : s));
          return prs;
        }}
        onDeleteExercise={async (setIds) => {
          await deleteSessionExercise(user.uid, session.id, setIds);
          setSession((s) => (s ? { ...s, sets: s.sets.filter((x) => !setIds.includes(x.id)) } : s));
        }}
        onExerciseDeleted={toast}
      />
      {toaster}

      {completedSets.length > 0 && !session.skipped && (
        <div className="mt-6">
          <CoachSection
            programId={session.programId}
            programName={session.programName}
            week={session.week}
            dayOfWeek={session.dayOfWeek}
            durationSeconds={session.durationSeconds}
            sets={completedSets}
            prs={[]}
            sessionDate={date}
            definitions={definitions}
            onApplied={reloadDefinitions}
          />
        </div>
      )}
    </div>
  );
}
