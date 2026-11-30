"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { GymMachine, ResolvedExercise, UserEquipmentConfig } from "@/lib/types";
import { applyEquipmentChoice, equipmentChoiceValue, equipmentOptionGroups } from "@/lib/equipment-choices";
import { rebaseDraft } from "@/lib/equipment-draft";
import type { EquipmentFields } from "@/lib/refit-session";
import { EquipmentSections } from "@/components/settings/EquipmentSections";
import { EquipmentItemsSection } from "@/components/settings/EquipmentItemsSection";
import { ConfirmDeleteModal } from "@/components/ui/ConfirmDeleteModal";

interface Props {
  exercise?: ResolvedExercise; // the exercise the workout is on; absent in custom and checklist workouts
  config: UserEquipmentConfig; // as saved
  machines: GymMachine[];
  // Each reports its own error and resolves false on failure.
  onSaveConfig: (config: UserEquipmentConfig) => Promise<boolean>;
  onSwitchEquipment: (fields: EquipmentFields, todayOnly: boolean) => Promise<boolean>;
  onClose: () => void;
  machinesSlot: ReactNode; // the gym machines manager, which saves on its own
}

const sectionTitle = "text-sm font-bold text-gray-400 uppercase tracking-wider mb-3";

// Equipment, opened from a workout: switch what the current exercise is done with, and edit
// everything owned and the gym machines, without leaving the workout. Saving re-fits the rest of
// the workout to the new equipment (lib/refit-session.ts).
export function WorkoutEquipmentSheet({ exercise, config, machines, onSaveConfig, onSwitchEquipment, onClose, machinesSlot }: Props) {
  const current = exercise ? equipmentChoiceValue(exercise, config) : "";
  const [choice, setChoice] = useState(current);
  const [todayOnly, setTodayOnly] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [switched, setSwitched] = useState<string | null>(null);

  const [draft, setDraft] = useState(config);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  // When the saved equipment changes (a Save, an item saved on its own), take it but keep any
  // edits not saved yet.
  const savedRef = useRef(config);
  useEffect(() => {
    const previous = savedRef.current;
    savedRef.current = config;
    setDraft((d) => rebaseDraft(d, previous, config));
  }, [config]);
  useEffect(() => { setChoice(current); }, [current]);

  // A machine with typed-in weights needs those weights entered; add it under Gym machines instead.
  const groups = equipmentOptionGroups(config, machines, current)
    .map((g) => ({ ...g, options: g.options.filter((o) => o.value !== "machine:" || current === "machine:") }))
    .filter((g) => g.options.length > 0);
  const label = (value: string) => groups.flatMap((g) => g.options).find((o) => o.value === value)?.label ?? value;

  const dirty = JSON.stringify(draft) !== JSON.stringify(config);

  async function switchEquipment() {
    if (!exercise) return;
    setSwitching(true);
    setSwitched(null);
    const ok = await onSwitchEquipment(applyEquipmentChoice(choice, config), todayOnly);
    setSwitching(false);
    if (ok) setSwitched(`✓ ${exercise.name} now uses ${label(choice)}${todayOnly ? " for this workout" : ""}`);
  }

  async function save() {
    setSaving(true);
    setSaved(false);
    const ok = await onSaveConfig(draft);
    setSaving(false);
    setSaved(ok);
  }

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="workout-equipment-title" className="fixed inset-0 z-50 bg-gray-950 flex flex-col">
      <div className="px-4 py-3 flex items-center justify-between border-b border-gray-800">
        <h2 id="workout-equipment-title" className="text-lg font-bold">Equipment</h2>
        <button
          type="button"
          onClick={() => (dirty ? setConfirmDiscard(true) : onClose())}
          aria-label="Close equipment"
          className="h-9 px-4 rounded-xl bg-gray-800 hover:bg-gray-700 text-sm font-semibold"
        >
          Done
        </button>
      </div>

      <div className="flex-1 overflow-auto px-4 py-4 pb-28">
        <div className="max-w-lg mx-auto">
          {exercise && <section className="mb-6">
            <h3 className={sectionTitle}>This exercise</h3>
            <div className="bg-gray-900 rounded-xl border border-gray-800 p-4 space-y-3">
              <label htmlFor="workout-exercise-equipment" className="block text-sm font-medium">
                Equipment for {exercise.name}
              </label>
              <select
                id="workout-exercise-equipment"
                value={choice}
                onChange={(e) => { setChoice(e.target.value); setSwitched(null); }}
                className="input-field w-full"
              >
                {groups.map((g) => (
                  <optgroup key={g.label} label={g.label}>
                    {g.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </optgroup>
                ))}
              </select>
              <fieldset className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
                <legend className="sr-only">How long to use it</legend>
                <label className="inline-flex items-center gap-2">
                  <input type="radio" name="equipment-scope" checked={!todayOnly} onChange={() => setTodayOnly(false)} />
                  From now on
                </label>
                <label className="inline-flex items-center gap-2">
                  <input type="radio" name="equipment-scope" checked={todayOnly} onChange={() => setTodayOnly(true)} />
                  Just this workout
                </label>
              </fieldset>
              {todayOnly && (
                <p className="text-xs text-gray-400">The exercise&apos;s program weight won&apos;t progress from this workout, since it belongs to the usual equipment.</p>
              )}
              <button
                type="button"
                disabled={choice === current || switching}
                onClick={switchEquipment}
                aria-label={`Use for ${exercise.name}`}
                className="w-full h-11 rounded-xl bg-indigo-600 hover:bg-indigo-500 font-semibold disabled:opacity-50 inline-flex items-center justify-center gap-2"
              >
                {switching && <span className="animate-spin rounded-full h-4 w-4 border-b-2 border-white" aria-hidden="true" />}
                {switching ? "Saving…" : "Use this equipment"}
              </button>
              {switched && <p role="status" className="text-sm text-green-400">{switched}</p>}
            </div>
          </section>}

          <EquipmentSections config={draft} onChange={(updates) => { setDraft((d) => ({ ...d, ...updates })); setSaved(false); }} />
          <EquipmentItemsSection items={config.items ?? []} onSaveItems={(items) => onSaveConfig({ ...config, items })} />

          <section className="mb-6">
            <h3 className={sectionTitle}>Gym machines</h3>
            {machinesSlot}
          </section>
        </div>
      </div>

      {(dirty || saving || saved) && (
        <div className="fixed bottom-0 left-0 right-0 px-4 pb-4 pt-2 bg-gray-950/95 border-t border-gray-800">
          <div className="max-w-lg mx-auto">
            {dirty || saving ? (
              <button
                type="button"
                onClick={save}
                disabled={saving}
                className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 font-bold transition disabled:opacity-50"
              >
                {saving ? "Saving…" : "Save equipment"}
              </button>
            ) : (
              <p role="status" className="text-center text-green-400 font-medium py-2">&#x2713; Saved{exercise ? " — the rest of the workout uses it" : ""}</p>
            )}
          </div>
        </div>
      )}

      {confirmDiscard && (
        <ConfirmDeleteModal
          title="Discard changes"
          message="Your equipment edits aren't saved. Throw them away and go back to the workout?"
          confirmLabel="Discard"
          cancelLabel="Keep editing"
          onCancel={() => setConfirmDiscard(false)}
          onConfirm={() => { setConfirmDiscard(false); onClose(); }}
        />
      )}
    </div>
  );
}
