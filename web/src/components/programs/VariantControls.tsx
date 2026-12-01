"use client";

import { useState } from "react";
import type { Workout } from "@/lib/types";
import { validateVariantName } from "@/lib/workout-variants";
import { ConfirmDeleteModal } from "@/components/ui/ConfirmDeleteModal";
import { useError } from "@/components/providers/ErrorProvider";

type Mode = { kind: "add" } | { kind: "rename" } | { kind: "delete" };

// Add / rename / delete the workout variants (e.g. Gym, Home Gym) of one program day.
// Changes apply to every week of the program.
export function VariantControls({ workout, siblings, onAdd, onRename, onDelete }: {
  workout: Workout;
  siblings: Workout[]; // every workout of this day, including `workout`
  onAdd: (name: string) => Promise<void>;
  onRename: (name: string) => Promise<void>;
  onDelete: () => Promise<void>;
}) {
  const { showError } = useError();
  const [mode, setMode] = useState<Mode | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const others = siblings.filter((s) => s.id !== workout.id).map((s) => s.variant ?? "");
  const existing = mode?.kind === "rename" ? others : siblings.map((s) => s.variant ?? "");
  const error = mode && mode.kind !== "delete" && name ? validateVariantName(name, existing.filter(Boolean)) : null;

  function open(m: Mode) {
    setMode(m);
    setName(m.kind === "rename" ? (workout.variant ?? "") : "");
    setDone(null);
  }

  async function run(label: string, work: () => Promise<void>) {
    setBusy(true);
    try {
      await work();
      setMode(null);
      setDone(label);
      setTimeout(() => setDone(null), 2500);
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  }

  const label = workout.variant ?? "this workout";
  return (
    <div className="flex items-center gap-2 text-xs">
      <button onClick={() => open({ kind: "add" })} className="text-indigo-400 hover:text-indigo-300 font-semibold">+ Variant</button>
      <button onClick={() => open({ kind: "rename" })} className="text-gray-500 hover:text-gray-300">{workout.variant ? "Rename" : "Name"}</button>
      {siblings.length > 1 && (
        <button onClick={() => open({ kind: "delete" })} className="text-gray-500 hover:text-red-400">Delete variant</button>
      )}
      {done && <span role="status" className="text-green-400">✓ {done}</span>}

      {mode && mode.kind !== "delete" && (
        <div className="fixed inset-0 bg-black/70 z-50 flex items-end sm:items-center justify-center">
          <form
            className="bg-gray-900 rounded-t-2xl sm:rounded-2xl w-full max-w-md p-6 border border-gray-800"
            onSubmit={(e) => {
              e.preventDefault();
              if (validateVariantName(name, existing.filter(Boolean)) || busy) return;
              if (mode.kind === "add") run(`Added ${name.trim()}`, () => onAdd(name.trim()));
              else run(`Renamed to ${name.trim()}`, () => onRename(name.trim()));
            }}
          >
            <h3 className="text-lg font-bold mb-2">
              {mode.kind === "add" ? `Add a ${workout.dayOfWeek} workout` : `Name this ${workout.dayOfWeek} workout`}
            </h3>
            <p className="text-sm text-gray-400 mb-4">
              {mode.kind === "add"
                ? `Starts as a copy of ${workout.variant ?? "the current workout"}, for every week of the program.`
                : "Renames it in every week of the program."}
            </p>
            <input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Home Gym"
              aria-label="Workout name"
              className="w-full px-3 py-2 rounded-lg bg-gray-800 border border-gray-700 mb-2"
            />
            {error && <p role="alert" className="text-sm text-red-400 mb-2">{error}</p>}
            <div className="flex gap-3 mt-4">
              <button type="button" onClick={() => setMode(null)} disabled={busy} className="flex-1 py-3 rounded-xl bg-gray-800 hover:bg-gray-700 font-semibold disabled:opacity-50">Cancel</button>
              <button
                type="submit"
                disabled={busy || !name.trim() || !!error}
                aria-busy={busy}
                className="flex-1 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 font-bold disabled:opacity-50"
              >
                {busy ? "Saving…" : mode.kind === "add" ? "Add" : "Save"}
              </button>
            </div>
          </form>
        </div>
      )}

      {mode?.kind === "delete" && (
        <ConfirmDeleteModal
          title="Delete workout variant"
          message={`Delete the ${workout.dayOfWeek} "${label}" workout and its exercises from every week of this program? Past sessions in History are kept.`}
          isConfirming={busy}
          onCancel={() => !busy && setMode(null)}
          onConfirm={() => run(`Deleted ${label}`, onDelete)}
        />
      )}
    </div>
  );
}
