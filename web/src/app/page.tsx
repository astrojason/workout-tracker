"use client";

import { variantLabel } from "@/lib/workout-variants";
import { useState, useEffect } from "react";
import { useAuth } from "@/components/providers/AuthProvider";
import { usePrograms } from "@/hooks/usePrograms";
import { useWorkout } from "@/hooks/useWorkout";
import { useEquipmentConfig } from "@/hooks/useEquipmentConfig";
import { scopeDefinitions } from "@/lib/types";
import { useExerciseDefinitions } from "@/hooks/useExerciseDefinitions";
import { ProgramCard } from "@/components/home/ProgramCard";
import { ConsistencyCard } from "@/components/home/ConsistencyCard";
import { HomeLayout } from "@/components/home/HomeLayout";
import { DesktopOverview } from "@/components/overview/DesktopOverview";
import { ActiveWorkout } from "@/components/workout/ActiveWorkout";
import { WorkoutComplete } from "@/components/workout/WorkoutComplete";
import { CoachSection } from "@/components/workout/CoachSection";
import { ChecklistWorkout } from "@/components/workout/ChecklistWorkout";
import { isChecklistWorkout, resolveWorkout } from "@/lib/types";
import { replacementDefinition } from "@/lib/swap-exercise";
import type { ExerciseDefinition, ResolvedWorkout, Workout } from "@/lib/types";
import { useError } from "@/components/providers/ErrorProvider";
import { useTrainingDays } from "@/hooks/useTrainingDays";
import { useHistory } from "@/hooks/useHistory";
import { NativeHomeSummary } from "@/components/home/NativeHomeSummary";
import { buildHomeSummary } from "@/lib/home-summary";
import { getLastPerformance } from "@/lib/firestore";
import type { WorkoutSessionDoc } from "@/lib/types";
import { calculateWorkoutConsistency, missWarning, sessionDaysForWeek } from "@/lib/workout-consistency";
import { Timestamp } from "firebase/firestore";
import { CustomWorkout } from "@/components/workout/CustomWorkout";
import { scanEquipmentPhoto } from "@/lib/equipment-scan";
import { buildCustomSets, suggestCustomWeight, CUSTOM_PROGRAM_ID, CUSTOM_PROGRAM_NAME, exerciseKey } from "@/lib/custom-workout";
import type { CustomExerciseInfo, CustomSetEntry } from "@/lib/custom-workout";
import { saveSession } from "@/lib/firestore";
import { normalizeWarmupRules } from "@/lib/warmup-rules";
import { checkForPRs } from "@/lib/pr-detector";
import type { PRResult } from "@/lib/types";

