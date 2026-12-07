import { describe, it, expect, vi, beforeEach } from "vitest";

const { deleteDocMock, getDocMock, updateDocMock } = vi.hoisted(() => ({
  deleteDocMock: vi.fn().mockResolvedValue(undefined),
  getDocMock: vi.fn(),
  updateDocMock: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/firebase", () => ({ db: {} }));

vi.mock("firebase/firestore", () => ({
  collection: vi.fn((_db, ...segments: string[]) => ({ __col: segments.join("/") })),
  doc: vi.fn((col: { __col: string }, id: string) => ({ __doc: `${col.__col}/${id}` })),
  query: vi.fn(),
  where: vi.fn(),
  getDoc: getDocMock,
  getDocs: vi.fn(async () => ({ docs: [] })),
  updateDoc: updateDocMock,
  writeBatch: vi.fn(),
  setDoc: vi.fn(),
  addDoc: vi.fn(),
  deleteDoc: deleteDocMock,
  onSnapshot: vi.fn(),
  orderBy: vi.fn(),
  limit: vi.fn(),
  runTransaction: vi.fn(),
  arrayUnion: vi.fn(),
  Timestamp: { now: () => ({ seconds: 0, nanoseconds: 0 }) },
}));

import { deleteSessionExercise } from "../firestore";

beforeEach(() => {
  vi.clearAllMocks();
});

const snap = (data: unknown) => ({ exists: () => data !== undefined, data: () => data });

// The session doc and the program doc, as getDoc sees them.
function mockDocs(session: unknown, program: unknown) {
  getDocMock.mockImplementation(async (ref: { __doc: string }) =>
    ref.__doc.includes("/sessions/") ? snap(session) : snap(program));
}

const change = {
  definitionId: "squat",
  before: { currentWeight: 65, hardStreak: 0 },
  after: { currentWeight: 75, hardStreak: 0 },
};

const s = (id: string, definitionId: string, phase = "main") => ({ id, definitionId, phase });
const sets = [s("w1", "squat", "warmup"), s("m1", "squat"), s("b1", "bench")];
const write = () => updateDocMock.mock.calls.find(([ref]) => ref.__doc.includes("/sessions/"));

describe("deleteSessionExercise", () => {
  it("keeps the session and its other sets, and undoes that exercise's weight change", async () => {
    mockDocs({ programId: "prog-1", sets, progressionChanges: [change] }, { weights: { squat: change.after } });
    await deleteSessionExercise("user-1", "session-42", ["m1"]);
    expect(updateDocMock).toHaveBeenCalledWith(
      expect.objectContaining({ __doc: "users/user-1/programs/prog-1" }),
      { "weights.squat": change.before },
    );
    expect(write()![1]).toEqual({ sets: [sets[0], sets[2]], progressionChanges: [] });
    expect(deleteDocMock).not.toHaveBeenCalled();
  });

  it("leaves the weight change alone when only the warm-up is removed", async () => {
    mockDocs({ programId: "prog-1", sets, progressionChanges: [change] }, { weights: { squat: change.after } });
    await deleteSessionExercise("user-1", "session-42", ["w1"]);
    expect(updateDocMock).toHaveBeenCalledTimes(1);
    expect(write()![1]).toEqual({ sets: [sets[1], sets[2]], progressionChanges: [change] });
  });

  it("fails if the session no longer exists", async () => {
    mockDocs(undefined, undefined);
    await expect(deleteSessionExercise("user-1", "gone", ["m1"])).rejects.toThrow("not found");
    expect(updateDocMock).not.toHaveBeenCalled();
  });
});
