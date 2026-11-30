import { describe, it, expect, vi, beforeEach } from "vitest";

// A tiny in-memory Firestore: documents by path, plus a configurable list of sessions for queries.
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
      });
      for (const [path, data] of writes) store.set(path, data);
    },
    writeBatch: vi.fn(), onSnapshot: vi.fn(),
    Timestamp: { now: () => ({ toDate: () => new Date(2026, 10, 22, 9), seconds: 0, nanoseconds: 0 }), fromDate: (d: Date) => d },
  };
});

import { deleteSession, rebuildActivity, rebuildLastPerformance, saveSession } from "../firestore";

const ACTIVITY = "users/u1/settings/activity";
const day = (n: number) => new Date(2026, 10, n, 12);
const sessionData = (date: Date, completed = true) =>
  ({ programId: "p", programName: "P", week: 1, dayOfWeek: "Monday", date, completed, durationSeconds: 1, sets: [] });
const dates = () => (store.get(ACTIVITY) as { completedDates: string[] }).completedDates;

beforeEach(() => {
  store.clear();
  calls.sessionQueries = 0;
  calls.nextId = 0;
  sessionDocs.current = [
    { id: "s3", data: sessionData(day(20)) },
    { id: "s2", data: sessionData(day(18), false) },
    { id: "s1", data: { ...sessionData(day(2)), date: { toDate: () => day(2) } } },
  ];
});

describe("rebuildActivity", () => {
  it("stores the local dates of every completed session, all time", async () => {
    await rebuildActivity("u1");
    expect([...dates()].sort()).toEqual(["2026-11-02", "2026-11-20"]);
  });
});

describe("saveSession", () => {
  beforeEach(() => rebuildLastPerformance("u1").then(() => undefined));

  it("adds a completed session's date to the stored activity", async () => {
    await rebuildActivity("u1");
    await saveSession("u1", sessionData(day(22)));
    expect(dates()).toContain("2026-11-22");
  });

  it("doesn't create a partial activity record before it has been built from history", async () => {
    await saveSession("u1", sessionData(day(22)));
    expect(store.has(ACTIVITY)).toBe(false);
  });
});

describe("deleteSession", () => {
  it("removes the day when its only completed session is deleted", async () => {
    await rebuildActivity("u1");
    store.set("users/u1/sessions/s3", sessionDocs.current[0].data);
    sessionDocs.current = sessionDocs.current.slice(1);
    await deleteSession("u1", "s3");
    expect(dates()).toEqual(["2026-11-02"]);
  });
});
