"use client";

import type { ResolvedExercise, EquipmentDisplay, PreviousExercisePerformance } from "@/lib/types";
import { repTargetDisplay, formatRestTime, formatTimeValue, isTimeBased, cleanWeight } from "@/lib/types";
import { equipmentDisplayText } from "@/lib/equipment-calculator";

interface ExerciseCardProps {
  exercise: ResolvedExercise;
  setNumber: number;
  weight: number;
  equipmentDisplay: EquipmentDisplay;
  previousPerformance?: PreviousExercisePerformance;
  onEditWeight?: () => void;
  onEditSets?: () => void;
  isCustomSet?: boolean; // the current set was added mid-exercise (see lib/inserted-set.ts)
}

function PlateLoadGuide({ equipmentDisplay }: { equipmentDisplay: EquipmentDisplay }) {
  if (equipmentDisplay.type !== "barbell" && equipmentDisplay.type !== "pulley") return null;

  const { config } = equipmentDisplay;
  const loadLocation = equipmentDisplay.type === "pulley"
    ? "Load on pin"
    : config.isLandmine
      ? "Load one end"
      : "Load each side";

  return (
    <div
      role="group"
      aria-label="Plate loading instructions"
      className="mt-2 border-t border-indigo-800/50 pt-2"
    >
      {config.perSide.length === 0 ? (
        <p className="text-sm font-medium text-indigo-200">
          {equipmentDisplay.type === "pulley"
            ? "No plates needed"
            : config.barWeight === 0
              ? "No plates needed"
              : `No plates — use the ${cleanWeight(config.barWeight)} lb bar`}
        </p>
      ) : (
        <>
          <p className="mb-1.5 text-xs font-bold uppercase tracking-wider text-indigo-400">
            {loadLocation}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {config.perSide.map(({ plate, count }) => (
              <span
                key={plate}
                className="rounded-lg border border-indigo-700/60 bg-indigo-900/60 px-2 py-1 text-sm font-semibold text-indigo-100"
              >
                {cleanWeight(plate)} lb plate &times; {count}
              </span>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function previousPerformanceText(exercise: ResolvedExercise, performance: PreviousExercisePerformance): string {
  // Assisted exercises store the band count in weight; show it instead of lb (and alongside the time for holds).
  const bands = exercise.equipmentType === "assisted_pullup" && performance.weight > 0
    ? `${cleanWeight(performance.weight)} ${performance.weight === 1 ? "band" : "bands"}`
    : null;
  if (isTimeBased(exercise)) return bands ? `${bands} × ${formatTimeValue(performance.reps)}` : formatTimeValue(performance.reps);
  if (bands) return `${bands} × ${performance.reps}`;
  if (exercise.equipmentType === "bodyweight" || performance.weight <= 0) return `${performance.reps} reps`;
  return `${cleanWeight(performance.weight)} lb × ${performance.reps}`;
}

function EquipmentContent({ exercise, equipmentDisplay, editable, previousPerformance }: {
  exercise: ResolvedExercise;
  equipmentDisplay: EquipmentDisplay;
  editable: boolean;
  previousPerformance?: PreviousExercisePerformance;
}) {
  return (
    <div>
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-indigo-300 font-semibold">
            {equipmentDisplayText(equipmentDisplay)}
          </div>
          {equipmentDisplay.type === "powerblock" && equipmentDisplay.weight > 0 && equipmentDisplay.instructions.label !== "—" && (
            <div className="text-indigo-400/70 text-xs mt-0.5">
              {equipmentDisplay.instructions.label}
            </div>
          )}
        </div>
        {editable && <span className="shrink-0 text-indigo-400 text-xs">Edit weight</span>}
      </div>
      {previousPerformance && (
        <p className="mt-1.5 text-sm font-medium text-gray-300">
          Last time: {previousPerformanceText(exercise, previousPerformance)}
        </p>
      )}
      <PlateLoadGuide equipmentDisplay={equipmentDisplay} />
    </div>
  );
}

export function ExerciseCard({ exercise, setNumber, weight, equipmentDisplay, previousPerformance, onEditWeight, onEditSets, isCustomSet }: ExerciseCardProps) {
  return (
    <div className="bg-gray-900 rounded-2xl p-4 border border-gray-800">
      {/* Exercise name (the header shows the phase) */}
      <h2 className="text-xl font-bold leading-tight mb-3">{exercise.name}</h2>

      {/* Set / reps / rest in one row */}
      <div className={`grid gap-2 mb-3 ${exercise.restSeconds > 0 ? "grid-cols-3" : "grid-cols-2"}`}>
        <div
          className={`bg-gray-800 rounded-xl px-2 py-2 text-center ${onEditSets ? "cursor-pointer active:bg-gray-700" : ""}`}
          onClick={onEditSets}
        >
          <div className="text-xs text-gray-400">{onEditSets ? <span className="text-indigo-400">Edit</span> : "Set"}</div>
          <div className="text-base font-bold whitespace-nowrap">Set {setNumber} of {exercise.sets}</div>
          {isCustomSet && <span className="mt-0.5 inline-block px-2 py-0.5 rounded-full bg-amber-600 text-xs">Custom set</span>}
        </div>
        <div className="bg-gray-800 rounded-xl px-2 py-2 text-center">
          <div className="text-xs text-gray-400">{isTimeBased(exercise) ? "Duration" : "Reps"}</div>
          <div className="text-base font-bold">{repTargetDisplay(exercise.repMin, exercise.repMax, exercise, setNumber)}</div>
        </div>
        {exercise.restSeconds > 0 && (
          <div className="bg-gray-800 rounded-xl px-2 py-2 text-center">
            <div className="text-xs text-gray-400">Recovery</div>
            <div className="text-base font-bold">{formatRestTime(exercise.restSeconds)}</div>
          </div>
        )}
      </div>

      {/* Equipment */}
      {onEditWeight ? (
        <button
          type="button"
          onClick={onEditWeight}
          className="bg-indigo-950/50 border border-indigo-800/50 rounded-xl p-3 mb-3 w-full text-left cursor-pointer active:bg-indigo-950/80"
        >
          <EquipmentContent exercise={exercise} equipmentDisplay={equipmentDisplay} editable previousPerformance={previousPerformance} />
        </button>
      ) : (
        <div className="bg-indigo-950/50 border border-indigo-800/50 rounded-xl p-3 mb-3">
          <EquipmentContent exercise={exercise} equipmentDisplay={equipmentDisplay} editable={false} previousPerformance={previousPerformance} />
        </div>
      )}

      {/* Unilateral */}
      {exercise.isUnilateral && (
        <div className="text-orange-400 font-semibold text-sm mb-2">
          &#x2194; Each Side
        </div>
      )}

      {/* Notes */}
      {exercise.notes && (
        <div className="bg-gray-800/50 rounded-xl px-3 py-2 text-sm text-gray-400">
          {exercise.notes}
        </div>
      )}

      {/* Progression */}
      {exercise.progressionRule !== "none" && exercise.progressionRule !== "maintain" && (
        <div className="text-green-400 text-xs mt-2">
          &#x2197; Progression: {exercise.progressionRule.replace(/_/g, " ")}
        </div>
      )}
    </div>
  );
}
