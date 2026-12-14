import { describe, it, expect, vi, beforeEach } from "vitest";

// A tiny in-memory Firestore (as in last-performance-firestore.test.ts), with transactions.
const { store, sessionDocs, calls } = vi.hoisted(() => ({
  store: new Map<string, unknown>(),
  sessionDocs: { current: [] as Array<{ id: string; data: unknown }> },
  calls: { sessionQueries: 0, nextId: 0 },
}));

vi.mock("@/lib/firebase", () => ({ db: {} }));
vi.mock("firebase/firestore", () => {
  const ref = (path: string) => ({ __path: path, id: path.split("/").pop() });
  const snap = (path: string) => ({ exists: () => store.has(path), data: () => store.get(path) });
  return {
    collection: (_db: unknown, ...segs: string[]) => ({ __col: segs.join("/") }),
    doc: (a: { __col?: string }, ...rest: string[]) =>
      a.__col ? ref(`${a.__col}/${rest[0] ?? `auto${calls.nextId++}`}`) : ref(rest.join("/")),
    query: (col: unknown) => col,
    where: vi.fn(), orderBy: vi.fn(), limit: vi.fn(),
    getDoc: async (r: { __path: string }) => snap(r.__path),
    setDoc: async (r: { __path: string }, data: unknown) => { store.set(r.__path, data); },
    deleteDoc: async (r: { __path: string }) => { store.delete(r.__path); },
    updateDoc: vi.fn(),
    addDoc: vi.fn(),
    getDocs: async () => {
      const docs = sessionDocs.current;
      calls.sessionQueries++;
      return { empty: docs.length === 0, docs: docs.map((d) => ({ id: d.id, data: () => d.data })) };
    },
    runTransaction: async (_db: unknown, fn: (tx: unknown) => Promise<void>) => {
      const writes: Array<[string, unknown]> = [];
      await fn({
        get: async (r: { __path: string }) => snap(r.__path),
        set: (r: { __path: string }, data: unknown) => { writes.push([r.__path, data]); },
        delete: (r: { __path: string }) => { writes.push([r.__path, undefined]); },
      });
      for (const [path, data] of writes) {
        if (data === undefined) store.delete(path);
        else store.set(path, data);
      }
    },
    writeBatch: vi.fn(), onSnapshot: vi.fn(),
    Timestamp: { now: () => ({ toDate: () => new Date(2026, 10, 22), seconds: 0, nanoseconds: 0 }), fromDate: (d: Date) => d },
  };
});

import {
  deleteSession, rebuildTrainingDays, saveSession, saveSkippedSession, upsertChecklistSession,
} from "../firestore";
import { buildTrainingDays, emptyTrainingDays, type TrainingDaysDoc } from "../training-days";

const DAYS = "users/u1/settings/trainingDays";
const SUMMARY = "users/u1/settings/lastPerformance";
const day = (n: number) => new Date(2026, 10, n);
const sessionData = (date: Date, extra: object = {}) =>
  ({ programId: "p", programName: "P", week: 1, dayOfWeek: "Monday", date, completed: true, durationSeconds: 1, sets: [], ...extra });
const entries = () => (store.get(DAYS) as TrainingDaysDoc).entries;

beforeEach(() => {
  store.clear();
  calls.sessionQueries = 0;
  calls.nextId = 0;
  sessionDocs.current = [];
  store.set(SUMMARY, { version: 1, entries: {} });
});

describe("training days stay in sync with session writes", () => {
  beforeEach(() => store.set(DAYS, emptyTrainingDays()));

  it("saving a workout adds its day in the same transaction", async () => {
    const id = await saveSession("u1", sessionData(day(20)));
    expect(entries()[id]).toMatchObject({ kind: "completed" });
  });

  it("a checklist saved incomplete adds nothing; completing it later adds it", async () => {
    const id = await upsertChecklistSession("u1", null, sessionData(day(20), { completed: false }));
    expect(entries()[id]).toBeUndefined();
    await upsertChecklistSession("u1", id, sessionData(day(20)));
    expect(entries()[id]).toMatchObject({ kind: "completed" });
  });

  it("marking a day skipped adds it as a skip", async () => {
    const id = await saveSkippedSession("u1", { programId: "p", programName: "P", week: 1, dayOfWeek: "Monday", date: day(19) });
    expect(entries()[id]).toEqual({ dateMs: day(19).getTime(), kind: "skipped" });
  });

  it("deleting a session removes its day along with it", async () => {
    store.set("users/u1/sessions/s1", sessionData(day(18)));
    store.set(DAYS, buildTrainingDays([{ id: "s1", ...sessionData(day(18)) }]));
    await deleteSession("u1", "s1");
    expect(store.has("users/u1/sessions/s1")).toBe(false);
    expect(entries()).toEqual({});
  });
});

describe("a missing or outdated summary", () => {
  it("is left alone by writes, rather than started from partial data", async () => {
    await saveSession("u1", sessionData(day(20)));
    expect(store.has(DAYS)).toBe(false);
  });

  it("is not overwritten when it is an old version", async () => {
    store.set(DAYS, { version: 0, entries: {} });
    await saveSession("u1", sessionData(day(20)));
    expect(store.get(DAYS)).toEqual({ version: 0, entries: {} });
  });

  it("is rebuilt from the whole history", async () => {
    sessionDocs.current = [
      { id: "s2", data: sessionData(day(20)) },
      { id: "s1", data: sessionData(day(13), { completed: false, skipped: true }) },
    ];
    await rebuildTrainingDays("u1");
    expect(entries()).toEqual({
      s2: { dateMs: day(20).getTime(), kind: "completed" },
      s1: { dateMs: day(13).getTime(), kind: "skipped" },
    });
  });
});
