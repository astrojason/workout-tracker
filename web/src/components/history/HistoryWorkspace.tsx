"use client";

import { variantLabel } from "@/lib/workout-variants";
import { useEffect, useMemo, useRef, useState } from "react";
import type { CompletedSet, ExerciseDefinition, PRResult, WorkoutSessionDoc } from "@/lib/types";
import { ConfirmDeleteModal } from "@/components/ui/ConfirmDeleteModal";
import { useToast } from "@/components/ui/Toast";
import { sessionDate, sessionVolume } from "@/lib/overview-stats";
import { SessionEditor, fmt, statusOf, STATUS_LABEL, STATUS_STYLE, type SessionUpdate } from "@/components/history/SessionEditor";

type StatusFilter = "all" | "completed" | "partial" | "skipped";

export interface HistoryWorkspaceProps {
  sessions: WorkoutSessionDoc[]; // newest first
  definitions: Record<string, ExerciseDefinition>;
  onSave: (sessionId: string, update: SessionUpdate) => Promise<void>;
  onDelete: (sessionId: string) => Promise<void>;
  onAddExercise: (sessionId: string, sets: CompletedSet[]) => Promise<PRResult[]>; // a forgotten exercise, after the fact
  onDeleteExercise: (sessionId: string, setIds: string[]) => Promise<void>;
}

// History at every width: the session list (search + status filter) and the selected session with
// its logged sets editable in place. Side by side when there's room, stacked when there isn't.
export function HistoryWorkspace({ sessions, definitions, onSave, onDelete, onAddExercise, onDeleteExercise }: HistoryWorkspaceProps) {
  const { toast, toaster } = useToast();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [selectedId, setSelectedId] = useState<string | null>(sessions[0]?.id ?? null);
  const [dirty, setDirty] = useState(false);
  const [pending, setPending] = useState<string | null>(null); // a session to switch to once edits are discarded

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sessions.filter((s) => (filter === "all" || statusOf(s) === filter) && (!q
      || `${s.programName} ${s.dayOfWeek} week ${s.week}`.toLowerCase().includes(q)
      || (s.sets ?? []).some((set) => set.exerciseName.toLowerCase().includes(q))));
  }, [sessions, query, filter]);

  // The selected session can disappear (deleted, or filtered out); fall back to the first shown.
  const selected = sessions.find((s) => s.id === selectedId) ?? null;
  useEffect(() => {
    if (!selected && shown.length > 0) setSelectedId(shown[0].id);
  }, [selected, shown]);

  const detailRef = useRef<HTMLElement>(null);
  const scrollToDetail = useRef(false);
  // Stacked, the opened session sits below the list, so bring it into view.
  useEffect(() => {
    if (!scrollToDetail.current) return;
    scrollToDetail.current = false;
    detailRef.current?.scrollIntoView({ block: "nearest" });
  }, [selectedId]);

  function open(id: string) {
    scrollToDetail.current = true;
    setSelectedId(id);
  }

  function select(id: string) {
    if (id === selectedId) return;
    if (dirty) setPending(id);
    else open(id);
  }

  return (
    <div className="flex flex-wrap gap-5 items-start">
      <aside aria-labelledby="history-sessions-heading" className="flex-[1_1_300px] lg:max-w-[360px] bg-gray-900 border border-gray-800 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-gray-800 flex flex-col gap-3">
          <div className="flex items-baseline justify-between">
            <h2 id="history-sessions-heading" className="font-semibold">Sessions</h2>
            <span className="text-sm text-gray-400">{shown.length === sessions.length ? sessions.length : `${shown.length} of ${sessions.length}`}</span>
          </div>
          <label className="flex items-center gap-2 rounded-xl border border-gray-700 bg-gray-800 px-3 h-9 focus-within:border-indigo-500">
            <svg className="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" strokeWidth={2} /><path strokeWidth={2} strokeLinecap="round" d="M20 20l-3.5-3.5" /></svg>
            <span className="sr-only">Filter sessions</span>
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Exercise, day or program" className="flex-1 bg-transparent text-sm outline-none" />
          </label>
          <div className="flex flex-wrap gap-1.5">
            {(["all", "completed", "partial", "skipped"] as StatusFilter[]).map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={filter === f}
                onClick={() => setFilter(f)}
                className={`h-7 px-3 rounded-full text-xs font-semibold transition ${filter === f ? "bg-indigo-600 text-white" : "bg-gray-800 text-gray-300 hover:bg-gray-700"}`}
              >
                {f === "all" ? "All" : STATUS_LABEL[f]}
              </button>
            ))}
          </div>
        </div>
        {shown.length === 0 ? (
          <p className="p-4 text-sm text-gray-500">No sessions match.</p>
        ) : (
          <nav aria-label="Sessions" className="max-h-72 lg:max-h-[calc(100vh-280px)] overflow-y-auto">
            <ul>
              {shown.map((s) => {
                const status = statusOf(s);
                const vol = sessionVolume(s);
                const current = s.id === selected?.id;
                return (
                  <li key={s.id} className="border-t border-gray-800 first:border-t-0">
                    <button
                      type="button"
                      aria-current={current || undefined}
                      onClick={() => select(s.id)}
                      className={`w-full text-left grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5 px-4 py-2.5 transition ${current ? "bg-indigo-950/70" : "hover:bg-gray-800/60"}`}
                    >
                      <span className="font-semibold truncate">{s.programName} · {variantLabel(s)}</span>
                      <span className="text-sm text-right tabular-nums">{vol > 0 ? `${fmt(vol)} lb` : "—"}</span>
                      <span className="text-xs text-gray-400">
                        {sessionDate(s.date).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })} · W{s.week}
                      </span>
                      <span className={`text-xs text-right ${STATUS_STYLE[status]}`}>{STATUS_LABEL[status]}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>
        )}
      </aside>

      <section ref={detailRef} aria-label="Selected session" className="flex-[999_1_640px] min-w-0 scroll-mt-4">
        {selected ? (
          <SessionEditor
            key={selected.id}
            session={selected}
            definitions={definitions}
            onDirtyChange={setDirty}
            onSave={(update) => onSave(selected.id, update)}
            onDelete={() => onDelete(selected.id)}
            onAddExercise={(sets) => onAddExercise(selected.id, sets)}
            onDeleteExercise={(setIds) => onDeleteExercise(selected.id, setIds)}
            onExerciseDeleted={toast}
          />
        ) : (
          <p className="rounded-xl border border-gray-800 bg-gray-900 px-5 py-10 text-center text-gray-400">No workouts yet. Complete a workout to see it here.</p>
        )}
      </section>

      {toaster}

      {pending && (
        <ConfirmDeleteModal
          title="Discard changes"
          message="This session has unsaved edits. Open the other session and lose them?"
          confirmLabel="Discard"
          cancelLabel="Keep editing"
          onCancel={() => setPending(null)}
          onConfirm={() => { setDirty(false); open(pending); setPending(null); }}
        />
      )}
    </div>
  );
}
