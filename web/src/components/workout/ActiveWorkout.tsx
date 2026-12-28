"use client";

import { variantLabel } from "@/lib/workout-variants";
import { useState, useEffect } from "react";
import { useNumberInput } from "@/hooks/useNumberInput";
import type { ActiveSession, ExerciseDefinition, ResolvedExercise, UserEquipmentConfig } from "@/lib/types";
import { isTimeBased, formatTimeValue } from "@/lib/types";
import { DEFAULT_EQUIPMENT_CONFIG, getEquipmentDisplay, nearestPowerBlock, stepPowerBlock } from "@/lib/equipment-calculator";
import { ExerciseCard } from "./ExerciseCard";
import { RestTimer } from "./RestTimer";
import { SwapExerciseDialog } from "./SwapExerciseDialog";
import { SetCompletionModal } from "./SetCompletionModal";
import { useSound } from "@/hooks/useSound";
import { currentSetView } from "@/lib/inserted-set";
import { isWeighted, lightestLoad } from "@/lib/minimum-load";

interface ActiveWorkoutProps {
  session: ActiveSession;
  onCompleteSet: (actualReps: number, actualWeight: number, failed: boolean, rating: "easy" | "normal" | "hard", notes?: string) => void;
  onSkipSet: () => void;
  onSkipRest: () => void;
  onEndWorkout: () => void;
  onUpdateWeight: (exerciseId: string, newWeight: number) => void;
  onUpdateSets: (exerciseId: string, newSets: number) => void;
  onInsertSet: (reps: number, weight: number) => void;
  canAddAnotherSet?: boolean;
  onAddAnotherSet?: (reps: number, weight: number) => void;
  definitions?: Record<string, ExerciseDefinition> | null; // the library to swap from; null while loading
  onSwapExercise?: (definition: ExerciseDefinition) => Promise<boolean>;
  canDoLater?: boolean;
  onDoLater?: () => void;
  onDismiss: () => void;
  onPause: () => void;
  equipmentConfig?: UserEquipmentConfig;
}

function SetsEditor({ currentSets, completedSets, onSave, onCancel }: {
  currentSets: number;
  completedSets: number;
  onSave: (sets: number) => void;
  onCancel: () => void;
}) {
  const minSets = Math.max(1, completedSets + 1);
  const { text: setsText, value: setsValue, setText: setSetsText, setValue: setSetsValue } = useNumberInput(Math.max(currentSets, minSets), { integer: true });
  const sets = Math.max(minSets, setsValue);
  const setSets = setSetsValue;

  return (
    <div className="fixed inset-0 bg-black/70 z-50 flex items-end sm:items-center justify-center">
      <div className="bg-gray-900 rounded-t-2xl sm:rounded-2xl w-full max-w-sm p-6 border border-gray-800">
        <h3 className="text-lg font-bold mb-4">Adjust Sets</h3>
        <div className="flex items-center justify-center gap-4 mb-6">
          <button
            onClick={() => setSets(Math.max(minSets, sets - 1))}
            className="w-14 h-14 rounded-xl bg-gray-800 hover:bg-gray-700 text-2xl font-bold transition"
          >
            -
          </button>
          <input
            type="number"
            value={setsText}
            onChange={(e) => setSetsText(e.target.value)}
            onBlur={() => setSets(sets)}
            className="w-20 bg-gray-800 rounded-xl px-2 py-1 text-4xl font-bold text-center font-mono border border-gray-700 focus:border-indigo-500 outline-none"
          />
          <button
            onClick={() => setSets(sets + 1)}
            className="w-14 h-14 rounded-xl bg-gray-800 hover:bg-gray-700 text-2xl font-bold transition"
          >
            +
          </button>
        </div>
        {completedSets > 0 && (
          <p className="text-xs text-gray-500 text-center mb-4">{completedSets} already completed</p>
        )}
        <div className="flex gap-3">
          <button onClick={onCancel} className="flex-1 py-3 rounded-xl bg-gray-800 hover:bg-gray-700 font-semibold transition">
            Cancel
          </button>
          <button onClick={() => onSave(sets)} className="flex-1 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 font-bold transition">
            Update
          </button>
        </div>
      </div>
    </div>
  );
}

