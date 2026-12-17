"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { variantLabel } from "@/lib/workout-variants";
import type { CompletedSet, ExerciseDefinition, PRResult, WorkoutSessionDoc } from "@/lib/types";
import { formatDuration, setLoadLabel } from "@/lib/types";
import { useError } from "@/components/providers/ErrorProvider";
import { ConfirmDeleteModal } from "@/components/ui/ConfirmDeleteModal";
import { CopySessionButton } from "@/components/history/CopySessionButton";
import { AddExerciseForm } from "@/components/history/AddExerciseForm";
import { DeleteExerciseModal } from "@/components/history/DeleteExerciseModal";
import { SetNoteButton } from "@/components/history/SetNoteButton";
import { groupSetsByOccurrence, type SetGroup } from "@/lib/set-groups";
import { formatMeasure, isLoggedWorkSet, isWorkingSet, sessionDate } from "@/lib/overview-stats";
import { applyDrafts, countChanges, draftError, isDraftChanged, toDraft } from "@/lib/session-edit";
import type { SetDraft } from "@/lib/session-edit";

export type SessionUpdate = { sets: CompletedSet[]; durationSeconds: number };
export const fmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });
export const statusOf = (s: WorkoutSessionDoc): "completed" | "partial" | "skipped" => (s.skipped ? "skipped" : s.completed ? "completed" : "partial");
export const STATUS_LABEL = { completed: "Completed", partial: "Partial", skipped: "Skipped" } as const;
export const STATUS_STYLE = { completed: "text-green-400", partial: "text-gray-300", skipped: "text-amber-400" } as const;

type Confirm = { kind: "discard" } | { kind: "remove"; set: CompletedSet } | { kind: "delete" };

