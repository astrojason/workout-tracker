"use client";

import { useState } from "react";
import type { ExerciseDefinition, ResolvedExercise } from "@/lib/types";
import { swapChoices, type SwapChoice } from "@/lib/swap-exercise";

// For a machine that's broken or in use: pick another exercise for today, or put this one off.
export function SwapExerciseDialog({ exercise, workout, definitions, loggedSets, onSwap, onDoLater, onCancel }: {
  exercise: ResolvedExercise;
  workout: ResolvedExercise[];
  definitions: Record<string, ExerciseDefinition> | null; // null while the library loads
  loggedSets: number;
  onSwap: (definition: ExerciseDefinition) => Promise<boolean>; // false = it failed and was reported
  onDoLater?: () => void; // absent when there's nothing to do first
  onCancel: () => void;
}) {
  const [search, setSearch] = useState("");
  const [swapping, setSwapping] = useState(false);
  const { similar, others } = swapChoices(exercise, workout, definitions ?? {}, search);

  async function choose(definition: ExerciseDefinition) {
    setSwapping(true);
    const swapped = await onSwap(definition);
    if (!swapped) setSwapping(false);
  }

  const section = (title: string, choices: SwapChoice[]) => choices.length > 0 && (
    <section aria-label={title} className="mb-3">
      <h4 className="text-xs font-bold uppercase tracking-wider text-gray-500 mb-1">{title}</h4>
      <ul className="space-y-1">
        {choices.map(({ definition, note }) => (
          <li key={definition.id}>
            <button
              type="button"
              disabled={swapping}
              onClick={() => choose(definition)}
              className="w-full text-left rounded-xl bg-gray-800 hover:bg-gray-700 px-3 py-2.5 transition disabled:opacity-50"
            >
              <span className="block font-semibold">{definition.name}</span>
              <span className="block text-xs text-gray-400">
                {[definition.equipmentType.replace(/_/g, " "), definition.muscleGroups.join(", ")].filter(Boolean).join(" · ")}
              </span>
              {note && <span className="block text-xs text-amber-400">{note}</span>}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );

  return (
    <div className="fixed inset-0 bg-black/70 z-50 flex items-end sm:items-center justify-center">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="swap-title"
        className="bg-gray-900 rounded-t-2xl sm:rounded-2xl w-full max-w-md max-h-[85dvh] flex flex-col p-5 border border-gray-800"
      >
        <h3 id="swap-title" className="text-lg font-bold">Swap {exercise.name}</h3>
        <p className="text-xs text-gray-500 mb-3">
          Just for today; your program stays the same.
          {loggedSets > 0 && ` The ${loggedSets === 1 ? "set" : `${loggedSets} sets`} you've logged will be kept, and the new exercise starts from set 1.`}
        </p>
        {onDoLater && (
          <button
            type="button"
            disabled={swapping}
            onClick={onDoLater}
            className="w-full mb-3 py-3 rounded-xl border border-gray-700 text-indigo-300 hover:bg-gray-800 font-semibold transition disabled:opacity-50"
          >
            Do It Later
            <span className="block text-xs font-normal text-gray-400">Machine in use? Do the next exercise first.</span>
          </button>
        )}
        <input
          type="search"
          aria-label="Search exercises"
          placeholder="Search your library"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="input-field w-full mb-3"
        />
        <div className="flex-1 min-h-0 overflow-y-auto">
          {section("Same muscles", similar)}
          {section(similar.length > 0 ? "Everything else" : "Your library", others)}
          {similar.length + others.length === 0 && (
            <p className="text-sm text-gray-400 py-4 text-center">
              {definitions === null ? "Loading your library…" : search.trim() ? "No exercises match." : "There are no other exercises in your library."}
            </p>
          )}
        </div>
        <button type="button" disabled={swapping} onClick={onCancel} className="mt-3 w-full py-3 rounded-xl bg-gray-800 hover:bg-gray-700 font-semibold transition disabled:opacity-50">
          {swapping ? "Swapping…" : "Cancel"}
        </button>
      </div>
    </div>
  );
}