// Adds a one-off set at the current position, prefilled from the current set's targets.
function AddSetDialog({ exercise, equipmentConfig, weight, initialReps, showWeight, title = "Add a Set Here", hint = "You'll do this set now; the planned set moves to next.", onSave, onCancel }: {
  exercise: ResolvedExercise;
  equipmentConfig?: UserEquipmentConfig;
  weight: number;
  initialReps?: number;
  showWeight: boolean;
  title?: string;
  hint?: string;
  onSave: (reps: number, weight: number) => void;
  onCancel: () => void;
}) {
  const timed = isTimeBased(exercise);
  const { text: repsText, value: repsValue, setText: setRepsText } = useNumberInput(initialReps ?? (exercise.repMax.type === "count" ? exercise.repMax.value : exercise.repMin), { integer: true });
  const reps = Math.max(1, repsValue);
  const { text: weightText, value: setWeight, setText: setWeightText } = useNumberInput(weight);
  const missing = showWeight && isWeighted(exercise, equipmentConfig) && setWeight <= 0;

  return (
    <div className="fixed inset-0 bg-black/70 z-50 flex items-end sm:items-center justify-center">
      <div className="bg-gray-900 rounded-t-2xl sm:rounded-2xl w-full max-w-sm p-6 border border-gray-800">
        <h3 className="text-lg font-bold mb-1">{title}</h3>
        <p className="text-xs text-gray-500 mb-4">{hint}</p>
        <label className="block mb-3">
          <span className="text-sm text-gray-400">{timed ? "Seconds" : "Reps"}</span>
          <input
            type="number"
            min={1}
            value={repsText}
            onChange={(e) => setRepsText(e.target.value)}
            className="input-field w-full"
          />
        </label>
        {showWeight && (
          <label className="block mb-4">
            <span className="text-sm text-gray-400">Weight</span>
            <input
              type="number"
              min={0}
              step="any"
              value={weightText}
              onChange={(e) => setWeightText(e.target.value)}
              className="input-field w-full"
            />
          </label>
        )}
        {missing && <p role="alert" className="text-sm text-red-400 mb-4">Enter a weight above 0</p>}
        <div className="flex gap-3">
          <button onClick={onCancel} className="flex-1 py-3 rounded-xl bg-gray-800 hover:bg-gray-700 font-semibold transition">
            Cancel
          </button>
          <button onClick={() => onSave(reps, showWeight ? setWeight : weight)} disabled={missing} className="flex-1 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 font-bold transition disabled:opacity-50">
            Add Set
          </button>
        </div>
      </div>
    </div>
  );
}

