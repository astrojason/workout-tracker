"use client";

import type { Program, Workout } from "@/lib/types";
import { WeeklyOverview } from "./WeeklyOverview";
import { useState } from "react";

function getThisWeekDates(): Record<string, string> {
  const today = new Date();
  const dayIdx = today.getDay();
  const mondayOffset = dayIdx === 0 ? -6 : 1 - dayIdx;
  const monday = new Date(today);
  monday.setDate(today.getDate() + mondayOffset);
  const FULL_DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  const result: Record<string, string> = {};
  FULL_DAYS.forEach((name, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    result[name] = d.toLocaleDateString("en-CA");
  });
  return result;
}

interface ProgramCardProps {
  program: Program;
  week: number;
  todaysWorkout: Workout | null;
  availableDays: string[];
  completedDays: Set<string>;
  skippedDays?: Set<string>;
  // Returns whether the workout actually started, so the button knows
  // whether to keep showing its loading state or release it.
  onStartWorkout: (workout: Workout) => boolean | Promise<boolean>; // must not throw: report failures and return false
  onSelectDay: (day: string) => boolean | Promise<boolean>;
  // Marks a scheduled day as deliberately skipped rather than leaving it as
  // silence in history. Optional so callers that don't support it (e.g. tests
  // pinned to the old prop set) still render.
  onSkipDay?: (day: string) => void;
  // Every workout (variant) scheduled for a day. When a day has two or more, starting it
  // asks which one to do. Absent = each day has just the one workout.
  variantsForDay?: (day: string) => Workout[];
}