export default function HomePage() {
  const { user, loading: authLoading, signInWithGoogle } = useAuth();
  const {
    activePrograms, loading, getTodaysWorkout, getAvailableDays, markDaySkipped,
    currentWeek, getWorkoutsForDay, getVariantsForDay, updateWorkout, refreshPrograms, settings,
  } = usePrograms(user?.uid ?? null);
  const workout = useWorkout(user?.uid ?? null);
  const { config: equipmentConfig } = useEquipmentConfig(user?.uid ?? null);
  const { definitions, loading: definitionsLoading, reload: reloadDefinitions } = useExerciseDefinitions(user?.uid ?? null);
  // The landing page only needs the last week (week grid, this week's consistency). The weights
  // each exercise was last done at come from a small summary document (getLastPerformance), not
  // the session history, so neither the landing page nor starting a workout loads it.
  const { sessions, loading: historyLoading } = useHistory(user?.uid ?? null, 7);
  // Every training day, from one small summary document, so the streak isn't capped at a week.
  const trainingDays = useTrainingDays(user?.uid ?? null, sessions, historyLoading, 7, 50);
  const [lastPerformance, setLastPerformance] = useState<WorkoutSessionDoc[] | null>(null);
  const [customLoading, setCustomLoading] = useState(false);
  const [checklistWorkout, setChecklistWorkout] = useState<ResolvedWorkout | null>(null);
  const [customOpen, setCustomOpen] = useState(false);
  const [customStart, setCustomStart] = useState<Date>(new Date());
  const { showError } = useError();

  async function loadLastPerformance(): Promise<WorkoutSessionDoc[]> {
    const last = await getLastPerformance(user!.uid);
    setLastPerformance(last);
    return last;
  }

  // Starts a program workout once the last-performance summary its progression needs has loaded. Reports
  // failures itself and returns false, which ProgramCard treats as "didn't start".
  async function startProgramWorkout(w: Workout): Promise<boolean> {
    try {
      const history = await loadLastPerformance();
      return workout.startWorkout(w, definitionsFor(w.programId), equipmentConfig ?? undefined, history, normalizeWarmupRules(settings.warmupRules));
    } catch (err) {
      showError(err);
      return false;
    }
  }

  // Swaps the current exercise for another, at the weight this program (or the last session with it)
  // has for it. Reports failures itself and returns false, which keeps the dialog open.
  async function swapExercise(definition: ExerciseDefinition): Promise<boolean> {
    try {
      const history = lastPerformance ?? await loadLastPerformance();
      const program = activePrograms.find((p) => p.id === workout.session?.workout.programId);
      const config = equipmentConfig ?? undefined;
      return workout.swapExercise(replacementDefinition(definition, program, history, config), {
        lastPerformance: history, equipmentConfig: config, warmupRules: normalizeWarmupRules(settings.warmupRules),
      });
    } catch (err) {
      showError(err);
      return false;
    }
  }

  async function openCustomWorkout() {
    setCustomLoading(true);
    try {
      await loadLastPerformance();
      setCustomStart(new Date());
      setCustomOpen(true);
    } catch (err) {
      showError(err);
    } finally {
      setCustomLoading(false);
    }
  }

  // Weights live on the program, so each workout resolves against the library with its own
  // program's weights laid over it.
  const definitionsFor = (programId: string) =>
    scopeDefinitions(definitions, activePrograms.find((p) => p.id === programId));

  // Resolves before committing to checklistWorkout state, so a stale/incomplete
  // definitions map (see the effect above) surfaces via the error modal instead
  // of throwing straight out of render the moment this screen mounts.
  function startChecklistWorkout(w: Workout): boolean {
    try {
      setChecklistWorkout(resolveWorkout(w, definitionsFor(w.programId)));
      return true;
    } catch (err) {
      showError(err);
      return false;
    }
  }

  // usePrograms() and useExerciseDefinitions() fetch independently and in parallel.
  // On a user's first load after the exercise-library migration ships, the
  // definitions read can resolve (with stale/empty data) before usePrograms
  // finishes running the one-time migration that creates those very definitions.
  // Re-fetch once usePrograms settles so definitions reflects the post-migration
  // state before anything tries to resolve a workout against it.
  useEffect(() => {
    if (!loading) reloadDefinitions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading]);

  // Active workout — show regardless of auth so a session restored from localStorage
  // is never blocked by the sign-in screen.
  if (workout.session) {
    const lastExercise = workout.session.workout.exercises[workout.session.workout.exercises.length - 1];
    const lastExerciseSets = workout.session.completedSets.filter(s => s.exerciseOrder === lastExercise?.order).length;
    const workoutDone = lastExerciseSets >= (lastExercise?.sets ?? 0) || workout.session.prsAchieved.length > 0
      || workout.session.ended === true;

    if (workoutDone && !workout.session.isResting) {
      return (
        <WorkoutComplete
          session={workout.session}
          isSaving={workout.isSaving}
          saveError={workout.saveError}
          onRetrySave={workout.retrySave}
          coachSlot={
            <CoachSection
              programId={workout.session.workout.programId}
              programName={workout.session.workout.programName}
              week={workout.session.workout.week}
              dayOfWeek={workout.session.workout.dayOfWeek}
              durationSeconds={Math.round((Date.now() - workout.session.startTime.getTime()) / 1000)}
              sets={workout.session.completedSets.filter((s) => s.completed)}
              prs={workout.session.prsAchieved.map((p) => ({ exerciseName: p.exerciseName, type: p.type, value: p.value }))}
              sessionDate={workout.session.startTime}
              definitions={definitions}
              onSaveWorkout={updateWorkout}
              onApplied={() => { reloadDefinitions(); refreshPrograms(); }}
            />
          }
          onDone={() => {
            workout.dismissWorkout();
            refreshPrograms();
          }}
        />
      );
    }

    return (
      <ActiveWorkout
        session={workout.session}
        onCompleteSet={workout.completeSet}
        onSkipSet={workout.skipSet}
        onSkipRest={workout.skipRest}
        onEndWorkout={async () => {
          await workout.endWorkout();
        }}
        onUpdateWeight={workout.updateWeight}
        onUpdateSets={workout.updateSets}
        onInsertSet={workout.insertSet}
        canAddAnotherSet={workout.canAddAnotherSet}
        onAddAnotherSet={workout.addAnotherSet}
        definitions={loading || definitionsLoading ? null : definitions}
        onSwapExercise={swapExercise}
        canDoLater={workout.canDoExerciseLater}
        onDoLater={workout.doExerciseLater}
        onDismiss={workout.dismissWorkout}
        onPause={workout.pauseWorkout}
        equipmentConfig={equipmentConfig}
      />
    );
  }

  // Paused workout for unauthenticated users — show resume page before the sign-in wall.
  if (!user && workout.pausedSession) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen gap-6 p-6">
        <div className="text-center">
          <h1 className="text-2xl font-bold mb-1">Workout Paused</h1>
          <p className="text-gray-400">
            {workout.pausedSession.workout.programName} &middot; {variantLabel(workout.pausedSession.workout)}
          </p>
        </div>
        <div className="flex gap-3">
          <button
            onClick={workout.dismissWorkout}
            className="px-5 py-3 rounded-xl bg-gray-800 hover:bg-gray-700 font-semibold transition"
          >
            Discard
          </button>
          <button
            onClick={workout.resumeWorkout}
            className="px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold transition"
          >
            Resume
          </button>
        </div>
      </div>
    );
  }

  if (authLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-500" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen gap-6 p-6">
        <h1 className="text-4xl font-bold">Workout Tracker</h1>
        <p className="text-gray-400 text-center max-w-md">
          Progressive overload strength training. Track your workouts, see your progress.
        </p>
        <button
          onClick={signInWithGoogle}
          className="flex items-center gap-3 px-6 py-3 bg-white text-gray-900 rounded-xl font-semibold hover:bg-gray-100 transition"
        >
          <svg className="w-5 h-5" viewBox="0 0 24 24">
            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" />
            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
            <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
          </svg>
          Sign in with Google
        </button>
      </div>
    );
  }

  // Custom, build-as-you-go workout
  if (customOpen && user) {
    const library: Record<string, CustomExerciseInfo> = {};
    for (const d of Object.values(definitions)) {
      library[exerciseKey(d.name)] = {
        definitionId: d.id, name: d.name, equipmentType: d.equipmentType, isTimeBased: d.isTimeBased,
      };
    }
    // Free-form sessions never touch program weights; they only land in history and PRs.
    const finishCustom = async (entries: CustomSetEntry[]): Promise<PRResult[]> => {
      const now = new Date();
      const sets = buildCustomSets(entries, library, now);
      const prs: PRResult[] = [];
      for (const name of [...new Set(sets.map((s) => s.exerciseName))]) {
        prs.push(...await checkForPRs(user.uid, name, sets.filter((s) => s.exerciseName === name)));
      }
      await saveSession(user.uid, {
        programId: CUSTOM_PROGRAM_ID,
        programName: CUSTOM_PROGRAM_NAME,
        week: 1,
        dayOfWeek: now.toLocaleDateString("en-US", { weekday: "long" }),
        date: Timestamp.fromDate(now),
        completed: true,
        durationSeconds: Math.round((now.getTime() - customStart.getTime()) / 1000),
        sets,
      });
      return prs;
    };
    return (
      <CustomWorkout
        exerciseNames={Object.values(definitions).map((d) => d.name).sort()}
        onFinish={finishCustom}
        onClose={() => setCustomOpen(false)}
        suggestWeight={(name) => {
          const definition = Object.values(definitions).find((d) => exerciseKey(d.name) === exerciseKey(name));
          return definition ? suggestCustomWeight(definition, lastPerformance ?? sessions, equipmentConfig ?? undefined, new Date()) : null;
        }}
        onScanPhoto={(file) => scanEquipmentPhoto(file, lastPerformance ?? sessions)}
      />
    );
  }

  // Checklist workout (e.g. Daily Mobility)
  if (checklistWorkout && user) {
    return (
      <ChecklistWorkout
        workout={checklistWorkout}
        userId={user.uid}
        onClose={() => setChecklistWorkout(null)}
      />
    );
  }

  if (loading || historyLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-500" />
      </div>
    );
  }

  const today = new Date();
  const dayName = today.toLocaleDateString("en-US", { weekday: "long" });
  const dateStr = today.toLocaleDateString("en-US", { month: "long", day: "numeric" });
  const consistency = calculateWorkoutConsistency(
    sessions,
    activePrograms.map((program) => ({
      programId: program.id,
      week: currentWeek(program.id),
      days: getAvailableDays(program.id),
    })),
    today,
    trainingDays ? [...trainingDays, ...sessions] : sessions,
  );

  const todayISO = today.toLocaleDateString("en-CA");
  const homeSummary = buildHomeSummary(
    activePrograms.map((program) => {
      const todaysWorkout = getTodaysWorkout(program.id);
      const since = program.createdAt instanceof Timestamp
        ? program.createdAt.toDate()
        : program.createdAt instanceof Date ? program.createdAt : undefined;
      const completed = sessionDaysForWeek(sessions, program.id, currentWeek(program.id), "completed", since);
      return {
        programName: program.name,
        workout: todaysWorkout ? { dayOfWeek: todaysWorkout.dayOfWeek, exerciseCount: todaysWorkout.exercises.length } : null,
        done: todaysWorkout ? completed.has(todayISO) : false,
      };
    }),
    consistency,
    today,
  );

  return (
    <HomeLayout
      banner={workout.pausedSession && (
      <div className="mb-4 bg-indigo-950 border border-indigo-700 rounded-xl p-4 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold text-indigo-200">Workout paused</p>
          <p className="text-sm text-indigo-400 truncate">
            {workout.pausedSession.workout.programName} &middot; {variantLabel(workout.pausedSession.workout)}
          </p>
        </div>
        <div className="flex gap-2 shrink-0">
          <button
            onClick={workout.dismissWorkout}
            className="px-3 py-2 rounded-lg bg-gray-800 hover:bg-gray-700 text-gray-400 text-sm font-semibold transition"
          >
            Discard
          </button>
          <button
            onClick={workout.resumeWorkout}
            className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-sm transition"
          >
            Resume
          </button>
        </div>
      </div>
      )}
      overview={
        <DesktopOverview userId={user.uid} programs={activePrograms} definitions={definitions} consistency={consistency} onWeightsChanged={refreshPrograms} />
      }
      training={<>
      {/* Header */}
      <div className="text-center mb-6">
        <h1 className="text-2xl font-bold">{dayName}</h1>
        <p className="text-gray-400">{dateStr}</p>
      </div>

      <ConsistencyCard {...consistency} warning={missWarning(consistency, today)} />

      {/* Programs */}
      {activePrograms.length === 0 ? (
        <div className="text-center py-12">
          <p className="text-gray-400 mb-4">No programs loaded yet.</p>
          <p className="text-gray-500 text-sm mb-4">Go to Programs to import a program.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {activePrograms.map((program) => {
            // Read from the live session list (same as the streak above), so a workout
            // that was just saved shows as done without a reload.
            const since = program.createdAt instanceof Timestamp
              ? program.createdAt.toDate()
              : program.createdAt instanceof Date ? program.createdAt : undefined;
            const week = currentWeek(program.id);
            return (
            <ProgramCard
              key={program.id}
              program={program}
              week={week}
              todaysWorkout={getTodaysWorkout(program.id)}
              availableDays={getAvailableDays(program.id)}
              completedDays={sessionDaysForWeek(sessions, program.id, week, "completed", since)}
              skippedDays={sessionDaysForWeek(sessions, program.id, week, "skipped", since)}
              onSkipDay={async (day) => {
                try {
                  await markDaySkipped(program.id, day);
                } catch (err) {
                  showError(err);
                }
              }}
              onStartWorkout={(w) => {
                if (isChecklistWorkout(w)) {
                  return startChecklistWorkout(w);
                }
                return startProgramWorkout(w);
              }}
              variantsForDay={(day) => getVariantsForDay(program.id, day)}
              onSelectDay={(day) => {
                const w = getWorkoutsForDay(program.id, day);
                if (!w) return false;
                if (isChecklistWorkout(w)) {
                  return startChecklistWorkout(w);
                }
                return startProgramWorkout(w);
              }}
            />
            );
          })}
        </div>
      )}

      <button
        onClick={openCustomWorkout}
        disabled={customLoading}
        aria-busy={customLoading}
        className="w-full mt-4 py-3 rounded-xl bg-gray-800 hover:bg-gray-700 font-semibold transition disabled:opacity-50"
      >
        {customLoading ? "Loading last weights…" : "Custom workout"}
      </button>

      <NativeHomeSummary summary={homeSummary} />
      </>}
    />
  );
}