function WeightEditor({ currentWeight, exercise, equipmentConfig, onSave, onCancel }: {
  currentWeight: number;
  exercise: ResolvedExercise;
  equipmentConfig?: UserEquipmentConfig;
  onSave: (weight: number) => void;
  onCancel: () => void;
}) {
  const isPowerBlock = exercise.equipmentType === "powerblock";
  const isAssisted = exercise.equipmentType === "assisted_pullup";
  const step = isPowerBlock ? 2.5 : isAssisted ? 1 : 5;
  const [weight, setWeight] = useState(
    isPowerBlock ? nearestPowerBlock(currentWeight, equipmentConfig) : currentWeight
  );

  const weighted = isWeighted(exercise, equipmentConfig);
  const floor = lightestLoad(exercise, equipmentConfig ?? DEFAULT_EQUIPMENT_CONFIG) ?? 0;
  const missing = weighted && weight <= 0;

  const adjustWeight = (delta: number) => {
    setWeight((prev) => (isPowerBlock
      // The next or previous setting the dumbbells have, however far apart they are.
      ? stepPowerBlock(prev, delta > 0 ? 1 : -1, equipmentConfig)
      : Math.max(floor, prev + delta)));
  };

  return (
    <div className="fixed inset-0 bg-black/70 z-50 flex items-end sm:items-center justify-center">
      <div className="bg-gray-900 rounded-t-2xl sm:rounded-2xl w-full max-w-sm p-6 border border-gray-800">
        <h3 className="text-lg font-bold mb-4">Adjust Weight</h3>
        <div className="flex items-center justify-center gap-4 mb-6">
          <button
            onClick={() => adjustWeight(-step)}
            className="w-14 h-14 rounded-xl bg-gray-800 hover:bg-gray-700 text-2xl font-bold transition"
          >
            -
          </button>
          <div>
            <label htmlFor="weight-editor-input" className="sr-only">{isAssisted ? "Bands" : "Weight (lbs)"}</label>
            <input
              id="weight-editor-input"
              type="number"
              value={weight}
              onChange={(e) => setWeight(parseFloat(e.target.value) || 0)}
              step={step}
              className="w-28 bg-gray-800 rounded-xl px-4 py-3 text-2xl font-bold text-center border border-gray-700 focus:border-indigo-500 outline-none"
            />
          </div>
          <button
            onClick={() => adjustWeight(step)}
            className="w-14 h-14 rounded-xl bg-gray-800 hover:bg-gray-700 text-2xl font-bold transition"
          >
            +
          </button>
        </div>
        <p className="text-xs text-gray-500 text-center mb-6">{isAssisted ? "bands" : "lbs"}</p>
        {missing && <p role="alert" className="text-sm text-red-400 text-center mb-4">Enter a weight above 0</p>}
        <div className="flex gap-3">
          <button onClick={onCancel} className="flex-1 py-3 rounded-xl bg-gray-800 hover:bg-gray-700 font-semibold transition">
            Cancel
          </button>
          <button onClick={() => onSave(weight)} disabled={missing} className="flex-1 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 font-bold transition disabled:opacity-50">
            Save
          </button>
        </div>
      </div>
    </div>
  );
}

