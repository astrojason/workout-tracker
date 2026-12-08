"use client";

import { useState, useEffect } from "react";
import { useAuth } from "@/components/providers/AuthProvider";
import { useError } from "@/components/providers/ErrorProvider";
import { useHistory } from "@/hooks/useHistory";
import { usePrograms } from "@/hooks/usePrograms";
import { deleteSession, deleteSessionExercise, getSessionsForWeek, updateSessionSets } from "@/lib/firestore";
import { useExerciseDefinitions } from "@/hooks/useExerciseDefinitions";
import { HistoryWorkspace } from "@/components/history/HistoryWorkspace";
import { addExerciseAfterTheFact } from "@/lib/add-exercise-to-session";
import { formatSessionsWeekAsText } from "@/lib/week-export";
import { formatTimeValue } from "@/lib/types";
import Link from "next/link";

const EXERCISES_PAGE_SIZE = 10;
// Sessions are listed in a scrolling column.
const SESSION_LIMIT = 200;

export default function HistoryPage() {
  const { user } = useAuth();
  const { showError } = useError();
  const { sessions, exerciseStats, loading } = useHistory(user?.uid ?? null, undefined, SESSION_LIMIT);
  const { definitions } = useExerciseDefinitions(user?.uid ?? null);
  const { programs, loading: programsLoading } = usePrograms(user?.uid ?? null);
  const [showAllExercises, setShowAllExercises] = useState(false);
  const [copyProgramId, setCopyProgramId] = useState("");
  const [copyWeek, setCopyWeek] = useState(1);
  const [copying, setCopying] = useState(false);
  const [weekCopied, setWeekCopied] = useState(false);

  useEffect(() => {
    if (!copyProgramId && programs.length > 0) setCopyProgramId(programs[0].id);
  }, [programs, copyProgramId]);

  if (!user) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <p className="text-gray-400">Sign in to view history.</p>
      </div>
    );
  }

  // Every section above Recent Workouts appears only once its data arrives, so rendering
  // piecemeal pushed the list down mid-tap and the tap landed on the wrong workout.
  if (loading || programsLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-500" />
      </div>
    );
  }

  const visibleExercises = showAllExercises ? exerciseStats : exerciseStats.slice(0, EXERCISES_PAGE_SIZE);
  const copyProgram = programs.find((p) => p.id === copyProgramId);

  async function handleCopyLoggedWeek() {
    if (!copyProgram || !user) return;
    setCopying(true);
    try {
      const weekSessions = await getSessionsForWeek(user.uid, copyProgram.id, copyWeek);
      const text = formatSessionsWeekAsText(copyProgram.name, copyWeek, weekSessions);
      try {
        await navigator.clipboard.writeText(text);
        setWeekCopied(true);
        setTimeout(() => setWeekCopied(false), 2000);
      } catch {
        // non-critical: Clipboard API unavailable or permission denied — no fallback needed
      }
    } catch (err) {
      showError(err);
    } finally {
      setCopying(false);
    }
  }

  // Copy a logged week, and the best set of each exercise.
  const copyWeekControls = (
    <>{programs.length > 0 && (
        <div className="mb-6 lg:mb-0 lg:flex lg:items-center lg:gap-2">
          <h2 className="text-sm font-bold text-gray-400 uppercase tracking-wider mb-3 lg:mb-0 lg:mr-1 lg:text-xs">Copy a Logged Week</h2>
          <div className="bg-gray-900 rounded-xl border border-gray-800 p-4 flex flex-wrap items-center gap-2 lg:bg-transparent lg:border-0 lg:p-0 lg:flex-nowrap">
            <select
              value={copyProgramId}
              onChange={(e) => { setCopyProgramId(e.target.value); setCopyWeek(1); }}
              className="bg-gray-800 rounded-lg px-3 py-1.5 text-sm border border-gray-700"
            >
              {programs.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
            <select
              value={copyWeek}
              onChange={(e) => setCopyWeek(parseInt(e.target.value))}
              className="bg-gray-800 rounded-lg px-3 py-1.5 text-sm border border-gray-700"
            >
              {Array.from({ length: copyProgram?.totalWeeks ?? 1 }, (_, i) => i + 1).map((w) => (
                <option key={w} value={w}>Week {w}</option>
              ))}
            </select>
            <button
              onClick={handleCopyLoggedWeek}
              disabled={!copyProgram || copying}
              className="ml-auto px-3 py-2 rounded-lg text-sm font-semibold whitespace-nowrap bg-indigo-600 text-white hover:bg-indigo-500 disabled:opacity-40 transition"
            >
              {copying ? "Copying…" : weekCopied ? "Copied!" : "Copy Week"}
            </button>
          </div>
        </div>
      )}</>
  );
  const exerciseProgress = (
    <>{exerciseStats.length > 0 && (
        <div className="mb-6">
          <h2 className="text-sm font-bold text-gray-400 uppercase tracking-wider mb-3">Exercise Progress</h2>
          <div className="desk-flat bg-gray-900 rounded-xl border border-gray-800 divide-y divide-gray-800 lg:border-b">
            {visibleExercises.map((stat) => (
              <Link
                key={stat.name}
                href={`/exercise/${encodeURIComponent(stat.name)}`}
                className="flex items-center justify-between px-4 py-3 lg:px-0 hover:bg-gray-800 lg:hover:bg-transparent lg:hover:text-indigo-300 transition"
              >
                <span className="font-medium">{stat.name}</span>
                <span className="text-sm text-gray-400 ml-4 shrink-0">
                  {stat.isTimeBased
                    ? formatTimeValue(stat.maxReps)
                    : stat.isBodyweight
                    ? `${stat.maxReps} reps`
                    : `${stat.maxWeight}lbs x ${stat.maxWeightReps}`}
                </span>
              </Link>
            ))}
            {exerciseStats.length > EXERCISES_PAGE_SIZE && (
              <button
                onClick={() => setShowAllExercises((v) => !v)}
                className="w-full px-4 py-3 lg:px-0 text-indigo-400 text-sm text-left hover:bg-gray-800 lg:hover:bg-transparent lg:hover:text-indigo-300 transition"
              >
                {showAllExercises
                  ? "Show less"
                  : `+${exerciseStats.length - EXERCISES_PAGE_SIZE} more exercises`}
              </button>
            )}
          </div>
        </div>
      )}</>
  );

  return (
    <div className="max-w-[1360px] mx-auto p-4 lg:p-8">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <h1 className="text-2xl lg:text-3xl font-bold">History</h1>
        {copyWeekControls}
      </div>
      <HistoryWorkspace
        sessions={sessions}
        definitions={definitions}
        onSave={(id, update) => updateSessionSets(user!.uid, id, update)}
        onDelete={(id) => deleteSession(user!.uid, id)}
        onDeleteExercise={(id, setIds) => deleteSessionExercise(user!.uid, id, setIds)}
        onAddExercise={(id, sets) => addExerciseAfterTheFact(user!.uid, id, sets)}
      />
      {sessions.length >= SESSION_LIMIT && (
        <p className="mt-3 text-sm text-gray-500">Showing your latest {SESSION_LIMIT} sessions.</p>
      )}
      <div className="mt-10 max-w-[680px]">
        {exerciseProgress}
      </div>
    </div>
  );
}