// One logged session, editable. Desktop History and the session page both use it; narrow screens
// (and any width too tight for the table) stack each set into a card (CSS only), so the two can't drift apart in what they let you do.
export function SessionEditor({ showSessionLink = true, session, definitions, onDirtyChange, onSave, onDelete, onAddExercise, onDeleteExercise, onExerciseDeleted }: {
  showSessionLink?: boolean; // off on the session page itself
  session: WorkoutSessionDoc;
  definitions: Record<string, ExerciseDefinition>;
  onDirtyChange: (dirty: boolean) => void;
  onSave: (update: SessionUpdate) => Promise<void>;
  onDelete: () => Promise<void>;
  onAddExercise: (sets: CompletedSet[]) => Promise<PRResult[]>;
  onDeleteExercise: (setIds: string[]) => Promise<void>;
  onExerciseDeleted: (message: string) => void;
}) {
  const [exerciseTarget, setExerciseTarget] = useState<SetGroup | null>(null);
  const { showError } = useError();
  const sets = useMemo(() => session.sets ?? [], [session.sets]);
  const originalMinutes = Math.round(session.durationSeconds / 60);
  const [drafts, setDrafts] = useState<SetDraft[]>(() => sets.map(toDraft));
  const [removed, setRemoved] = useState<Set<string>>(new Set());
  const [minutes, setMinutes] = useState(String(originalMinutes));
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [deleting, setDeleting] = useState(false);

  const minutesValid = /^\d+$/.test(minutes.trim());
  const changes = countChanges(sets, drafts, removed, originalMinutes, minutesValid ? Number(minutes.trim()) : NaN);
  const byId = new Map(drafts.map((d) => [d.id, d]));
  const errors = drafts.filter((d) => !removed.has(d.id) && draftError(d) !== null).length + (minutesValid ? 0 : 1);
  useEffect(() => onDirtyChange(changes > 0), [changes, onDirtyChange]);
  // Leaving (another session opened, or this one deleted) takes its edits with it.
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);

  const router = useRouter();
  const [leavingTo, setLeavingTo] = useState<string | null>(null);
  useEffect(() => {
    if (changes === 0) return;
    const click = (e: MouseEvent) => {
      const href = (e.target as Element).closest?.("a[href]")?.getAttribute("href");
      if (!href || e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      e.stopPropagation();
      setLeavingTo(href);
    };
    const unload = (e: BeforeUnloadEvent) => e.preventDefault();
    document.addEventListener("click", click, true);
    window.addEventListener("beforeunload", unload);
    return () => {
      document.removeEventListener("click", click, true);
      window.removeEventListener("beforeunload", unload);
    };
  }, [changes]);

  function edit(id: string, patch: Partial<SetDraft>) {
    setDrafts((ds) => ds.map((d) => (d.id === id ? { ...d, ...patch } : d)));
    setSaveState("idle");
  }

  async function save() {
    setSaveState("saving");
    try {
      await onSave({ sets: applyDrafts(sets, drafts, removed), durationSeconds: Number(minutes.trim()) * 60 });
      setRemoved(new Set());
      setSaveState("saved");
    } catch (err) {
      setSaveState("idle");
      showError(err);
    }
  }

  function discard() {
    setDrafts(sets.map(toDraft));
    setRemoved(new Set());
    setMinutes(String(originalMinutes));
    setSaveState("idle");
    setConfirm(null);
  }

  async function confirmDelete() {
    setDeleting(true);
    try {
      await onDelete();
    } catch (err) {
      setDeleting(false);
      setConfirm(null);
      showError(err);
    }
  }

  // After a save the session prop carries the new sets; re-seed the drafts from it. Otherwise
  // (an exercise added) keep each set's draft and give the new sets their own.
  useEffect(() => {
    setDrafts((ds) => {
      const prev = new Map(ds.map((d) => [d.id, d]));
      return sets.map((s) => (saveState === "saved" ? toDraft(s) : prev.get(s.id) ?? toDraft(s)));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sets]);

  const visible = sets.filter((s) => !removed.has(s.id));
  const groups = groupSetsByOccurrence(visible);
  const status = statusOf(session);
  const date = sessionDate(session.date);
  const volume = visible.filter(isWorkingSet).reduce((n, s) => n + s.actualWeight * s.actualReps, 0);
  const busy = saveState === "saving" || deleting;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <p className="text-sm text-gray-400">{session.programName}</p>
          <h2 className="text-2xl font-bold">{variantLabel(session)} · Week {session.week}</h2>
          <div className="flex flex-wrap items-center gap-3 text-sm text-gray-400">
            <span>{date.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" })}</span>
            {!session.skipped && (
              <label className="flex items-center gap-1.5">
                Duration
                <input
                  value={minutes}
                  onChange={(e) => { setMinutes(e.target.value); setSaveState("idle"); }}
                  disabled={busy}
                  inputMode="numeric"
                  aria-invalid={!minutesValid}
                  className={`w-14 h-8 rounded-lg border bg-gray-800 px-2 text-right text-white tabular-nums outline-none focus:border-indigo-500 ${minutesValid ? "border-gray-700" : "border-red-500"}`}
                />
                min
              </label>
            )}
            {!minutesValid && <span className="text-red-400">Duration must be whole minutes</span>}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="h-9 flex items-center rounded-xl bg-gray-800 hover:bg-gray-700"><CopySessionButton session={session} /></div>
          {showSessionLink && <Link href={`/session/${session.id}`} className="h-9 px-3 flex items-center rounded-xl bg-gray-800 hover:bg-gray-700 text-sm font-semibold">Session page &amp; coach</Link>}
          <button type="button" disabled={busy} onClick={() => setConfirm({ kind: "delete" })} className="h-9 px-3 rounded-xl border border-red-900 text-red-400 hover:bg-red-950/50 text-sm font-semibold disabled:opacity-50">
            Delete session…
          </button>
        </div>
      </div>

      <div className="grid gap-3 grid-cols-[repeat(auto-fit,minmax(150px,1fr))]">
        {[
          ["Volume", volume > 0 ? `${fmt(volume)} lb` : "—"],
          ["Working sets", String(visible.filter(isLoggedWorkSet).length)],
          ["Duration", session.skipped ? "—" : formatDuration(session.durationSeconds)],
          ["Status", STATUS_LABEL[status]],
        ].map(([label, value]) => (
          <div key={label} className="bg-gray-900 border border-gray-800 rounded-xl px-4 py-3">
            <div className="text-xs font-semibold uppercase tracking-wider text-gray-400">{label}</div>
            <div className={`text-xl font-bold tabular-nums ${label === "Status" ? STATUS_STYLE[status] : ""}`}>{value}</div>
          </div>
        ))}
      </div>

      <div className="bg-gray-900 border border-gray-800 rounded-xl overflow-hidden">
        {groups.length === 0 ? (
          <p className="px-5 py-8 text-center text-gray-500">{session.skipped ? "Marked as skipped — no sets recorded." : "No sets recorded."}</p>
        ) : (
          <div className="@container relative overflow-x-auto">
            <table className="w-full text-sm tabular-nums @max-3xl:block">
              <thead className="@max-3xl:hidden">
                <tr className="text-xs text-gray-400 bg-gray-800/40 text-left whitespace-nowrap">
                  <th scope="col" className="px-4 py-2.5 font-semibold">Exercise</th>
                  <th scope="col" className="px-2 py-2.5 font-semibold text-right">Set</th>
                  <th scope="col" className="px-2 py-2.5 font-semibold text-right">Target</th>
                  <th scope="col" className="px-2 py-2.5 font-semibold text-right">Load</th>
                  <th scope="col" className="px-2 py-2.5 font-semibold text-right">Reps / time</th>
                  <th scope="col" className="px-2 py-2.5 font-semibold">Rating</th>
                  <th scope="col" className="px-2 py-2.5 font-semibold">Status</th>
                  <th scope="col" className="px-2 py-2.5 font-semibold">Note</th>
                  <th scope="col" className="px-4 py-2.5"><span className="sr-only">Remove</span></th>
                </tr>
              </thead>
              <tbody className="@max-3xl:block">
                {groups.flatMap((g) => g.sets.map((s, i) => {
                  const d = byId.get(s.id) ?? toDraft(s); // a just-added set gets its draft on the next effect
                  const error = draftError(d);
                  const changed = isDraftChanged(s, d);
                  const timed = s.isTimeBased === true;
                  const bands = s.equipmentType === "assisted_pullup";
                  const label = `${s.exerciseName} set ${s.setNumber}`;
                  const cell = "h-8 rounded-lg border bg-gray-800 px-2 outline-none focus:border-indigo-500 disabled:opacity-60";
                  return [
                    <tr key={s.id} className={`@3xl:whitespace-nowrap @max-3xl:grid @max-3xl:grid-cols-2 @max-3xl:py-2 border-t ${i === 0 ? "border-gray-800" : "border-gray-800/40"} ${changed ? "bg-amber-500/5" : "odd:bg-gray-500/10"} hover:bg-gray-500/20 transition-colors`}>
                      <td className={`px-4 py-1.5 @3xl:whitespace-normal @max-3xl:col-span-2 ${i === 0 ? "" : "@max-3xl:hidden"}`}>
                        {i === 0 && (
                          <Link href={`/exercise/${encodeURIComponent(g.exerciseName)}`} className="font-semibold text-indigo-400 hover:text-indigo-300">{g.name}</Link>
                        )}
                        {i === 0 && (
                          <button type="button" disabled={busy || changes > 0} aria-label={`Delete exercise ${g.name}`} title={changes > 0 ? "Save or discard your edits to delete an exercise" : undefined} onClick={() => setExerciseTarget(g)} className="block text-xs text-gray-500 hover:text-red-400 disabled:opacity-40">
                            Delete exercise…
                          </button>
                        )}
                      </td>
                      <td className="px-2 py-1.5 @max-3xl:px-4 @3xl:text-right text-gray-400">
                        <span aria-hidden="true" className="@3xl:hidden block text-xs text-gray-500">Set</span>
                        <span className="inline-flex items-center gap-1.5">
                          {changed && <span title="Edited, not saved" className="h-1.5 w-1.5 rounded-full bg-amber-400" />}
                          {s.setNumber}
                        </span>
                      </td>
                      <td className="px-2 py-1.5 @max-3xl:px-4 @3xl:text-right text-gray-400">
                        <span aria-hidden="true" className="@3xl:hidden block text-xs text-gray-500">Target</span>
                        {timed ? formatMeasure("time", s.targetReps) : `${bands ? formatMeasure("bands", s.targetWeight) : setLoadLabel({ ...s, actualWeight: s.targetWeight })} × ${s.targetReps}`}
                      </td>
                      <td className="px-2 py-1.5 @max-3xl:px-4 @3xl:text-right">
                        <span aria-hidden="true" className="@3xl:hidden block text-xs text-gray-500">Load</span>
                        {timed ? <span className="text-gray-500">—</span> : (
                          <span className="inline-flex items-center gap-1">
                            <input aria-label={`Weight, ${label}`} value={d.weight} disabled={busy} inputMode="decimal" placeholder={bands ? "0" : "BW"} onChange={(e) => edit(s.id, { weight: e.target.value })} className={`${cell} w-16 text-right font-semibold ${error?.startsWith("Weight") ? "border-red-500" : "border-gray-700"}`} />
                            <span className="text-xs text-gray-400 w-8 text-left">{bands ? "bands" : "lb"}</span>
                          </span>
                        )}
                      </td>
                      <td className="px-2 py-1.5 @max-3xl:px-4 @3xl:text-right">
                        <span aria-hidden="true" className="@3xl:hidden block text-xs text-gray-500">Reps / time</span>
                        <span className="inline-flex items-center gap-1">
                          <input aria-label={`${timed ? "Seconds" : "Reps"}, ${label}`} value={d.reps} disabled={busy} inputMode="numeric" onChange={(e) => edit(s.id, { reps: e.target.value })} className={`${cell} w-14 text-right ${error?.startsWith("Reps") ? "border-red-500" : "border-gray-700"}`} />
                          {timed && <span className="text-xs text-gray-400">s</span>}
                        </span>
                      </td>
                      <td className="px-2 py-1.5 @max-3xl:px-4">
                        <span aria-hidden="true" className="@3xl:hidden block text-xs text-gray-500">Rating</span>
                        <select aria-label={`Rating, ${label}`} value={d.rating} disabled={busy} onChange={(e) => edit(s.id, { rating: e.target.value as SetDraft["rating"] })} className={`${cell} border-gray-700`}>
                          <option value="">—</option><option value="easy">Easy</option><option value="normal">Normal</option><option value="hard">Hard</option>
                        </select>
                      </td>
                      <td className="px-2 py-1.5 @max-3xl:px-4">
                        <span aria-hidden="true" className="@3xl:hidden block text-xs text-gray-500">Status</span>
                        <select aria-label={`Status, ${label}`} value={d.status} disabled={busy} onChange={(e) => edit(s.id, { status: e.target.value as SetDraft["status"] })} className={`${cell} border-gray-700`}>
                          <option value="done">Done</option><option value="failed">Failed</option><option value="skipped">Skipped</option>
                        </select>
                      </td>
                      <td className="px-2 py-1.5 @max-3xl:px-4">
                        <span aria-hidden="true" className="@3xl:hidden block text-xs text-gray-500">Note</span>
                        <SetNoteButton label={label} note={d.notes} disabled={busy} onChange={(notes) => edit(s.id, { notes })} />
                      </td>
                      <td className="px-4 py-1.5 text-right">
                        <button type="button" disabled={busy} aria-label={`Remove ${label}`} onClick={() => setConfirm({ kind: "remove", set: s })} className="p-1.5 rounded-lg text-gray-500 hover:text-red-400 hover:bg-gray-800 disabled:opacity-40">
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                        </button>
                      </td>
                    </tr>,
                    error ? (
                      <tr key={`${s.id}-error`} className="@max-3xl:block"><td colSpan={9} className="@max-3xl:block px-4 pb-2 text-right text-xs text-red-400">{error}</td></tr>
                    ) : null,
                  ];
                }))}
              </tbody>
            </table>
          </div>
        )}
        {(changes > 0 || saveState !== "idle") && (
          <div role="status" className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-t border-gray-800 ${changes > 0 ? "bg-amber-500/10" : ""}`}>
            <span className={changes > 0 ? "text-amber-300 font-medium" : "text-green-400 font-medium"}>
              {changes > 0
                ? `${changes} unsaved change${changes === 1 ? "" : "s"}${errors > 0 ? ` · fix ${errors} invalid value${errors === 1 ? "" : "s"} to save` : ""}`
                : saveState === "saving" ? "Saving…" : "✓ Saved"}
            </span>
            {changes > 0 && (
              <div className="flex gap-2">
                <button type="button" disabled={busy} onClick={() => setConfirm({ kind: "discard" })} className="h-9 px-4 rounded-xl bg-gray-800 hover:bg-gray-700 text-sm font-semibold disabled:opacity-50">Discard…</button>
                <button type="button" disabled={busy || errors > 0} onClick={save} className="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-sm font-bold disabled:opacity-50 inline-flex items-center gap-2">
                  {saveState === "saving" && <span className="animate-spin rounded-full h-3.5 w-3.5 border-b-2 border-white" aria-hidden="true" />}
                  {saveState === "saving" ? "Saving…" : "Save changes"}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {!session.skipped && (
        <AddExerciseForm
          definitions={definitions}
          existingSets={sets}
          sessionDate={date}
          disabledReason={changes > 0 ? "Save or discard your edits to add an exercise" : busy ? "Saving…" : null}
          onAdd={onAddExercise}
        />
      )}

      {(session.progressionChanges ?? []).length > 0 && (
        <div className="bg-gray-900 border border-gray-800 rounded-xl">
          <div className="px-4 py-3 border-b border-gray-800">
            <h3 className="font-semibold">Weight changes from this session</h3>
            <p className="text-xs text-gray-500">Made when the session was logged. Editing sets here doesn&apos;t change them.</p>
          </div>
          <ul>
            {session.progressionChanges!.map((c) => {
              const def = definitions[c.definitionId];
              const unit = def?.equipmentType === "assisted_pullup" ? "bands" : "weight";
              return (
                <li key={c.definitionId} className="flex justify-between gap-3 px-4 py-2.5 border-t border-gray-800 first:border-t-0 text-sm">
                  <span className="font-semibold">{def?.name ?? `Unknown exercise (${c.definitionId})`}</span>
                  <span className="tabular-nums text-gray-300">
                    {fmt(c.before.currentWeight)} → {unit === "bands" ? formatMeasure("bands", c.after.currentWeight).replace("No assist", "0 bands") : `${fmt(c.after.currentWeight)} lb`}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {exerciseTarget && (
        <DeleteExerciseModal group={exerciseTarget} onDelete={onDeleteExercise} onDeleted={onExerciseDeleted} onClose={() => setExerciseTarget(null)} />
      )}
      {leavingTo && (
        <ConfirmDeleteModal title="Discard changes" message="This session has unsaved edits. Leave and lose them?" confirmLabel="Discard" cancelLabel="Keep editing" onCancel={() => setLeavingTo(null)} onConfirm={() => router.push(leavingTo)} />
      )}
      {confirm?.kind === "discard" && (
        <ConfirmDeleteModal title="Discard changes" message={`Throw away ${changes} unsaved change${changes === 1 ? "" : "s"} and put back the logged values?`} confirmLabel="Discard" cancelLabel="Keep editing" onCancel={() => setConfirm(null)} onConfirm={discard} />
      )}
      {confirm?.kind === "remove" && (
        <ConfirmDeleteModal
          title="Remove set"
          message={`Remove ${confirm.set.exerciseName} set ${confirm.set.setNumber}? It's taken out of the session when you save; Discard brings it back.`}
          confirmLabel="Remove"
          onCancel={() => setConfirm(null)}
          onConfirm={() => { setRemoved((r) => new Set(r).add(confirm.set.id)); setSaveState("idle"); setConfirm(null); }}
        />
      )}
      {confirm?.kind === "delete" && (
        <ConfirmDeleteModal
          title="Delete session"
          message={`Delete this ${session.dayOfWeek} Week ${session.week} session? Its sets are removed and any weight changes it made are undone. This cannot be undone.`}
          isConfirming={deleting}
          onCancel={() => setConfirm(null)}
          onConfirm={confirmDelete}
        />
      )}
    </div>
  );
}
