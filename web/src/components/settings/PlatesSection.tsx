"use client";

import { useState } from "react";
import { ConfirmDeleteModal } from "@/components/ui/ConfirmDeleteModal";
import { validatePlateSize } from "@/lib/plate-sizes";
import type { UserEquipmentConfig } from "@/lib/types";
import { cleanWeight } from "@/lib/types";

interface Props {
  config: UserEquipmentConfig;
  onChange: (patch: Partial<UserEquipmentConfig>) => void;
}

export function PlatesSection({ config, onChange }: Props) {
  const [newWeight, setNewWeight] = useState("");
  const [newCount, setNewCount] = useState("2");
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<number | null>(null);
  const plates = [...config.plates].sort((a, b) => b.weight - a.weight);

  function setCount(weight: number, totalOwned: number) {
    onChange({ plates: config.plates.map((p) => (p.weight === weight ? { weight, totalOwned } : p)) });
  }

  function addSize(e: React.FormEvent) {
    e.preventDefault();
    const result = validatePlateSize(newWeight, newCount, config.plates);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onChange({ plates: [...config.plates, result.plate].sort((a, b) => b.weight - a.weight) });
    setNewWeight("");
    setNewCount("2");
    setError(null);
  }

  const removingPlate = plates.find((p) => p.weight === removing);

  return (
    <section className="mb-6">
      <h2 className="text-sm font-bold text-gray-400 uppercase tracking-wider mb-3">
        Weight Plates
      </h2>
      <p className="text-xs text-gray-500 mb-3">Total plates owned (both sides combined)</p>
      <div className="bg-gray-900 rounded-xl border border-gray-800 divide-y divide-gray-800">
        {plates.map(({ weight, totalOwned }) => (
          <div key={weight} className="px-4 py-3 flex justify-between items-center gap-3">
            <span className={`font-medium ${totalOwned === 0 ? "opacity-40" : ""}`}>{cleanWeight(weight)} lb</span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setCount(weight, Math.max(0, totalOwned - 1))}
                className="w-8 h-8 rounded-lg bg-gray-800 hover:bg-gray-700 flex items-center justify-center text-lg font-bold transition"
                aria-label={`Decrease ${weight} lb plates`}
              >
                −
              </button>
              <span className="w-6 text-center font-mono">{totalOwned}</span>
              <button
                type="button"
                onClick={() => setCount(weight, totalOwned + 1)}
                className="w-8 h-8 rounded-lg bg-gray-800 hover:bg-gray-700 flex items-center justify-center text-lg font-bold transition"
                aria-label={`Increase ${weight} lb plates`}
              >
                +
              </button>
              <button
                type="button"
                onClick={() => setRemoving(weight)}
                className="text-xs text-red-400 hover:text-red-300 px-1"
                aria-label={`Remove ${weight} lb plate size`}
              >
                Remove…
              </button>
            </div>
          </div>
        ))}
        <form onSubmit={addSize} noValidate className="px-4 py-3 flex flex-wrap items-end gap-3">
          <label className="flex-1 min-w-28 text-xs text-gray-400">
            Plate weight (lb)
            <input type="text" inputMode="decimal" value={newWeight} onChange={(e) => setNewWeight(e.target.value)} className="input-field w-full mt-1" />
          </label>
          <label className="w-24 text-xs text-gray-400">
            How many
            <input type="text" inputMode="numeric" value={newCount} onChange={(e) => setNewCount(e.target.value)} className="input-field w-full mt-1" />
          </label>
          <button type="submit" className="h-10 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-sm font-semibold">
            Add plate size
          </button>
          {error && <p role="alert" className="w-full text-sm text-red-400">{error}</p>}
        </form>
      </div>
      {removingPlate && (
        <ConfirmDeleteModal
          title={`Remove ${cleanWeight(removingPlate.weight)} lb plates`}
          message={`Remove the ${cleanWeight(removingPlate.weight)} lb size and its count (${removingPlate.totalOwned})? Once you save, workouts stop loading it. You can add it again.`}
          confirmLabel="Remove"
          onCancel={() => setRemoving(null)}
          onConfirm={() => { onChange({ plates: config.plates.filter((p) => p.weight !== removingPlate.weight) }); setRemoving(null); }}
        />
      )}
    </section>
  );
}