export function ProgramCard({
  program, week, todaysWorkout, availableDays, completedDays, skippedDays,
  onStartWorkout, onSelectDay, onSkipDay, variantsForDay,
}: ProgramCardProps) {
  const [showDays, setShowDays] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [choosing, setChoosing] = useState<Workout[] | null>(null);
  const weekDates = getThisWeekDates();
  const todayISO = new Date().toLocaleDateString("en-CA");
  const isCompleted = todaysWorkout ? completedDays.has(todayISO) : false;
  const isTodaySkipped = todaysWorkout ? (skippedDays?.has(todayISO) ?? false) : false;

  // Starting a workout is otherwise a synchronous local state flip with no
  // network round-trip, so React batches it into the same commit as this
  // click — the loading state would never actually paint. Deferring the real
  // call to the next tick forces a commit in between, so the button visibly
  // reacts to the click (and can't be double-fired) even though the whole
  // operation is normally instant.
  function handleStart(workout: Workout, chosen = false) {
    if (isStarting) return;
    const variants = chosen ? [] : (variantsForDay?.(workout.dayOfWeek) ?? []);
    if (variants.length > 1) {
      setChoosing(variants);
      return;
    }
    setIsStarting(true);
    setTimeout(async () => {
      const started = await onStartWorkout(workout);
      if (!started) setIsStarting(false);
    }, 0);
  }

  function handleSelectDay(day: string) {
    if (isStarting) return;
    setShowDays(false);
    const variants = variantsForDay?.(day) ?? [];
    if (variants.length > 1) {
      setChoosing(variants);
      return;
    }
    setIsStarting(true);
    setTimeout(async () => {
      const started = await onSelectDay(day);
      if (!started) setIsStarting(false);
    }, 0);
  }

  function handleChoose(workout: Workout) {
    setChoosing(null);
    handleStart({ ...workout, dayOfWeek: workout.dayOfWeek }, true);
  }

  return (
    <div data-testid="program-card" className="desk-flat bg-gray-900 rounded-2xl p-5 border border-gray-800">
      {/* Header */}
      <div className="flex justify-between items-start mb-4">
        <div>
          <h2 className="text-lg font-bold">{program.name}</h2>
          <p className="text-sm text-gray-400">
            Week {week} of {program.totalWeeks}
          </p>
        </div>
      </div>

      {/* Weekly Overview */}
      <WeeklyOverview
        availableDays={availableDays}
        completedDays={completedDays}
        skippedDays={skippedDays}
      />

      {/* Today's Workout Button */}
      {todaysWorkout && (
        <button
          onClick={() => handleStart(todaysWorkout)}
          disabled={isCompleted || isTodaySkipped || isStarting}
          aria-busy={isStarting}
          className={`w-full mt-4 p-4 rounded-xl font-semibold flex items-center justify-between transition ${
            isCompleted
              ? "bg-green-700 cursor-default"
              : isTodaySkipped
              ? "bg-amber-950/60 cursor-default"
              : "bg-indigo-600 hover:bg-indigo-500 disabled:opacity-70"
          }`}
        >
          <div className="text-left">
            <div className="font-bold">
              {isCompleted
                ? "Today's Workout Completed"
                : isTodaySkipped
                  ? "Today's Workout Skipped"
                  : isStarting
                    ? "Starting..."
                    : `Start ${todaysWorkout.dayOfWeek}`}
            </div>
            <div className="text-sm opacity-80">
              {todaysWorkout.exercises.length} exercises
            </div>
          </div>
          {isStarting ? (
            <span
              role="status"
              aria-label="Starting workout"
              className="h-6 w-6 rounded-full border-2 border-white/40 border-t-white animate-spin"
            />
          ) : (
            <span className="text-2xl">
              {isCompleted ? "\u2713" : isTodaySkipped ? "\u2013" : "\u25B6"}
            </span>
          )}
        </button>
      )}

      {todaysWorkout && !isCompleted && !isTodaySkipped && onSkipDay && (
        <button
          onClick={() => onSkipDay(todaysWorkout.dayOfWeek)}
          className="w-full mt-1 text-xs text-gray-500 hover:text-gray-300 py-1"
        >
          Mark today as skipped
        </button>
      )}

      {choosing && (
        <div role="dialog" aria-label={`Choose a ${choosing[0].dayOfWeek} workout`} className="mt-3 rounded-xl border border-gray-700 bg-gray-950 p-3">
          <div className="text-sm text-gray-400 mb-2">Which {choosing[0].dayOfWeek} workout?</div>
          <div className="space-y-1">
            {choosing.map((v) => (
              <button
                key={v.id}
                onClick={() => handleChoose(v)}
                className="w-full text-left px-3 py-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 font-semibold flex justify-between"
              >
                <span>{v.variant ?? v.dayOfWeek}</span>
                <span className="text-sm opacity-80">{v.exercises.length} exercises</span>
              </button>
            ))}
          </div>
          <button onClick={() => setChoosing(null)} className="mt-2 text-sm text-gray-400 hover:text-gray-300">Cancel</button>
        </div>
      )}

      {/* Different Day */}
      <button
        onClick={() => setShowDays(!showDays)}
        className="w-full mt-2 text-sm text-gray-400 hover:text-gray-300 py-2"
      >
        {showDays ? "Hide days" : "Choose different day"}
      </button>

      {showDays && (
        <div className="mt-2 space-y-1">
          {availableDays.map((day) => {
            const dayDone = completedDays.has(weekDates[day] ?? "");
            const daySkipped = !dayDone && (skippedDays?.has(weekDates[day] ?? "") ?? false);
            return (
              <div key={day} className="flex items-center gap-1">
                <button
                  onClick={() => handleSelectDay(day)}
                  disabled={isStarting}
                  className="flex-1 text-left px-3 py-2 rounded-lg hover:bg-gray-800 text-sm flex justify-between items-center disabled:opacity-50"
                >
                  <span>{day}</span>
                  {dayDone && <span className="text-green-400 text-xs">Done</span>}
                  {daySkipped && <span className="text-amber-500 text-xs">Skipped</span>}
                </button>
                {!dayDone && !daySkipped && onSkipDay && (
                  <button
                    onClick={() => onSkipDay(day)}
                    disabled={isStarting}
                    className="px-2 py-2 rounded-lg text-xs text-gray-500 hover:text-gray-300 hover:bg-gray-800 disabled:opacity-50"
                  >
                    Skip
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
