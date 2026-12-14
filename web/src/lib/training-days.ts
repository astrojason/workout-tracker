import type { WorkoutSessionDoc } from "./types";

// A small per-user summary of when each session happened and whether it was a workout or a
// deliberate skip, kept in users/{uid}/settings/trainingDays. The "don't miss twice" streak needs
// every training day back to the streak's start; this lets Home read one document instead of the
// whole session history. Entries are keyed by session id, so re-saving, editing or deleting a
// session replaces or removes exactly its own entry (applying a change twice is harmless).
//
// Kept in sync by every write that creates, re-saves, skips or deletes a session (lib/firestore.ts
// and lib/mcp/workout-store.ts) in the same atomic write. Those writes leave a missing or
// old-version document alone; Home then rebuilds it from the full history, and also rebuilds it
// if it disagrees with the recent sessions Home loads anyway (trainingDaysAgree).

export const TRAINING_DAYS_VERSION = 1;

export interface TrainingDayEntry {
  dateMs: number;
  kind: "completed" | "skipped";
}

export interface TrainingDaysDoc {
  version: number;
  entries: Record<string, TrainingDayEntry>; // keyed by session id
}

export function emptyTrainingDays(): TrainingDaysDoc {
  return { version: TRAINING_DAYS_VERSION, entries: {} };
}

export function isCurrentTrainingDays(value: unknown): value is TrainingDaysDoc {
  const doc = value as Partial<TrainingDaysDoc> | null | undefined;
  return !!doc && doc.version === TRAINING_DAYS_VERSION && typeof doc.entries === "object" && doc.entries !== null;
}

function dateMs(date: WorkoutSessionDoc["date"]): number {
  if (date instanceof Date) return date.getTime();
  if (typeof (date as { toMillis?: unknown }).toMillis === "function") return (date as { toMillis: () => number }).toMillis();
  return (date as { toDate: () => Date }).toDate().getTime();
}

// What a session contributes: a completed workout, a skip marker, or nothing (an unfinished one).
export function trainingDayEntry(session: Pick<WorkoutSessionDoc, "date" | "completed" | "skipped">): TrainingDayEntry | null {
  if (session.completed) return { dateMs: dateMs(session.date), kind: "completed" };
  if (session.skipped) return { dateMs: dateMs(session.date), kind: "skipped" };
  return null;
}

export function applySessionToTrainingDays(doc: TrainingDaysDoc, session: WorkoutSessionDoc): TrainingDaysDoc {
  const entries = { ...doc.entries };
  const entry = trainingDayEntry(session);
  if (entry) entries[session.id] = entry;
  else delete entries[session.id];
  return { version: TRAINING_DAYS_VERSION, entries };
}

export function removeSessionFromTrainingDays(doc: TrainingDaysDoc, sessionId: string): TrainingDaysDoc {
  const entries = { ...doc.entries };
  delete entries[sessionId];
  return { version: TRAINING_DAYS_VERSION, entries };
}

export function buildTrainingDays(sessions: WorkoutSessionDoc[]): TrainingDaysDoc {
  return sessions.reduce(applySessionToTrainingDays, emptyTrainingDays());
}

// Stand-in sessions, enough for the streak (calculateWorkoutConsistency reads date/completed/skipped).
export function trainingDaySessions(doc: TrainingDaysDoc): WorkoutSessionDoc[] {
  return Object.entries(doc.entries).map(([id, e]) => ({
    id, programId: "", programName: "", week: 0, dayOfWeek: "", date: new Date(e.dateMs),
    completed: e.kind === "completed", ...(e.kind === "skipped" ? { skipped: true } : {}),
    durationSeconds: 0, sets: [],
  }));
}

// Does the summary match the sessions loaded from `since` on? (Home already loads the last week;
// comparing costs no extra reads.) Any difference means a write missed it: rebuild.
export function trainingDaysAgree(doc: TrainingDaysDoc, recent: WorkoutSessionDoc[], since: Date): boolean {
  const sinceMs = since.getTime();
  const expected = new Map<string, TrainingDayEntry>();
  for (const s of recent) {
    const e = trainingDayEntry(s);
    if (e && e.dateMs >= sinceMs) expected.set(s.id, e);
  }
  for (const [id, e] of Object.entries(doc.entries)) {
    if (e.dateMs < sinceMs) continue;
    const want = expected.get(id);
    // No match: the session no longer exists, is now neither done nor skipped, or has changed.
    if (!want || want.dateMs !== e.dateMs || want.kind !== e.kind) return false;
    expected.delete(id);
  }
  return expected.size === 0;
}

// What Home should do with the summary it loaded: undefined = still loading, null = missing or
// an old version. Recent sessions are only compared once they have loaded too.
export function trainingDaysCheck(
  doc: TrainingDaysDoc | null | undefined,
  recent: WorkoutSessionDoc[],
  recentLoading: boolean,
  since: Date,
): "wait" | "rebuild" | "ok" {
  if (doc === undefined) return "wait";
  if (doc === null) return "rebuild";
  if (recentLoading) return "wait";
  return trainingDaysAgree(doc, recent, since) ? "ok" : "rebuild";
}
