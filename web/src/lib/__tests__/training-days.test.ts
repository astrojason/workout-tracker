import { describe, expect, it } from "vitest";
import type { WorkoutSessionDoc } from "../types";
import {
  applySessionToTrainingDays, buildTrainingDays, emptyTrainingDays, isCurrentTrainingDays,
  removeSessionFromTrainingDays, trainingDaySessions, trainingDaysAgree, trainingDaysCheck,
} from "../training-days";

function session(id: string, date: string, overrides: Partial<WorkoutSessionDoc> = {}): WorkoutSessionDoc {
  return {
    id, programId: "p", programName: "P", week: 1, dayOfWeek: "Monday", date: new Date(`${date}T12:00:00`),
    completed: true, durationSeconds: 60, sets: [], ...overrides,
  };
}
const ms = (d: string) => new Date(`${d}T12:00:00`).getTime();

describe("training days summary", () => {
  it("records completed workouts and skips, and ignores unfinished sessions", () => {
    const doc = buildTrainingDays([
      session("a", "2026-09-01"),
      session("b", "2026-09-02", { completed: false, skipped: true }),
      session("c", "2026-09-03", { completed: false }),
    ]);
    expect(doc.entries).toEqual({
      a: { dateMs: ms("2026-09-01"), kind: "completed" },
      b: { dateMs: ms("2026-09-02"), kind: "skipped" },
    });
  });

  it("re-saving a session replaces its entry, and is harmless to repeat", () => {
    let doc = applySessionToTrainingDays(emptyTrainingDays(), session("a", "2026-09-01", { completed: false }));
    expect(doc.entries).toEqual({});
    doc = applySessionToTrainingDays(doc, session("a", "2026-09-01"));
    doc = applySessionToTrainingDays(doc, session("a", "2026-09-01"));
    expect(Object.keys(doc.entries)).toEqual(["a"]);
  });

  it("removes a deleted session", () => {
    const doc = removeSessionFromTrainingDays(buildTrainingDays([session("a", "2026-09-01"), session("b", "2026-09-02")]), "a");
    expect(Object.keys(doc.entries)).toEqual(["b"]);
  });

  it("reads Firestore Timestamps", () => {
    const ts = { toMillis: () => 123, toDate: () => new Date(123) };
    const doc = applySessionToTrainingDays(emptyTrainingDays(), session("a", "2026-09-01", { date: ts as never }));
    expect(doc.entries.a.dateMs).toBe(123);
  });

  it("turns entries back into sessions the streak can read", () => {
    const [done, skipped] = trainingDaySessions(buildTrainingDays([session("a", "2026-09-01"), session("b", "2026-09-02", { completed: false, skipped: true })]));
    expect(done).toMatchObject({ id: "a", completed: true });
    expect(skipped).toMatchObject({ id: "b", completed: false, skipped: true });
  });

  it("only accepts the current version", () => {
    expect(isCurrentTrainingDays(emptyTrainingDays())).toBe(true);
    expect(isCurrentTrainingDays({ version: 0, entries: {} })).toBe(false);
    expect(isCurrentTrainingDays(undefined)).toBe(false);
  });
});

describe("trainingDaysAgree", () => {
  const since = new Date("2026-09-01T00:00:00");
  const recent = [session("a", "2026-09-01"), session("b", "2026-09-03", { completed: false, skipped: true })];
  const old = session("old", "2026-08-01");

  it("agrees when the summary matches the recent sessions (older entries don't matter)", () => {
    expect(trainingDaysAgree(buildTrainingDays([old, ...recent]), recent, since)).toBe(true);
  });

  it("notices a recent workout the summary is missing", () => {
    expect(trainingDaysAgree(buildTrainingDays([old, recent[0]]), recent, since)).toBe(false);
  });

  it("notices an entry for a session that was deleted", () => {
    expect(trainingDaysAgree(buildTrainingDays([...recent, session("gone", "2026-09-02")]), recent, since)).toBe(false);
  });

  it("notices a changed kind or date", () => {
    const stale = buildTrainingDays([session("a", "2026-09-01"), session("b", "2026-09-03")]);
    expect(trainingDaysAgree(stale, recent, since)).toBe(false);
  });
});

describe("trainingDaysCheck (what Home does with the summary it loaded)", () => {
  const since = new Date("2026-09-01T00:00:00");
  const recent = [session("a", "2026-09-01")];

  it("waits until both the summary and the recent sessions have loaded", () => {
    expect(trainingDaysCheck(undefined, recent, false, since)).toBe("wait");
    expect(trainingDaysCheck(buildTrainingDays(recent), recent, true, since)).toBe("wait");
  });

  it("rebuilds a missing or outdated summary (it arrives as null)", () => {
    expect(trainingDaysCheck(null, recent, true, since)).toBe("rebuild");
  });

  it("rebuilds when the summary disagrees with the recent sessions", () => {
    expect(trainingDaysCheck(emptyTrainingDays(), recent, false, since)).toBe("rebuild");
  });

  it("uses a summary that agrees", () => {
    expect(trainingDaysCheck(buildTrainingDays(recent), recent, false, since)).toBe("ok");
  });
});