export function ActiveWorkout({
  session, onCompleteSet, onSkipSet, onSkipRest, onEndWorkout,
  onUpdateWeight, onUpdateSets, onInsertSet, canAddAnotherSet = false, onAddAnotherSet,
  definitions = null, onSwapExercise, canDoLater = false, onDoLater, onDismiss, onPause, equipmentConfig,
}: ActiveWorkoutProps) {
  const [showCompletion, setShowCompletion] = useState(false);
  const [showEndConfirm, setShowEndConfirm] = useState(false);
  const [showWeightEditor, setShowWeightEditor] = useState(false);
  const [showSetsEditor, setShowSetsEditor] = useState(false);
  const [showAddSet, setShowAddSet] = useState(false);
  const [showAnotherSet, setShowAnotherSet] = useState(false);
  const [showSwap, setShowSwap] = useState(false);
  const [timerRunning, setTimerRunning] = useState(false);
  const [timerRemaining, setTimerRemaining] = useState(0);
  const [timerSide, setTimerSide] = useState<1 | 2>(1);
  const [showSwitchSides, setShowSwitchSides] = useState(false);
  // Seconds the exercise timer actually ran, to prefill the set dialog; null when it wasn't used.
  const [timedSeconds, setTimedSeconds] = useState<number | null>(null);

  const { playTimerComplete, initAudio } = useSound();
  // A custom set added mid-exercise shows its own reps/weight while it's the current set.
  const view = currentSetView(session)!;
  const exercise = view.exercise;
  const timedExercise = isTimeBased(exercise);
  const timerDuration = exercise.repMin;

  // Reset timer when exercise changes (a swap changes it without moving the index)
  useEffect(() => {
    setTimerRunning(false);
    setTimerRemaining(0);
    setTimerSide(1);
    setShowSwitchSides(false);
  }, [session.currentExerciseIndex, exercise.id]);

  // Countdown tick
  useEffect(() => {
    if (!timerRunning) return;
    const id = setInterval(() => {
      setTimerRemaining((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(id);
  }, [timerRunning]);

  // Handle timer completion
  useEffect(() => {
    if (timerRunning && timerRemaining === 0) {
      setTimerRunning(false);
      playTimerComplete();
      if (exercise.isUnilateral && timerSide === 1) {
        setTimerSide(2);
        setShowSwitchSides(true);
      } else {
        setTimerSide(1);
        setTimedSeconds(timerDuration);
        setShowCompletion(true);
      }
    }
  }, [timerRemaining, timerRunning, playTimerComplete, exercise.isUnilateral, timerSide, timerDuration]);

  const startTimer = () => {
    initAudio();
    setTimerSide(1);
    setTimerRemaining(timerDuration);
    setTimerRunning(true);
  };

  const startSide2 = () => {
    setShowSwitchSides(false);
    setTimerRemaining(timerDuration);
    setTimerRunning(true);
  };
  const weight = view.weight;
  const canSwap = Boolean(onSwapExercise) && !view.isInserted;

  // "Another set" of the exercise just finished starts from what you actually did last.
  const finishedExercise = canAddAnotherSet && onAddAnotherSet ? session.workout.exercises[session.currentExerciseIndex - 1] : null;
  const lastLogged = finishedExercise
    ? [...session.completedSets].reverse().find((s) => s.exerciseOrder === finishedExercise.order && !s.skipped)
    : undefined;
  const anotherSetWeight = lastLogged?.actualWeight ?? (finishedExercise ? session.resolvedWeights[finishedExercise.id] ?? 0 : 0);
  const equipDisplay = getEquipmentDisplay(exercise, weight, equipmentConfig);
  const progress = (session.currentExerciseIndex / session.workout.exercises.length) * 100;

  // Next exercise preview — show when on the last set of the current exercise
  const setsRemainingForCurrent = exercise.sets - (session.currentSetNumber - 1);
  const nextExercise = setsRemainingForCurrent <= 1 && session.currentExerciseIndex < session.workout.exercises.length - 1
    ? session.workout.exercises[session.currentExerciseIndex + 1]
    : null;

  const elapsed = Math.round((Date.now() - session.startTime.getTime()) / 1000);
  const minutes = Math.floor(elapsed / 60);
  const seconds = elapsed % 60;
  const elapsedStr = `${minutes}:${seconds.toString().padStart(2, "0")}`;

  const phaseColors: Record<string, string> = {
    warmup: "bg-orange-500",
    main: "bg-blue-500",
    finisher: "bg-purple-500",
    cooldown: "bg-teal-500",
    mobility: "bg-green-500",
  };

  return (
    <div className="min-h-screen bg-gray-950 flex flex-col">
      {/* Header: program, day and position, with the progress bar along its bottom edge */}
      <div className="px-4 py-2 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={onPause}
            className="text-gray-400 hover:text-white transition p-1 -ml-1"
            aria-label="Pause and go home"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
          </button>
          <div className="min-w-0">
            <div className="font-bold leading-tight truncate">{session.workout.programName}</div>
            <div className="text-xs text-gray-400 truncate">
              {variantLabel(session.workout)} &middot; <span>Exercise {session.currentExerciseIndex + 1} of {session.workout.exercises.length}</span>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <span className={`px-2 py-1 rounded-full text-xs font-bold ${phaseColors[exercise.phase] || "bg-gray-600"}`}>
            {exercise.phase.charAt(0).toUpperCase() + exercise.phase.slice(1)}
          </span>
          <span className="text-sm text-gray-400 font-mono">{elapsedStr}</span>
        </div>
      </div>
      <div className="h-1 bg-gray-800 overflow-hidden" aria-hidden="true">
        <div
          className="h-full bg-indigo-500 transition-all duration-500"
          style={{ width: `${progress}%` }}
        />
      </div>

      {/* Exercise Card */}
      <div className="flex-1 overflow-auto px-4 py-3 space-y-2">
        <ExerciseCard
          exercise={exercise}
          setNumber={session.currentSetNumber}
          weight={weight}
          equipmentDisplay={equipDisplay}
          previousPerformance={session.previousPerformances?.[exercise.id]}
          onEditWeight={weight > 0 || exercise.equipmentType === "assisted_pullup" || isWeighted(exercise, equipmentConfig) ? () => setShowWeightEditor(true) : undefined}
          onEditSets={view.isInserted ? undefined : () => setShowSetsEditor(true)}
          isCustomSet={view.isInserted}
        />

        {/* Exercise Timer */}
        {timedExercise && (timerRunning || showSwitchSides) && (
          <div className="bg-gray-900 rounded-2xl p-4 border border-teal-800/50 text-center">
            {showSwitchSides ? (
              <>
                <p className="text-teal-400 text-xs font-bold tracking-widest mb-3">SWITCH SIDES</p>
                <p className="text-4xl mb-2">↔</p>
                <p className="text-gray-300 text-sm">Side 1 done — get set for Side 2</p>
              </>
            ) : (
              <>
                <p className="text-teal-400 text-xs font-bold tracking-widest mb-1">EXERCISE TIMER</p>
                {exercise.isUnilateral && (
                  <p className="text-gray-400 text-xs mb-3">Side {timerSide} of 2</p>
                )}
                <div className="text-5xl font-bold font-mono mb-3">{formatTimeValue(timerRemaining)}</div>
                <div className="flex justify-center">
                  <svg width="100" height="100" className="-rotate-90">
                    <circle cx="50" cy="50" r="44" fill="none" stroke="#1f2937" strokeWidth="6" />
                    <circle
                      cx="50" cy="50" r="44" fill="none"
                      stroke="#14b8a6" strokeWidth="6" strokeLinecap="round"
                      strokeDasharray={`${2 * Math.PI * 44}`}
                      strokeDashoffset={`${2 * Math.PI * 44 * (1 - timerRemaining / timerDuration)}`}
                      className="transition-all duration-1000 ease-linear"
                    />
                  </svg>
                </div>
              </>
            )}
          </div>
        )}

        {/* Next Exercise Preview */}
        {nextExercise && (
          <div className="bg-gray-900/60 rounded-xl px-3 py-2 border border-gray-800/50 text-sm text-gray-300 truncate">
            <span className="text-xs text-gray-500 mr-2">Up Next</span>
            <span className="font-semibold">{nextExercise.phase === "warmup" ? "Warm-up: " : ""}{nextExercise.name}</span>
            {(session.resolvedWeights[nextExercise.id] ?? 0) > 0 && (
              <span className="text-xs text-gray-500"> &middot; {session.resolvedWeights[nextExercise.id]} lbs &middot; {nextExercise.sets} sets</span>
            )}
          </div>
        )}
      </div>

      {/* Action Buttons */}
      <div className="px-4 pt-1 pb-3 space-y-2">
        <div className="flex flex-wrap gap-2">
          {timedExercise && timerRunning ? (
            <button
              onClick={() => {
                setTimerRunning(false);
                setShowSwitchSides(false);
                setTimerSide(1);
                setTimedSeconds(timerDuration - timerRemaining);
                setShowCompletion(true);
              }}
              className="flex-1 py-3 rounded-xl bg-green-600 hover:bg-green-500 font-bold transition text-lg"
            >
              Done Early
            </button>
          ) : timedExercise && showSwitchSides ? (
            <>
              <button
                onClick={() => { setShowSwitchSides(false); setTimerSide(1); setTimedSeconds(timerDuration); setShowCompletion(true); }}
                className="flex-1 py-3 rounded-xl bg-gray-800 hover:bg-gray-700 font-semibold transition text-lg"
              >
                Skip Side 2
              </button>
              <button
                onClick={startSide2}
                className="flex-[2] py-3 rounded-xl bg-teal-600 hover:bg-teal-500 font-bold transition text-lg"
              >
                Start Side 2
              </button>
            </>
          ) : timedExercise && !timerRunning ? (
            <>
              <button
                onClick={onSkipSet}
                className="flex-1 py-3 rounded-xl bg-gray-800 hover:bg-gray-700 font-semibold transition text-lg"
              >
                {view.isInserted ? "Remove" : "Skip"}
              </button>
              <button
                onClick={startTimer}
                className="order-first basis-full sm:order-none sm:basis-0 flex-1 py-3 rounded-xl bg-teal-600 hover:bg-teal-500 font-bold transition text-lg"
              >
                Start Timer
              </button>
              <button
                onClick={() => setShowCompletion(true)}
                className="flex-[2] sm:flex-1 py-3 rounded-xl bg-green-600 hover:bg-green-500 font-bold transition text-lg"
              >
                Complete Set
              </button>
            </>
          ) : (
            <>
              <button
                onClick={onSkipSet}
                className="flex-1 py-3 rounded-xl bg-gray-800 hover:bg-gray-700 font-semibold transition text-lg"
              >
                {view.isInserted ? "Remove" : "Skip"}
              </button>
              <button
                onClick={() => setShowCompletion(true)}
                className="flex-[2] py-3 rounded-xl bg-green-600 hover:bg-green-500 font-bold transition text-lg"
              >
                Complete Set
              </button>
            </>
          )}
        </div>
        {finishedExercise && !session.isResting && !timerRunning && !showSwitchSides && (
          <button
            onClick={() => setShowAnotherSet(true)}
            className="w-full py-2.5 rounded-xl border border-gray-700 text-indigo-300 hover:bg-gray-900 font-semibold text-sm transition"
          >
            + Another set of {finishedExercise.name}
          </button>
        )}
        <div className="flex gap-2">
          {!view.isInserted && !timerRunning && !showSwitchSides && (
            <button
              onClick={() => setShowAddSet(true)}
              className="flex-1 py-2.5 rounded-xl border border-gray-700 text-indigo-300 hover:bg-gray-900 font-semibold text-sm transition"
            >
              + Add Set
            </button>
          )}
          {canSwap && !timerRunning && !showSwitchSides && (
            <button
              onClick={() => setShowSwap(true)}
              className="flex-1 whitespace-nowrap py-2.5 rounded-xl border border-gray-700 text-indigo-300 hover:bg-gray-900 font-semibold text-sm transition"
            >
              Swap / Do Later
            </button>
          )}
          <button
            onClick={() => setShowEndConfirm(true)}
            className="flex-1 py-2.5 rounded-xl text-red-400 hover:text-red-300 hover:bg-gray-900 text-sm font-semibold transition"
          >
            End Workout
          </button>
        </div>
      </div>

      {/* Rest Timer Overlay */}
      {session.isResting && (
        <RestTimer
          session={session}
          onSkipRest={onSkipRest}
          equipmentConfig={equipmentConfig}
          anotherSetOf={finishedExercise?.name}
          onAddAnotherSet={() => setShowAnotherSet(true)}
          onSwap={canSwap ? () => setShowSwap(true) : undefined}
        />
      )}

      {/* Set Completion Modal */}
      {showCompletion && (
        <SetCompletionModal
          exercise={exercise}
          setNumber={session.currentSetNumber}
          targetWeight={weight}
          weighted={isWeighted(exercise, equipmentConfig)}
          initialReps={timedSeconds ?? undefined}
          onSave={(reps, w, failed, rating, notes) => {
            setShowCompletion(false);
            setTimedSeconds(null);
            onCompleteSet(reps, w, failed, rating, notes);
          }}
          onCancel={() => { setShowCompletion(false); setTimedSeconds(null); }}
        />
      )}


      {/* Add a custom set at the current position */}
      {showAddSet && (
        <AddSetDialog
          exercise={exercise}
          weight={weight}
          equipmentConfig={equipmentConfig}
          showWeight={weight > 0 || exercise.equipmentType === "assisted_pullup" || isWeighted(exercise, equipmentConfig)}
          onSave={(reps, w) => { setShowAddSet(false); onInsertSet(reps, w); }}
          onCancel={() => setShowAddSet(false)}
        />
      )}

      {/* One more set of the exercise just finished, before this one */}
      {showAnotherSet && finishedExercise && onAddAnotherSet && (
        <AddSetDialog
          exercise={finishedExercise}
          weight={anotherSetWeight}
          initialReps={lastLogged?.actualReps}
          equipmentConfig={equipmentConfig}
          showWeight={anotherSetWeight > 0 || finishedExercise.equipmentType === "assisted_pullup" || isWeighted(finishedExercise, equipmentConfig)}
          title={`Another Set of ${finishedExercise.name}`}
          hint={`You'll do it before ${exercise.name}. As the last set, it counts toward progression.`}
          onSave={(reps, w) => { setShowAnotherSet(false); onAddAnotherSet(reps, w); }}
          onCancel={() => setShowAnotherSet(false)}
        />
      )}

      {/* Swap this exercise for another, or do it later */}
      {showSwap && onSwapExercise && (
        <SwapExerciseDialog
          exercise={exercise}
          workout={session.workout.exercises}
          definitions={definitions}
          loggedSets={session.completedSets.filter((s) => s.exerciseOrder === exercise.order).length}
          onSwap={async (definition) => {
            const swapped = await onSwapExercise(definition);
            if (swapped) setShowSwap(false);
            return swapped;
          }}
          onDoLater={canDoLater && onDoLater ? () => { setShowSwap(false); onDoLater(); } : undefined}
          onCancel={() => setShowSwap(false)}
        />
      )}

      {/* Weight Editor */}
      {showWeightEditor && (
        <WeightEditor
          currentWeight={weight}
          exercise={exercise}
          equipmentConfig={equipmentConfig}
          onSave={(newWeight) => {
            onUpdateWeight(exercise.id, newWeight);
            setShowWeightEditor(false);
          }}
          onCancel={() => setShowWeightEditor(false)}
        />
      )}

      {/* Sets Editor */}
      {showSetsEditor && (
        <SetsEditor
          currentSets={exercise.sets}
          completedSets={session.currentSetNumber - 1}
          onSave={(newSets) => {
            onUpdateSets(exercise.id, newSets);
            setShowSetsEditor(false);
          }}
          onCancel={() => setShowSetsEditor(false)}
        />
      )}

      {/* End Workout Confirmation */}
      {showEndConfirm && (
        <div className="fixed inset-0 bg-black/70 z-50 flex items-center justify-center">
          <div className="bg-gray-900 rounded-2xl p-6 max-w-sm mx-4 border border-gray-800">
            <h3 className="text-lg font-bold mb-2">End Workout?</h3>
            <p className="text-gray-400 text-sm mb-6">You still have exercises remaining.</p>
            <div className="space-y-3">
              <button
                onClick={() => setShowEndConfirm(false)}
                className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 font-bold transition"
              >
                Continue Workout
              </button>
              <button
                onClick={() => { setShowEndConfirm(false); onEndWorkout(); }}
                className="w-full py-3 rounded-xl bg-red-600 hover:bg-red-500 font-bold transition"
              >
                Save &amp; End Workout
              </button>
              <button
                onClick={() => { setShowEndConfirm(false); onDismiss(); }}
                className="w-full py-3 rounded-xl bg-gray-800 hover:bg-gray-700 font-semibold transition text-gray-400"
              >
                Discard &amp; Go Home
              </button>
            </div>
          </div>
        </div>
      )}


    </div>
  );
}
