import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useWorkout } from "../useWorkout";
import type { Workout, Exercise, ExerciseDefinition, EquipmentType, ProgressionRule, WorkoutSessionDoc } from "@/lib/types";

const { updateProgramExerciseWeightMock } = vi.hoisted(() => ({
  updateProgramExerciseWeightMock: vi.fn().mockResolvedValue(undefined),
}));

// Mock all external dependencies. progression-service itself is NOT mocked —
// it's pure and cheap, so these tests exercise the real computeNextWeight/
// liveEasyBump logic (already unit-tested in progression-service.test.ts).
vi.mock("@/lib/firestore", () => ({
  saveSession: vi.fn().mockResolvedValue("session-id"),
  updateProgramExerciseWeight: updateProgramExerciseWeightMock,
}));

vi.mock("@/lib/pr-detector", () => ({
  checkForPRs: vi.fn().mockResolvedValue([]),
}));

const notifyRestCompleteMock = vi.fn().mockResolvedValue(undefined);
const restNotificationsEnabledMock = vi.fn(() => false);
vi.mock("@/lib/rest-notifications", () => ({
  notifyRestComplete: (...args: unknown[]) => notifyRestCompleteMock(...args),
  restNotificationsEnabled: () => restNotificationsEnabledMock(),
}));

const playTimerCompleteMock = vi.fn();
const playSetCompleteMock = vi.fn();
const initAudioMock = vi.fn();

vi.mock("../useSound", () => ({
  useSound: () => ({
    playTimerComplete: playTimerCompleteMock,
    playSetComplete: playSetCompleteMock,
    initAudio: initAudioMock,
  }),
}));

const showErrorMock = vi.fn();

vi.mock("@/components/providers/ErrorProvider", () => ({
  useError: () => ({ showError: showErrorMock }),
}));

// Mock crypto.randomUUID
let uuidCounter = 0;
vi.spyOn(crypto, "randomUUID").mockImplementation(() => `uuid-${++uuidCounter}` as `${string}-${string}-${string}-${string}-${string}`);

// Mock Timestamp
vi.mock("firebase/firestore", () => ({
  Timestamp: {
    now: () => ({ seconds: 1000, nanoseconds: 0 }),
    fromDate: (d: Date) => ({ seconds: Math.floor(d.getTime() / 1000), nanoseconds: 0 }),
  },
  getFirestore: vi.fn(),
  initializeApp: vi.fn(),
  getApps: vi.fn(() => []),
  doc: vi.fn(),
  getDoc: vi.fn(),
  setDoc: vi.fn(),
  collection: vi.fn(),
  getDocs: vi.fn(),
  query: vi.fn(),
  where: vi.fn(),
  orderBy: vi.fn(),
  limit: vi.fn(),
  serverTimestamp: vi.fn(),
}));

// Metadata now lives on ExerciseDefinition, not the occurrence. makeExercise still
// accepts the old flat shape (name, equipmentType, etc.) for minimal test churn —
// it splits overrides into an occurrence + a definition, auto-registering the
// definition into a per-test registry that getDefinitions() hands to startWorkout.
let defCounter = 0;
let definitionsRegistry: Record<string, ExerciseDefinition> = {};

interface ExerciseTestOverrides extends Partial<Exercise> {
  name?: string;
  equipmentType?: EquipmentType;
  progressionRule?: ProgressionRule;
  isTimeBased?: boolean;
  isUnilateral?: boolean;
  currentWeight?: number;
  hardStreak?: number;
  muscleGroups?: string[];
}

function makeExercise(overrides: ExerciseTestOverrides = {}): Exercise {
  const {
    name = "Bench Press",
    equipmentType = "barbell_45",
    progressionRule = "add_5lb",
    isTimeBased = false,
    isUnilateral = false,
    currentWeight = 135,
    hardStreak = 0,
    muscleGroups = [],
    ...occurrenceOverrides
  } = overrides;

  const definitionId = occurrenceOverrides.definitionId ?? `def-${++defCounter}`;
  definitionsRegistry[definitionId] = {
    id: definitionId,
    name,
    muscleGroups,
    equipmentType,
    equipmentDetail: null,
    progressionRule,
    isUnilateral,
    isTimeBased,
    currentWeight,
    hardStreak,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  return {
    id: `ex-${++uuidCounter}`,
    definitionId,
    order: 1,
    phase: "main",
    sets: 3,
    repMin: 8,
    repMax: { type: "count", value: 12 },
    restSeconds: 120,
    notes: null,
    // Most tests here are about set/rest flow; auto warm-ups would shift every index. Tests
    // about warm-ups opt back in with skipWarmup: false.
    skipWarmup: true,
    ...occurrenceOverrides,
  };
}

function getDefinitions(): Record<string, ExerciseDefinition> {
  return definitionsRegistry;
}

function makeWorkout(overrides: Partial<Workout> = {}): Workout {
  return {
    id: "workout-1",
    programId: "test-program",
    programName: "Test Program",
    week: 1,
    dayOfWeek: "Monday",
    exercises: [makeExercise()],
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  uuidCounter = 0;
  defCounter = 0;
  definitionsRegistry = {};
  vi.useFakeTimers();
});

describe("useWorkout", () => {
  it("notifies exactly once when a rest timer expires", async () => {
    const exercise = makeExercise({ sets: 3, restSeconds: 5 });
    const workout = makeWorkout({ exercises: [exercise] });
    const { result } = renderHook(() => useWorkout("user-1"));
    act(() => { result.current.startWorkout(workout, getDefinitions()); });
    act(() => { result.current.completeSet(10, 135, false, "normal"); });
    await act(async () => { vi.advanceTimersByTime(10000); });
    expect(notifyRestCompleteMock).toHaveBeenCalledTimes(1);
    expect(result.current.session!.isResting).toBe(false);
  });

  it.each(["skipRest", "pauseWorkout", "endWorkout", "dismissWorkout"] as const)(
    "%s cancels rest notifications",
    async (action) => {
      const exercise = makeExercise({ sets: 3, restSeconds: 5 });
      const workout = makeWorkout({ exercises: [exercise] });
      const { result } = renderHook(() => useWorkout("user-1"));
      act(() => { result.current.startWorkout(workout, getDefinitions()); });
      act(() => { result.current.completeSet(10, 135, false, "normal"); });
      await act(async () => { await result.current[action](); });
      await act(async () => { vi.advanceTimersByTime(10000); });
      expect(notifyRestCompleteMock).not.toHaveBeenCalled();
    },
  );

  it("initializes with null session", () => {
    const { result } = renderHook(() => useWorkout("user-1"));
    expect(result.current.session).toBeNull();
    expect(result.current.currentExercise).toBeNull();
    expect(result.current.currentWeight).toBe(0);
  });

  it("does nothing when startWorkout called without userId", async () => {
    const { result } = renderHook(() => useWorkout(null));
    await act(async () => {
      await result.current.startWorkout(makeWorkout(), getDefinitions());
    });
    expect(result.current.session).toBeNull();
  });

  // Regression: usePrograms() and useExerciseDefinitions() fetch in parallel
  // (see page.tsx), so definitions can still be stale/incomplete — missing an
  // id resolveExercise() needs — when the user clicks Start. That throw used
  // to propagate straight out of the onClick handler with no try/catch
  // anywhere in the chain: the button click would silently do nothing instead
  // of starting the workout or telling the user why.
  it("surfaces a startWorkout failure via showError instead of failing silently", () => {
    const workout = makeWorkout();
    const { result } = renderHook(() => useWorkout("user-1"));

    let returned: boolean | undefined;
    act(() => {
      // Empty definitions map: the workout's exercise references a
      // definitionId resolveExercise() won't find.
      returned = result.current.startWorkout(workout, {});
    });

    expect(result.current.session).toBeNull();
    expect(showErrorMock).toHaveBeenCalledTimes(1);
    expect(showErrorMock.mock.calls[0][0]).toBeInstanceOf(Error);
    expect(returned).toBe(false);
  });

  it("creates session with correct initial state on startWorkout", async () => {
    const workout = makeWorkout();
    const { result } = renderHook(() => useWorkout("user-1"));

    await act(async () => {
      await result.current.startWorkout(workout, getDefinitions());
    });

    expect(result.current.session).not.toBeNull();
    expect(result.current.session!.currentExerciseIndex).toBe(0);
    expect(result.current.session!.currentSetNumber).toBe(1);
    expect(result.current.session!.completedSets).toEqual([]);
    expect(result.current.session!.isResting).toBe(false);
    expect(result.current.session!.prsAchieved).toEqual([]);
  });

  it("captures the latest performance when starting a workout", () => {
    const exercise = makeExercise({ name: "Squat" });
    const workout = makeWorkout({ exercises: [exercise] });
    const previousSession = {
      id: "previous-session",
      programId: "test-program",
      programName: "Test Program",
      week: 1,
      dayOfWeek: "Monday",
      date: new Date("2026-08-01"),
      completed: true,
      durationSeconds: 600,
      sets: [{
        id: "previous-set",
        exerciseName: "Squat",
        definitionId: exercise.definitionId,
        exerciseOrder: 1,
        setNumber: 1,
        targetWeight: 135,
        actualWeight: 135,
        targetReps: 8,
        actualReps: 10,
        completed: true,
        timestamp: new Date("2026-08-01"),
        notes: null,
      }],
    } satisfies WorkoutSessionDoc;
    const { result } = renderHook(() => useWorkout("user-1"));

    act(() => {
      result.current.startWorkout(workout, getDefinitions(), undefined, [previousSession]);
    });

    expect(result.current.session?.previousPerformances?.[exercise.id]).toMatchObject({
      weight: 135,
      reps: 10,
    });
  });

  it("sets currentExercise after startWorkout", async () => {
    const exercise = makeExercise({ name: "Squat" });
    const workout = makeWorkout({ exercises: [exercise] });
    const { result } = renderHook(() => useWorkout("user-1"));

    await act(async () => {
      await result.current.startWorkout(workout, getDefinitions());
    });

    expect(result.current.currentExercise).not.toBeNull();
    expect(result.current.currentExercise!.name).toBe("Squat");
  });

  it("adds completed set and starts rest timer on completeSet", async () => {
    const exercise = makeExercise({ sets: 3, restSeconds: 60 });
    const workout = makeWorkout({ exercises: [exercise] });
    const { result } = renderHook(() => useWorkout("user-1"));

    await act(async () => {
      await result.current.startWorkout(workout, getDefinitions());
    });

    act(() => {
      result.current.completeSet(10, 135, false, "normal");
    });

    expect(result.current.session!.completedSets).toHaveLength(1);
    expect(result.current.session!.completedSets[0].actualReps).toBe(10);
    expect(result.current.session!.completedSets[0].actualWeight).toBe(135);
    expect(result.current.session!.completedSets[0].completed).toBe(true);
    expect(result.current.session!.isResting).toBe(true);
  });

  it("marks set as not completed when failed", async () => {
    const exercise = makeExercise({ sets: 3, restSeconds: 60 });
    const workout = makeWorkout({ exercises: [exercise] });
    const { result } = renderHook(() => useWorkout("user-1"));

    await act(async () => {
      await result.current.startWorkout(workout, getDefinitions());
    });

    act(() => {
      result.current.completeSet(5, 135, true, "normal");
    });

    expect(result.current.session!.completedSets[0].completed).toBe(false);
  });

  it("doubles the rest after a failed set", async () => {
    const exercise = makeExercise({ sets: 3, restSeconds: 60 });
    const workout = makeWorkout({ exercises: [exercise] });
    const { result } = renderHook(() => useWorkout("user-1"));
    await act(async () => { await result.current.startWorkout(workout, getDefinitions()); });
    act(() => { result.current.completeSet(5, 135, true, "normal"); });
    expect(result.current.session!.restTimeRemaining).toBeGreaterThan(60);
    expect(result.current.session!.restTimeRemaining).toBeLessThanOrEqual(120);
  });

  it("advances set number when no rest time", async () => {
    const exercise = makeExercise({ sets: 3, restSeconds: 0 });
    const workout = makeWorkout({ exercises: [exercise] });
    const { result } = renderHook(() => useWorkout("user-1"));

    await act(async () => {
      await result.current.startWorkout(workout, getDefinitions());
    });

    act(() => {
      result.current.completeSet(10, 135, false, "normal");
    });

    // No rest timer, should advance directly
    expect(result.current.session!.isResting).toBe(false);
    expect(result.current.session!.currentSetNumber).toBe(2);
  });

  it("restAfter=false does not suppress between-set rest — that always uses restSeconds", async () => {
    // restAfter only governs the transition to the NEXT exercise. Rest between
    // this exercise's own sets always follows restSeconds, regardless of restAfter.
    const exercise = makeExercise({ sets: 3, restSeconds: 120, restAfter: false });
    const workout = makeWorkout({ exercises: [exercise] });
    const { result } = renderHook(() => useWorkout("user-1"));

    await act(async () => {
      await result.current.startWorkout(workout, getDefinitions());
    });

    act(() => {
      result.current.completeSet(10, 135, false, "normal");
    });

    expect(result.current.session!.isResting).toBe(true);
    expect(result.current.session!.restTimeRemaining).toBeLessThanOrEqual(120);
    expect(result.current.session!.currentSetNumber).toBe(2);
  });

  it("restAfter=false suppresses rest before the next exercise", async () => {
    const ex1 = makeExercise({ name: "Ex1", sets: 1, restSeconds: 120, restAfter: false, order: 1 });
    const ex2 = makeExercise({ name: "Ex2", sets: 1, restSeconds: 0, order: 2 });
    const workout = makeWorkout({ exercises: [ex1, ex2] });
    const { result } = renderHook(() => useWorkout("user-1"));

    await act(async () => {
      await result.current.startWorkout(workout, getDefinitions());
    });

    act(() => {
      result.current.completeSet(10, 135, false, "normal");
    });

    // Last (only) set of ex1 completed — restAfter=false skips the rest that
    // would otherwise precede moving into ex2.
    expect(result.current.session!.isResting).toBe(false);
    expect(result.current.session!.currentExerciseIndex).toBe(1);
  });

  // ── rest-timer-behavior user story ──────────────────────────────────────

  it("story: rest between sets — completing set 1 of 3 starts a 45s timer, then shows set 2", async () => {
    const exercise = makeExercise({ sets: 3, restSeconds: 45 });
    const workout = makeWorkout({ exercises: [exercise] });
    const { result } = renderHook(() => useWorkout("user-1"));
    await act(async () => { await result.current.startWorkout(workout, getDefinitions()); });

    act(() => { result.current.completeSet(10, 135, false, "normal"); });

    expect(result.current.session!.isResting).toBe(true);
    expect(result.current.session!.restTimeRemaining).toBeLessThanOrEqual(45);
    expect(result.current.session!.currentSetNumber).toBe(2);

    act(() => { result.current.skipRest(); }); // simulate the countdown finishing
    expect(result.current.session!.isResting).toBe(false);
    expect(result.current.session!.currentSetNumber).toBe(2);
  });

  it("story: rest_after=false — completing the last set shows the next exercise immediately", async () => {
    const ex1 = makeExercise({ name: "Ex1", sets: 3, restSeconds: 45, restAfter: false, order: 1 });
    const ex2 = makeExercise({ name: "Ex2", sets: 1, restSeconds: 0, order: 2 });
    const workout = makeWorkout({ exercises: [ex1, ex2] });
    const { result } = renderHook(() => useWorkout("user-1"));
    await act(async () => { await result.current.startWorkout(workout, getDefinitions()); });

    act(() => { result.current.completeSet(10, 135, false, "normal"); }); // set 1
    act(() => { result.current.skipRest(); });
    act(() => { result.current.completeSet(10, 135, false, "normal"); }); // set 2
    act(() => { result.current.skipRest(); });
    act(() => { result.current.completeSet(10, 135, false, "normal"); }); // set 3 — last

    expect(result.current.session!.isResting).toBe(false);
    expect(result.current.session!.currentExerciseIndex).toBe(1);
    expect(result.current.currentExercise!.name).toBe("Ex2");
  });

  it("story: rest_after unset, next exercise works different muscles — the next exercise is shown with no rest", async () => {
    const ex1 = makeExercise({ name: "Ex1", sets: 1, restSeconds: 45, order: 1, muscleGroups: ["Chest"] });
    const ex2 = makeExercise({ name: "Ex2", sets: 1, restSeconds: 0, order: 2, muscleGroups: ["Back"] });
    const { result } = renderHook(() => useWorkout("user-1"));
    await act(async () => { await result.current.startWorkout(makeWorkout({ exercises: [ex1, ex2] }), getDefinitions()); });
    act(() => { result.current.completeSet(10, 135, false, "normal"); });
    expect(result.current.session!.isResting).toBe(false);
    expect(result.current.currentExercise!.name).toBe("Ex2");
  });

  it("story: rest_after unset, next exercise shares a muscle group — completing the last set starts a 45s timer, then shows the next exercise", async () => {
    const ex1 = makeExercise({ name: "Ex1", sets: 3, restSeconds: 45, order: 1, muscleGroups: ["Chest", "Triceps"] });
    const ex2 = makeExercise({ name: "Ex2", sets: 1, restSeconds: 0, order: 2, muscleGroups: ["Triceps"] });
    const workout = makeWorkout({ exercises: [ex1, ex2] });
    const { result } = renderHook(() => useWorkout("user-1"));
    await act(async () => { await result.current.startWorkout(workout, getDefinitions()); });

    act(() => { result.current.completeSet(10, 135, false, "normal"); }); // set 1
    act(() => { result.current.skipRest(); });
    act(() => { result.current.completeSet(10, 135, false, "normal"); }); // set 2
    act(() => { result.current.skipRest(); });
    act(() => { result.current.completeSet(10, 135, false, "normal"); }); // set 3 — last

    expect(result.current.session!.isResting).toBe(true);
    expect(result.current.session!.restTimeRemaining).toBeLessThanOrEqual(45);
    expect(result.current.session!.currentExerciseIndex).toBe(1); // position already advanced

    act(() => { result.current.skipRest(); }); // simulate the countdown finishing
    expect(result.current.session!.isResting).toBe(false);
    expect(result.current.currentExercise!.name).toBe("Ex2");
  });

  it("restAfter as a number overrides between-exercise rest but not between-set rest", async () => {
    // Between-set rest always uses restSeconds; restAfter=60 only changes
    // how long the timer runs when transitioning to the next exercise.
    const exercise = makeExercise({ sets: 3, restSeconds: 120, restAfter: 60 });
    const workout = makeWorkout({ exercises: [exercise] });
    const { result } = renderHook(() => useWorkout("user-1"));

    await act(async () => {
      await result.current.startWorkout(workout, getDefinitions());
    });

    act(() => {
      result.current.completeSet(10, 135, false, "normal");
    });

    // Between-set rest uses restSeconds=120 — timer should be running at 120s
    expect(result.current.session!.isResting).toBe(true);
    expect(result.current.session!.restTimeRemaining).toBeLessThanOrEqual(120);
  });

  it("isCurrentSetAmrap is true on the last set of an exercise with lastSetAmrap=true", async () => {
    const exercise = makeExercise({ sets: 3, restSeconds: 0, lastSetAmrap: true });
    const workout = makeWorkout({ exercises: [exercise] });
    const { result } = renderHook(() => useWorkout("user-1"));

    await act(async () => {
      await result.current.startWorkout(workout, getDefinitions());
    });

    // Set 1 — not the last set
    expect(result.current.isCurrentSetAmrap).toBe(false);

    act(() => { result.current.completeSet(10, 135, false, "normal"); });
    // Set 2 — still not last
    expect(result.current.isCurrentSetAmrap).toBe(false);

    act(() => { result.current.completeSet(10, 135, false, "normal"); });
    // Set 3 — this is the last set, AMRAP
    expect(result.current.isCurrentSetAmrap).toBe(true);
  });

  it("isCurrentSetAmrap is always false when lastSetAmrap is not set", async () => {
    const exercise = makeExercise({ sets: 3, restSeconds: 0 });
    const workout = makeWorkout({ exercises: [exercise] });
    const { result } = renderHook(() => useWorkout("user-1"));

    await act(async () => {
      await result.current.startWorkout(workout, getDefinitions());
    });

    act(() => { result.current.completeSet(10, 135, false, "normal"); });
    act(() => { result.current.completeSet(10, 135, false, "normal"); });
    // On the 3rd set, still false because lastSetAmrap is not set
    expect(result.current.isCurrentSetAmrap).toBe(false);
  });

  it("skipSet adds a skipped set with completed=false", async () => {
    const exercise = makeExercise({ sets: 3, restSeconds: 0 });
    const workout = makeWorkout({ exercises: [exercise] });
    const { result } = renderHook(() => useWorkout("user-1"));

    await act(async () => {
      await result.current.startWorkout(workout, getDefinitions());
    });

    act(() => {
      result.current.skipSet();
    });

    expect(result.current.session!.completedSets).toHaveLength(1);
    expect(result.current.session!.completedSets[0].completed).toBe(false);
    expect(result.current.session!.completedSets[0].actualReps).toBe(0);
    expect(result.current.session!.completedSets[0].actualWeight).toBe(0);
    expect(result.current.session!.completedSets[0].notes).toBe("Skipped");
  });

  it("advances to next exercise after last set with no rest", async () => {
    const ex1 = makeExercise({ name: "Ex1", sets: 1, restSeconds: 0, order: 1 });
    const ex2 = makeExercise({ name: "Ex2", sets: 1, restSeconds: 0, order: 2 });
    const workout = makeWorkout({ exercises: [ex1, ex2] });
    const { result } = renderHook(() => useWorkout("user-1"));

    await act(async () => {
      await result.current.startWorkout(workout, getDefinitions());
    });

    act(() => {
      result.current.completeSet(10, 135, false, "normal");
    });

    expect(result.current.session!.currentExerciseIndex).toBe(1);
    expect(result.current.session!.currentSetNumber).toBe(1);
    expect(result.current.currentExercise!.name).toBe("Ex2");
  });

  it("skipRest clears resting state and advances", async () => {
    const exercise = makeExercise({ sets: 3, restSeconds: 120 });
    const workout = makeWorkout({ exercises: [exercise] });
    const { result } = renderHook(() => useWorkout("user-1"));

    await act(async () => {
      await result.current.startWorkout(workout, getDefinitions());
    });

    act(() => {
      result.current.completeSet(10, 135, false, "normal");
    });

    expect(result.current.session!.isResting).toBe(true);

    act(() => {
      result.current.skipRest();
    });

    expect(result.current.session!.isResting).toBe(false);
    expect(result.current.session!.currentSetNumber).toBe(2);
  });

  it("dismissWorkout clears session to null", async () => {
    const workout = makeWorkout();
    const { result } = renderHook(() => useWorkout("user-1"));

    await act(async () => {
      await result.current.startWorkout(workout, getDefinitions());
    });

    expect(result.current.session).not.toBeNull();

    act(() => {
      result.current.dismissWorkout();
    });

    expect(result.current.session).toBeNull();
  });

  it("tracks setsCompletedForCurrent correctly", async () => {
    const exercise = makeExercise({ sets: 3, restSeconds: 0 });
    const workout = makeWorkout({ exercises: [exercise] });
    const { result } = renderHook(() => useWorkout("user-1"));

    await act(async () => {
      await result.current.startWorkout(workout, getDefinitions());
    });

    expect(result.current.setsCompletedForCurrent).toBe(0);

    act(() => {
      result.current.completeSet(10, 135, false, "normal");
    });

    expect(result.current.setsCompletedForCurrent).toBe(1);

    act(() => {
      result.current.completeSet(10, 135, false, "normal");
    });

    expect(result.current.setsCompletedForCurrent).toBe(2);
  });

  it("includes notes in completed set", async () => {
    const exercise = makeExercise({ sets: 3, restSeconds: 0 });
    const workout = makeWorkout({ exercises: [exercise] });
    const { result } = renderHook(() => useWorkout("user-1"));

    await act(async () => {
      await result.current.startWorkout(workout, getDefinitions());
    });

    act(() => {
      result.current.completeSet(10, 135, false, "normal", "Felt easy");
    });

    expect(result.current.session!.completedSets[0].notes).toBe("Felt easy");
  });

  it("sets notes to null when not provided", async () => {
    const exercise = makeExercise({ sets: 3, restSeconds: 0 });
    const workout = makeWorkout({ exercises: [exercise] });
    const { result } = renderHook(() => useWorkout("user-1"));

    await act(async () => {
      await result.current.startWorkout(workout, getDefinitions());
    });

    act(() => {
      result.current.completeSet(10, 135, false, "normal");
    });

    expect(result.current.session!.completedSets[0].notes).toBeNull();
  });

  // ── progression-and-weight-resolution user story ──────────────────────────

  it("updateWeight changes the resolved weight for the current exercise", async () => {
    const exercise = makeExercise({ sets: 3, restSeconds: 0 });
    const workout = makeWorkout({ exercises: [exercise] });
    const { result } = renderHook(() => useWorkout("user-1"));

    await act(async () => {
      await result.current.startWorkout(workout, getDefinitions());
    });

    act(() => {
      result.current.updateWeight(exercise.id, 200);
    });

    expect(result.current.currentWeight).toBe(200);
  });

  describe("insertSet (a custom set before the current one)", () => {
    async function startOnSet2() {
      const exercise = makeExercise({ sets: 3, restSeconds: 0, currentWeight: 135, repMin: 8, repMax: { type: "count", value: 10 } });
      const workout = makeWorkout({ exercises: [exercise] });
      const hook = renderHook(() => useWorkout("user-1"));
      await act(async () => { await hook.result.current.startWorkout(workout, getDefinitions()); });
      act(() => { hook.result.current.completeSet(10, 135, false, "normal"); });
      return { ...hook, exercise };
    }

    it("makes the custom set the current one and pushes the planned set back one", async () => {
      const { result, exercise } = await startOnSet2();
      act(() => { result.current.insertSet(5, 115); });

      expect(result.current.session!.currentSetNumber).toBe(2);
      expect(result.current.currentExercise!.sets).toBe(4);
      expect(result.current.currentWeight).toBe(115);
      expect(result.current.currentExercise!.repMax).toEqual({ type: "count", value: 5 });

      act(() => { result.current.completeSet(5, 115, false, "normal"); });
      const logged = result.current.session!.completedSets[1];
      expect(logged).toMatchObject({ setNumber: 2, targetWeight: 115, targetReps: 5, actualReps: 5 });

      // The pushed-back planned set is next, with its own targets.
      expect(result.current.session!.currentSetNumber).toBe(3);
      expect(result.current.currentWeight).toBe(135);
      expect(result.current.currentExercise!.repMax).toEqual({ type: "count", value: 10 });
      expect(result.current.currentExercise!.id).toBe(exercise.id);
    });

    it("an 'easy' custom set doesn't bump the planned weight", async () => {
      const { result } = await startOnSet2();
      act(() => { result.current.insertSet(5, 115); });
      act(() => { result.current.completeSet(5, 115, false, "easy"); });
      expect(result.current.currentWeight).toBe(135);
    });

    it("skipping a custom set removes it without logging anything", async () => {
      const { result } = await startOnSet2();
      act(() => { result.current.insertSet(5, 115); });
      act(() => { result.current.skipSet(); });
      expect(result.current.session!.completedSets).toHaveLength(1);
      expect(result.current.session!.currentSetNumber).toBe(2);
      expect(result.current.currentExercise!.sets).toBe(3);
      expect(result.current.currentWeight).toBe(135);
    });

    it("editing the weight during a custom set changes only that set", async () => {
      const { result, exercise } = await startOnSet2();
      act(() => { result.current.insertSet(5, 115); });
      act(() => { result.current.updateWeight(exercise.id, 95); });
      expect(result.current.currentWeight).toBe(95);
      act(() => { result.current.completeSet(5, 95, false, "normal"); });
      expect(result.current.currentWeight).toBe(135);
    });

    it("rests between the custom set and the planned set like any other set", async () => {
      const exercise = makeExercise({ sets: 2, restSeconds: 90 });
      const workout = makeWorkout({ exercises: [exercise] });
      const { result } = renderHook(() => useWorkout("user-1"));
      await act(async () => { await result.current.startWorkout(workout, getDefinitions()); });
      act(() => { result.current.insertSet(5, 100); });
      act(() => { result.current.completeSet(5, 100, false, "normal"); });
      expect(result.current.session!.isResting).toBe(true);
      expect(result.current.session!.currentSetNumber).toBe(2);
    });

    it("the custom set is never the final set, so it can't drive progression", async () => {
      const exercise = makeExercise({ sets: 1, restSeconds: 0, currentWeight: 100 });
      const workout = makeWorkout({ exercises: [exercise] });
      const { result } = renderHook(() => useWorkout("user-1"));
      await act(async () => { await result.current.startWorkout(workout, getDefinitions()); });
      act(() => { result.current.insertSet(3, 150); });
      act(() => { result.current.completeSet(3, 150, false, "easy"); });
      expect(result.current.session!.ended).toBeFalsy();
      expect(result.current.session!.currentSetNumber).toBe(2);
      expect(result.current.currentWeight).toBe(100);
    });
  });

  describe("addAnotherSet (one more set of the exercise just finished)", () => {
    async function finishFirstExercise(restSeconds = 0) {
      const bench = makeExercise({ name: "Bench", sets: 2, restSeconds, currentWeight: 135, order: 1 });
      const row = makeExercise({ name: "Row", sets: 2, restSeconds: 0, currentWeight: 100, order: 2 });
      const workout = makeWorkout({ exercises: [bench, row] });
      const hook = renderHook(() => useWorkout("user-1"));
      await act(async () => { await hook.result.current.startWorkout(workout, getDefinitions()); });
      act(() => { hook.result.current.completeSet(10, 135, false, "normal"); });
      act(() => { hook.result.current.skipRest(); });
      act(() => { hook.result.current.completeSet(10, 135, false, "normal"); });
      return { ...hook, bench, row };
    }

    it("goes back to the finished exercise for an extra set with its own reps and weight", async () => {
      const { result, bench } = await finishFirstExercise();
      expect(result.current.currentExercise!.name).toBe("Row");
      expect(result.current.canAddAnotherSet).toBe(true);

      act(() => { result.current.addAnotherSet(6, 145); });
      expect(result.current.currentExercise!.id).toBe(bench.id);
      expect(result.current.session!.currentSetNumber).toBe(3);
      expect(result.current.currentExercise!.sets).toBe(3);
      expect(result.current.currentWeight).toBe(145);

      act(() => { result.current.completeSet(6, 145, false, "normal"); });
      expect(result.current.session!.completedSets[2]).toMatchObject({ setNumber: 3, targetWeight: 145, targetReps: 6 });
      expect(result.current.currentExercise!.name).toBe("Row");
      expect(result.current.session!.currentSetNumber).toBe(1);
      expect(result.current.currentWeight).toBe(100);
    });

    it("keeps the rest that's already running", async () => {
      const bench = makeExercise({ name: "Bench", sets: 1, restSeconds: 90, currentWeight: 135, order: 1, restAfter: 90 });
      const row = makeExercise({ name: "Row", sets: 1, restSeconds: 0, currentWeight: 100, order: 2 });
      const { result } = renderHook(() => useWorkout("user-1"));
      await act(async () => { await result.current.startWorkout(makeWorkout({ exercises: [bench, row] }), getDefinitions()); });
      act(() => { result.current.completeSet(10, 135, false, "normal"); });
      expect(result.current.session!.isResting).toBe(true);
      act(() => { result.current.addAnotherSet(5, 155); });
      expect(result.current.session!.isResting).toBe(true);
      expect(result.current.currentExercise!.name).toBe("Bench");
    });

    it("isn't offered once the next exercise has started, or on the first exercise", async () => {
      const { result } = await finishFirstExercise();
      act(() => { result.current.completeSet(10, 100, false, "normal"); });
      expect(result.current.canAddAnotherSet).toBe(false);
      act(() => { result.current.addAnotherSet(5, 100); });
      expect(result.current.currentExercise!.name).toBe("Row");
      expect(result.current.session!.currentSetNumber).toBe(2);
    });

    it("Remove on the extra set goes back to the next exercise", async () => {
      const { result, bench } = await finishFirstExercise();
      act(() => { result.current.addAnotherSet(6, 145); });
      act(() => { result.current.skipSet(); });
      expect(result.current.currentExercise!.name).toBe("Row");
      expect(result.current.session!.currentSetNumber).toBe(1);
      expect(result.current.session!.workout.exercises.find((e) => e.id === bench.id)!.sets).toBe(2);
      expect(result.current.session!.completedSets).toHaveLength(2);
    });

    it("the extra set is the exercise's final set, so its result drives progression", async () => {
      const { result, bench } = await finishFirstExercise();
      act(() => { result.current.addAnotherSet(8, 145); });
      act(() => { result.current.completeSet(8, 145, false, "normal"); });
      const last = result.current.session!.completedSets.filter((s) => s.definitionId === bench.definitionId).at(-1)!;
      expect(last.actualWeight).toBe(145);
    });
  });

  describe("AMRAP sets are always rated hard", () => {
    it("records an all-AMRAP set as hard, whatever rating is passed, and doesn't live-bump", async () => {
      const exercise = makeExercise({ sets: 3, restSeconds: 0, currentWeight: 100, repMax: { type: "failure" } });
      const { result } = renderHook(() => useWorkout("user-1"));
      await act(async () => { await result.current.startWorkout(makeWorkout({ exercises: [exercise] }), getDefinitions()); });
      act(() => { result.current.completeSet(12, 100, false, "easy"); });
      expect(result.current.session!.completedSets[0].rating).toBe("hard");
      expect(result.current.currentWeight).toBe(100);
    });

    it("records the lastSetAmrap final set as hard, but earlier sets keep their rating", async () => {
      const exercise = makeExercise({ sets: 2, restSeconds: 0, currentWeight: 100, lastSetAmrap: true });
      const other = makeExercise({ name: "Other", sets: 1, restSeconds: 0, order: 2 });
      const { result } = renderHook(() => useWorkout("user-1"));
      await act(async () => { await result.current.startWorkout(makeWorkout({ exercises: [exercise, other] }), getDefinitions()); });
      act(() => { result.current.completeSet(10, 100, false, "normal"); });
      act(() => { result.current.completeSet(14, 100, false, "easy"); });
      expect(result.current.session!.completedSets.map((s) => s.rating)).toEqual(["normal", "hard"]);
    });
  });

  it("updateWeight does not affect other exercises", async () => {
    const ex1 = makeExercise({ name: "Ex1", sets: 1, restSeconds: 0, order: 1 });
    const ex2 = makeExercise({ name: "Ex2", sets: 1, restSeconds: 0, order: 2 });
    const workout = makeWorkout({ exercises: [ex1, ex2] });
    const { result } = renderHook(() => useWorkout("user-1"));

    await act(async () => {
      await result.current.startWorkout(workout, getDefinitions());
    });

    act(() => { result.current.updateWeight(ex1.id, 200); });
    act(() => { result.current.completeSet(10, 200, false, "normal"); });

    // Now on ex2 — weight should be the mocked default (135)
    expect(result.current.currentWeight).toBe(135);
  });

  it("updateSets changes the set count for the current exercise", async () => {
    const exercise = makeExercise({ sets: 3, restSeconds: 0 });
    const workout = makeWorkout({ exercises: [exercise] });
    const { result } = renderHook(() => useWorkout("user-1"));

    await act(async () => {
      await result.current.startWorkout(workout, getDefinitions());
    });

    act(() => { result.current.updateSets(exercise.id, 5); });

    expect(result.current.session!.workout.exercises[0].sets).toBe(5);
  });

  // ── session-persistence user story ───────────────────────────────────────

  it("pauseWorkout moves session to pausedSession and clears session", async () => {
    const workout = makeWorkout();
    const { result } = renderHook(() => useWorkout("user-1"));

    await act(async () => { await result.current.startWorkout(workout, getDefinitions()); });
    expect(result.current.session).not.toBeNull();

    act(() => { result.current.pauseWorkout(); });

    expect(result.current.session).toBeNull();
    expect(result.current.pausedSession).not.toBeNull();
  });

  it("pauseWorkout preserves currentSetNumber in pausedSession", async () => {
    const exercise = makeExercise({ sets: 3, restSeconds: 120 });
    const workout = makeWorkout({ exercises: [exercise] });
    const { result } = renderHook(() => useWorkout("user-1"));

    await act(async () => { await result.current.startWorkout(workout, getDefinitions()); });
    act(() => { result.current.completeSet(10, 135, false, "normal"); });
    // Now resting before set 2
    expect(result.current.session!.currentSetNumber).toBe(2);

    act(() => { result.current.pauseWorkout(); });

    expect(result.current.pausedSession!.currentSetNumber).toBe(2);
    expect(result.current.pausedSession!.isResting).toBe(false);
  });

  it("resumeWorkout restores pausedSession to session and clears pausedSession", async () => {
    const workout = makeWorkout();
    const { result } = renderHook(() => useWorkout("user-1"));

    await act(async () => { await result.current.startWorkout(workout, getDefinitions()); });
    act(() => { result.current.pauseWorkout(); });
    expect(result.current.pausedSession).not.toBeNull();

    act(() => { result.current.resumeWorkout(); });

    expect(result.current.session).not.toBeNull();
    expect(result.current.pausedSession).toBeNull();
  });

  it("resumeWorkout restores session at the exact set that was paused", async () => {
    const exercise = makeExercise({ sets: 3, restSeconds: 0 });
    const workout = makeWorkout({ exercises: [exercise] });
    const { result } = renderHook(() => useWorkout("user-1"));

    await act(async () => { await result.current.startWorkout(workout, getDefinitions()); });
    act(() => { result.current.completeSet(10, 135, false, "normal"); });
    act(() => { result.current.completeSet(10, 135, false, "normal"); });
    expect(result.current.session!.currentSetNumber).toBe(3);

    act(() => { result.current.pauseWorkout(); });
    act(() => { result.current.resumeWorkout(); });

    expect(result.current.session!.currentSetNumber).toBe(3);
  });

  it("dismissWorkout clears pausedSession when no active session", async () => {
    const workout = makeWorkout();
    const { result } = renderHook(() => useWorkout("user-1"));

    await act(async () => { await result.current.startWorkout(workout, getDefinitions()); });
    act(() => { result.current.pauseWorkout(); });
    expect(result.current.pausedSession).not.toBeNull();
    expect(result.current.session).toBeNull();

    act(() => { result.current.dismissWorkout(); });

    expect(result.current.pausedSession).toBeNull();
    expect(result.current.session).toBeNull();
  });

  // ── amrap-pr-edge-cases user story ────────────────────────────────────────

  it("stores targetReps as repMin when repMax is failure (pure AMRAP exercise)", async () => {
    const exercise = makeExercise({ sets: 1, restSeconds: 0, repMin: 8, repMax: { type: "failure" } });
    const workout = makeWorkout({ exercises: [exercise] });
    const { result } = renderHook(() => useWorkout("user-1"));
    await act(async () => { await result.current.startWorkout(workout, getDefinitions()); });
    act(() => { result.current.completeSet(15, 135, false, "normal"); });
    expect(result.current.session!.completedSets[0].targetReps).toBe(8); // repMin, not 0
  });

  it("stores targetReps as repMin on the lastSetAmrap final set", async () => {
    const exercise = makeExercise({
      sets: 3,
      restSeconds: 0,
      repMin: 8,
      repMax: { type: "count", value: 12 },
      lastSetAmrap: true,
    });
    const workout = makeWorkout({ exercises: [exercise] });
    const { result } = renderHook(() => useWorkout("user-1"));
    await act(async () => { await result.current.startWorkout(workout, getDefinitions()); });

    act(() => { result.current.completeSet(12, 135, false, "normal"); });
    expect(result.current.session!.completedSets[0].targetReps).toBe(12); // set 1: repMax

    act(() => { result.current.completeSet(12, 135, false, "normal"); });
    expect(result.current.session!.completedSets[1].targetReps).toBe(12); // set 2: repMax

    act(() => { result.current.completeSet(20, 135, false, "normal"); });
    expect(result.current.session!.completedSets[2].targetReps).toBe(8); // set 3 (AMRAP): repMin
  });

  it("records actualReps and actualWeight on a failed set", async () => {
    const exercise = makeExercise({ sets: 3, restSeconds: 0 });
    const workout = makeWorkout({ exercises: [exercise] });
    const { result } = renderHook(() => useWorkout("user-1"));
    await act(async () => { await result.current.startWorkout(workout, getDefinitions()); });
    act(() => { result.current.completeSet(6, 135, true, "hard"); }); // failed=true
    const s = result.current.session!.completedSets[0];
    expect(s.completed).toBe(false);
    expect(s.actualReps).toBe(6);
    expect(s.actualWeight).toBe(135);
  });

  it("stores isTimeBased from the exercise on the CompletedSet", async () => {
    const exercise = makeExercise({ sets: 1, restSeconds: 0, isTimeBased: true });
    const workout = makeWorkout({ exercises: [exercise] });
    const { result } = renderHook(() => useWorkout("user-1"));
    await act(async () => { await result.current.startWorkout(workout, getDefinitions()); });
    act(() => { result.current.completeSet(30, 0, false, "normal"); });
    expect(result.current.session!.completedSets[0].isTimeBased).toBe(true);
  });

  // ── warm-up-phase-behavior user story ─────────────────────────────────────

  it("warmup exercise (restAfter=false) still rests between its own sets using restSeconds", async () => {
    const exercise = makeExercise({ sets: 3, restSeconds: 60, restAfter: false });
    const workout = makeWorkout({ exercises: [exercise] });
    const { result } = renderHook(() => useWorkout("user-1"));
    await act(async () => { await result.current.startWorkout(workout, getDefinitions()); });
    act(() => { result.current.completeSet(10, 0, false, "normal"); });
    // restAfter=false only skips the transition into the NEXT exercise, not
    // rest between this warmup exercise's own sets.
    expect(result.current.session!.isResting).toBe(true);
    expect(result.current.session!.restTimeRemaining).toBeLessThanOrEqual(60);
    expect(result.current.session!.currentSetNumber).toBe(2);
  });

  // ── unilateral-exercises user story ────────────────────────────────────────

  it("isUnilateral=true does not affect set advancement or rest behavior", async () => {
    const exercise = makeExercise({ sets: 2, restSeconds: 0, isUnilateral: true });
    const workout = makeWorkout({ exercises: [exercise] });
    const { result } = renderHook(() => useWorkout("user-1"));
    await act(async () => { await result.current.startWorkout(workout, getDefinitions()); });
    act(() => { result.current.completeSet(12, 20, false, "normal"); });
    expect(result.current.session!.currentSetNumber).toBe(2);
    expect(result.current.session!.isResting).toBe(false);
  });

  it("completeSet stores per-side actualWeight for unilateral exercises", async () => {
    const exercise = makeExercise({ sets: 1, restSeconds: 0, isUnilateral: true });
    const workout = makeWorkout({ exercises: [exercise] });
    const { result } = renderHook(() => useWorkout("user-1"));
    await act(async () => { await result.current.startWorkout(workout, getDefinitions()); });
    act(() => { result.current.completeSet(12, 25, false, "normal"); });
    // actualWeight is the per-side value as entered — not doubled
    expect(result.current.session!.completedSets[0].actualWeight).toBe(25);
  });

  // ── mid-workout-weight-editing user story ──────────────────────────────────

  it("previously completed sets retain original targetWeight after updateWeight", async () => {
    const exercise = makeExercise({ sets: 3, restSeconds: 0 });
    const workout = makeWorkout({ exercises: [exercise] });
    const { result } = renderHook(() => useWorkout("user-1"));
    await act(async () => { await result.current.startWorkout(workout, getDefinitions()); });

    // Set 1: targetWeight = resolved weight (135 from mock)
    act(() => { result.current.completeSet(10, 135, false, "normal"); });
    expect(result.current.session!.completedSets[0].targetWeight).toBe(135);

    // Change weight mid-workout
    act(() => { result.current.updateWeight(exercise.id, 200); });

    // Set 2: targetWeight = new weight
    act(() => { result.current.completeSet(10, 200, false, "normal"); });
    expect(result.current.session!.completedSets[1].targetWeight).toBe(200);

    // Set 1 targetWeight must be unchanged
    expect(result.current.session!.completedSets[0].targetWeight).toBe(135);
  });

  it("updateSets below current set number advances to the next exercise immediately", async () => {
    const ex1 = makeExercise({ name: "Ex1", sets: 3, restSeconds: 0, order: 1 });
    const ex2 = makeExercise({ name: "Ex2", sets: 1, restSeconds: 0, order: 2 });
    const workout = makeWorkout({ exercises: [ex1, ex2] });
    const { result } = renderHook(() => useWorkout("user-1"));

    await act(async () => {
      await result.current.startWorkout(workout, getDefinitions());
    });

    // Advance to set 3
    act(() => { result.current.completeSet(10, 135, false, "normal"); });
    act(() => { result.current.completeSet(10, 135, false, "normal"); });
    expect(result.current.session!.currentSetNumber).toBe(3);

    // Reduce to 2 sets — exercise is already past set 2, so complete immediately
    act(() => { result.current.updateSets(ex1.id, 2); });

    expect(result.current.session!.currentExerciseIndex).toBe(1);
    expect(result.current.session!.currentSetNumber).toBe(1);
    expect(result.current.currentExercise!.name).toBe("Ex2");
  });

  it("catches up immediately when the tab becomes visible after the rest timer expired unnoticed", async () => {
    // Simulates a backgrounded tab where setInterval is throttled/suspended by
    // the browser for longer than the rest period, so it never fires on its
    // own. Returning to the tab must resync state immediately instead of
    // waiting for the next (possibly very late) interval tick.
    const exercise = makeExercise({ sets: 3, restSeconds: 60 });
    const workout = makeWorkout({ exercises: [exercise] });
    const { result } = renderHook(() => useWorkout("user-1"));

    await act(async () => {
      await result.current.startWorkout(workout, getDefinitions());
    });

    act(() => {
      result.current.completeSet(10, 135, false, "normal");
    });
    expect(result.current.session!.isResting).toBe(true);

    // Real time passes well beyond the rest duration, but the interval never
    // fires (fake timers are not advanced) — the throttled-background case.
    vi.setSystemTime(Date.now() + 90_000);

    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });

    expect(result.current.session!.isResting).toBe(false);
    // The rest ended long ago: catch up silently rather than beeping late.
    expect(playTimerCompleteMock).not.toHaveBeenCalled();
    expect(notifyRestCompleteMock).toHaveBeenCalledTimes(1);
  });

  it("beeps when rest ends on time", async () => {
    playTimerCompleteMock.mockClear();
    const exercise = makeExercise({ sets: 3, restSeconds: 60 });
    const { result } = renderHook(() => useWorkout("user-1"));
    await act(async () => { await result.current.startWorkout(makeWorkout({ exercises: [exercise] }), getDefinitions()); });

    act(() => { result.current.completeSet(10, 135, false, "normal"); });
    act(() => { vi.advanceTimersByTime(61_000); });

    expect(result.current.session!.isResting).toBe(false);
    expect(playTimerCompleteMock).toHaveBeenCalledTimes(1);
  });

  it("leaves the rest-end sound to iOS in the native app when rest notifications are on", async () => {
    playTimerCompleteMock.mockClear();
    (window as unknown as { ReactNativeWebView?: object }).ReactNativeWebView = { postMessage: vi.fn() };
    restNotificationsEnabledMock.mockReturnValue(true);
    try {
      const exercise = makeExercise({ sets: 3, restSeconds: 60 });
      const { result } = renderHook(() => useWorkout("user-1"));
      await act(async () => { await result.current.startWorkout(makeWorkout({ exercises: [exercise] }), getDefinitions()); });

      act(() => { result.current.completeSet(10, 135, false, "normal"); });
      act(() => { vi.advanceTimersByTime(61_000); });

      expect(result.current.session!.isResting).toBe(false);
      expect(playTimerCompleteMock).not.toHaveBeenCalled();
    } finally {
      delete (window as unknown as { ReactNativeWebView?: object }).ReactNativeWebView;
      restNotificationsEnabledMock.mockReturnValue(false);
    }
  });

  it("reacquires the wake lock if it is released unexpectedly while the session is still active", async () => {
    const sentinel = {
      release: vi.fn().mockResolvedValue(undefined),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };
    const requestMock = vi.fn().mockResolvedValue(sentinel);
    Object.defineProperty(navigator, "wakeLock", {
      value: { request: requestMock },
      configurable: true,
    });

    const workout = makeWorkout();
    const { result } = renderHook(() => useWorkout("user-1"));

    await act(async () => {
      await result.current.startWorkout(workout, getDefinitions());
      await Promise.resolve();
    });

    expect(requestMock).toHaveBeenCalledTimes(1);

    // Grab the 'release' listener the hook registered on the sentinel and
    // fire it, simulating a browser/OS-initiated release unrelated to a
    // visibilitychange (e.g. some mobile browsers release it spontaneously).
    const releaseHandler = sentinel.addEventListener.mock.calls.find(
      ([eventName]) => eventName === "release"
    )?.[1];
    expect(releaseHandler).toBeDefined();

    await act(async () => {
      releaseHandler();
      await Promise.resolve();
    });

    expect(requestMock).toHaveBeenCalledTimes(2);
  });

  // ── rating-driven progression engine wiring ────────────────────────────────

  it("an 'easy' rating live-bumps the weight for the next set of the same exercise", async () => {
    const exercise = makeExercise({ sets: 3, restSeconds: 0, progressionRule: "add_5lb", currentWeight: 100 });
    const workout = makeWorkout({ exercises: [exercise] });
    const { result } = renderHook(() => useWorkout("user-1"));
    await act(async () => { await result.current.startWorkout(workout, getDefinitions()); });

    expect(result.current.currentWeight).toBe(100);

    act(() => { result.current.completeSet(10, 100, false, "easy"); });

    // Live bump applies to the very next set of this same exercise, immediately —
    // not just at the next session.
    expect(result.current.currentWeight).toBe(105);
  });

  it("an 'easy' warm-up set does NOT live-bump the next warm-up set", async () => {
    const exercise = makeExercise({ sets: 3, restSeconds: 0, progressionRule: "add_5lb", currentWeight: 100, phase: "warmup" });
    const workout = makeWorkout({ exercises: [exercise] });
    const { result } = renderHook(() => useWorkout("user-1"));
    await act(async () => { await result.current.startWorkout(workout, getDefinitions()); });

    act(() => { result.current.completeSet(10, 100, false, "easy"); });

    expect(result.current.currentWeight).toBe(100);
  });

  it("a 'normal' rating does NOT live-bump the next set", async () => {
    const exercise = makeExercise({ sets: 3, restSeconds: 0, progressionRule: "add_5lb", currentWeight: 100 });
    const workout = makeWorkout({ exercises: [exercise] });
    const { result } = renderHook(() => useWorkout("user-1"));
    await act(async () => { await result.current.startWorkout(workout, getDefinitions()); });

    act(() => { result.current.completeSet(10, 100, false, "normal"); });

    expect(result.current.currentWeight).toBe(100);
  });

  it("endWorkout mid-session marks the session ended so the summary shows", async () => {
    const workout = makeWorkout({ exercises: [makeExercise({ sets: 3, restSeconds: 0 }), makeExercise({ sets: 3, restSeconds: 0 })] });
    const { result } = renderHook(() => useWorkout("user-1"));
    await act(async () => { await result.current.startWorkout(workout, getDefinitions()); });
    act(() => { result.current.completeSet(10, 135, false, "normal"); });

    await act(async () => { await result.current.endWorkout(); });

    expect(result.current.session!.ended).toBe(true);
    expect(result.current.session!.isResting).toBe(false);
  });

  it("endWorkout saves the session only once even if triggered repeatedly", async () => {
    const { saveSession } = await import("@/lib/firestore");
    vi.mocked(saveSession).mockClear();
    const workout = makeWorkout({ exercises: [makeExercise({ sets: 3, restSeconds: 0 }), makeExercise({ sets: 3, restSeconds: 0 })] });
    const { result } = renderHook(() => useWorkout("user-1"));
    await act(async () => { await result.current.startWorkout(workout, getDefinitions()); });
    act(() => { result.current.completeSet(10, 135, false, "normal"); });

    await act(async () => {
      await result.current.endWorkout();
      await result.current.endWorkout();
      await result.current.endWorkout();
    });

    expect(saveSession).toHaveBeenCalledTimes(1);
  });

  it("endWorkout writes the progression result back to the workout's program", async () => {
    const exercise = makeExercise({ sets: 1, restSeconds: 0, progressionRule: "add_5lb", currentWeight: 100, hardStreak: 0 });
    const workout = makeWorkout({ exercises: [exercise] });
    const { result } = renderHook(() => useWorkout("user-1"));
    await act(async () => { await result.current.startWorkout(workout, getDefinitions()); });

    // Single exercise, single set — completing it ends the workout automatically.
    await act(async () => {
      result.current.completeSet(10, 100, false, "normal");
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(updateProgramExerciseWeightMock).toHaveBeenCalledWith(
      "user-1", workout.programId, exercise.definitionId, 105, 0, undefined
    );
  });

  it("endWorkout progresses from the weight actually lifted when it was changed mid-workout", async () => {
    const exercise = makeExercise({ sets: 1, restSeconds: 0, progressionRule: "add_5lb", currentWeight: 70, hardStreak: 2 });
    const workout = makeWorkout({ exercises: [exercise] });
    const { result } = renderHook(() => useWorkout("user-1"));
    await act(async () => { await result.current.startWorkout(workout, getDefinitions()); });

    await act(async () => {
      result.current.completeSet(10, 140, false, "hard");
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    // Held at the lifted 140 (not the planned 70), and the hard streak starts fresh at the new weight.
    expect(updateProgramExerciseWeightMock).toHaveBeenCalledWith(
      "user-1", workout.programId, exercise.definitionId, 140, 1, undefined
    );
  });

  it("endWorkout keeps a lifted weight even when the rule never progresses", async () => {
    const exercise = makeExercise({ sets: 1, restSeconds: 0, progressionRule: "none", currentWeight: 70 });
    const workout = makeWorkout({ exercises: [exercise] });
    const { result } = renderHook(() => useWorkout("user-1"));
    await act(async () => { await result.current.startWorkout(workout, getDefinitions()); });

    await act(async () => {
      result.current.completeSet(10, 140, false, "normal");
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(updateProgramExerciseWeightMock).toHaveBeenCalledWith(
      "user-1", workout.programId, exercise.definitionId, 140, 0, undefined
    );
  });

  it("endWorkout records the before/after weights on the saved session so a delete can undo them", async () => {
    const { saveSession } = await import("@/lib/firestore");
    vi.mocked(saveSession).mockClear();
    const exercise = makeExercise({ sets: 1, restSeconds: 0, progressionRule: "add_5lb", currentWeight: 100, hardStreak: 1 });
    const workout = makeWorkout({ exercises: [exercise] });
    const { result } = renderHook(() => useWorkout("user-1"));
    await act(async () => { await result.current.startWorkout(workout, getDefinitions()); });

    await act(async () => {
      result.current.completeSet(10, 100, false, "normal");
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    const saved = vi.mocked(saveSession).mock.calls[0][1];
    expect(saved.progressionChanges).toEqual([
      {
        definitionId: exercise.definitionId,
        before: { currentWeight: 100, hardStreak: 1 },
        after: { currentWeight: 105, hardStreak: 0 },
      },
    ]);
  });

  it("startWorkout drops the warm-up when the work weight is just the bar", async () => {
    const warmup = makeExercise({ id: "wu", order: 1, phase: "warmup", sets: 1, repMin: 10, restSeconds: 0, equipmentType: "barbell_45", currentWeight: 45, weight: 45, definitionId: "def-bench", name: "Flat Bench Press" });
    const main = makeExercise({ id: "main", order: 2, phase: "main", sets: 3, restSeconds: 0, equipmentType: "barbell_45", currentWeight: 45, definitionId: "def-bench", name: "Flat Bench Press" });
    const workout = makeWorkout({ exercises: [warmup, main] });
    const { result } = renderHook(() => useWorkout("user-1"));
    await act(async () => { await result.current.startWorkout(workout, getDefinitions()); });

    const exercises = result.current.session!.workout.exercises;
    expect(exercises.map((e) => e.phase)).toEqual(["main"]);
  });

  it("startWorkout adds warm-up sets before an exercise with no warm-up row, unless it's marked skipWarmup", async () => {
    const bench = makeExercise({ id: "bench", order: 1, skipWarmup: false, currentWeight: 200, name: "Bench" });
    const curl = makeExercise({ id: "curl", order: 2, skipWarmup: true, equipmentType: "dumbbell", currentWeight: 30, name: "Curl" });
    const workout = makeWorkout({ exercises: [bench, curl] });
    const { result } = renderHook(() => useWorkout("user-1"));
    await act(async () => { await result.current.startWorkout(workout, getDefinitions()); });

    const exercises = result.current.session!.workout.exercises;
    expect(exercises.map((e) => [e.phase, e.currentWeight])).toEqual([
      ["warmup", 45], ["warmup", 80], ["warmup", 120], ["warmup", 160], ["main", 200], ["main", 30],
    ]);
  });

  it("endWorkout never writes progression for a warm-up, even one with a numeric rule", async () => {
    const warmup = makeExercise({ id: "wu", order: 1, phase: "warmup", sets: 1, restSeconds: 0, progressionRule: "add_5lb", currentWeight: 45, definitionId: "def-wu" });
    const main = makeExercise({ id: "main", order: 2, sets: 1, restSeconds: 0, progressionRule: "none", currentWeight: 100, definitionId: "def-main" });
    const workout = makeWorkout({ exercises: [warmup, main] });
    const { result } = renderHook(() => useWorkout("user-1"));
    await act(async () => { await result.current.startWorkout(workout, getDefinitions()); });

    act(() => { result.current.completeSet(10, 45, false, "easy"); });
    await act(async () => {
      result.current.completeSet(10, 100, false, "easy");
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(updateProgramExerciseWeightMock).not.toHaveBeenCalled();
  });

  it("endWorkout does not write back when the progression rule has no numeric increment", async () => {
    const exercise = makeExercise({ sets: 1, restSeconds: 0, progressionRule: "maintain", currentWeight: 100 });
    const workout = makeWorkout({ exercises: [exercise] });
    const { result } = renderHook(() => useWorkout("user-1"));
    await act(async () => { await result.current.startWorkout(workout, getDefinitions()); });

    await act(async () => {
      result.current.completeSet(10, 100, false, "normal");
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(updateProgramExerciseWeightMock).not.toHaveBeenCalled();
  });

  it("endWorkout applies a 3rd consecutive hard rating as a weight drop", async () => {
    const exercise = makeExercise({ sets: 1, restSeconds: 0, progressionRule: "add_5lb", currentWeight: 100, hardStreak: 2 });
    const workout = makeWorkout({ exercises: [exercise] });
    const { result } = renderHook(() => useWorkout("user-1"));
    await act(async () => { await result.current.startWorkout(workout, getDefinitions()); });

    await act(async () => {
      result.current.completeSet(6, 100, false, "hard");
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(updateProgramExerciseWeightMock).toHaveBeenCalledWith(
      "user-1", workout.programId, exercise.definitionId, 95, 0, undefined
    );
  });

  it("endWorkout moves a Next band exercise to the next band and records it for undo", async () => {
    const { saveSession } = await import("@/lib/firestore");
    vi.mocked(saveSession).mockClear();
    const exercise = makeExercise({
      sets: 1, restSeconds: 0, equipmentType: "band", equipmentDetail: "Red", progressionRule: "next_band",
      currentWeight: 0, repMax: { type: "count", value: 12 },
    });
    const workout = makeWorkout({ exercises: [exercise] });
    const { result } = renderHook(() => useWorkout("user-1"));
    await act(async () => { await result.current.startWorkout(workout, getDefinitions()); });

    await act(async () => {
      result.current.completeSet(12, 0, false, "easy");
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(updateProgramExerciseWeightMock).toHaveBeenCalledWith(
      "user-1", workout.programId, exercise.definitionId, 0, 0, "Blue"
    );
    const saved = vi.mocked(saveSession).mock.calls[0][1];
    expect(saved.progressionChanges).toEqual([
      { definitionId: exercise.definitionId, before: { currentWeight: 0, hardStreak: 0 }, after: { currentWeight: 0, hardStreak: 0, equipmentDetail: "Blue" } },
    ]);
  });

  // Regression: a weight typed into the set dialog only applied to that one set,
  // so set 2 snapped back to the planned weight (pushdowns: 50 on set 1, set 2 showed 45).
  it("carries a weight changed in the set dialog forward to the next set", async () => {
    const exercise = makeExercise({ sets: 3, restSeconds: 0, equipmentType: "pulley", progressionRule: "none", currentWeight: 45 });
    const workout = makeWorkout({ exercises: [exercise] });
    const { result } = renderHook(() => useWorkout("user-1"));
    await act(async () => { await result.current.startWorkout(workout, getDefinitions()); });

    act(() => { result.current.completeSet(12, 50, false, "normal"); });

    expect(result.current.currentWeight).toBe(50);
  });

  it("an 'easy' rating bumps from the weight actually lifted, not the planned one", async () => {
    const exercise = makeExercise({ sets: 3, restSeconds: 0, progressionRule: "add_5lb", currentWeight: 100 });
    const workout = makeWorkout({ exercises: [exercise] });
    const { result } = renderHook(() => useWorkout("user-1"));
    await act(async () => { await result.current.startWorkout(workout, getDefinitions()); });

    act(() => { result.current.completeSet(10, 110, false, "easy"); });

    expect(result.current.currentWeight).toBe(115);
  });

  it("skipSet marks the set as skipped so summaries don't show it as a 0-rep set", async () => {
    const exercise = makeExercise({ sets: 1, restSeconds: 0 });
    const workout = makeWorkout({ exercises: [exercise, makeExercise({ order: 2 })] });
    const { result } = renderHook(() => useWorkout("user-1"));
    await act(async () => { await result.current.startWorkout(workout, getDefinitions()); });

    act(() => { result.current.skipSet(); });

    expect(result.current.session!.completedSets[0].skipped).toBe(true);
  });

  it("records the band so history can show it instead of 'BW'", async () => {
    const exercise = makeExercise({ sets: 2, restSeconds: 0, equipmentType: "band", currentWeight: 0, equipmentDetail: "Purple" });
    const workout = makeWorkout({ exercises: [exercise] });
    const { result } = renderHook(() => useWorkout("user-1"));
    await act(async () => { await result.current.startWorkout(workout, getDefinitions()); });

    act(() => { result.current.completeSet(12, 0, false, "normal"); });

    expect(result.current.session!.completedSets[0].equipmentDetail).toBe("Purple");
  });

  it("records each set's phase so History can separate warmup from working sets", () => {
    const warmup = makeExercise({ name: "Landmine Squat", phase: "warmup", order: 1, sets: 1, restSeconds: 0 });
    const main = makeExercise({ name: "Landmine Squat", phase: "main", order: 2, sets: 2, restSeconds: 0 });
    const workout = makeWorkout({ exercises: [warmup, main] });
    const { result } = renderHook(() => useWorkout("user-1"));
    act(() => { result.current.startWorkout(workout, getDefinitions()); });

    act(() => { result.current.completeSet(10, 45, false, "normal"); });
    act(() => { result.current.skipSet(); });

    expect(result.current.session!.completedSets.map((s) => s.phase)).toEqual(["warmup", "main"]);
  });

  // Regression: the 45x10 landmine warmup counted toward the Landmine Squat volume PR.
  it("leaves warmup sets out of PR detection", async () => {
    const { checkForPRs } = await import("@/lib/pr-detector");
    const warmup = makeExercise({ name: "Landmine Squat", definitionId: "def-ls", phase: "warmup", order: 1, sets: 1, restSeconds: 0, currentWeight: 45, weight: 45, equipmentType: "kettlebell" });
    const main = makeExercise({ name: "Landmine Squat", definitionId: "def-ls", phase: "main", order: 2, sets: 1, restSeconds: 0, currentWeight: 65, weight: 65, equipmentType: "kettlebell" });
    const workout = makeWorkout({ exercises: [warmup, main] });
    const { result } = renderHook(() => useWorkout("user-1"));
    await act(async () => { await result.current.startWorkout(workout, getDefinitions()); });

    act(() => { result.current.completeSet(10, 45, false, "normal"); });
    await act(async () => { result.current.completeSet(8, 65, false, "normal"); });

    expect(checkForPRs).toHaveBeenCalledTimes(1);
    const sets = vi.mocked(checkForPRs).mock.calls[0][2];
    expect(sets.map((s) => s.actualWeight)).toEqual([65]);
  });
});

// Commands from the Apple Watch (via the phone): log the set as planned, add rest time.
describe("useWorkout watch commands", () => {
  const start = async (overrides: ExerciseTestOverrides = {}) => {
    const exercise = makeExercise({ sets: 3, restSeconds: 60, repMin: 8, repMax: { type: "count", value: 10 }, currentWeight: 135, ...overrides });
    const { result } = renderHook(() => useWorkout("user-1"));
    await act(async () => { await result.current.startWorkout(makeWorkout({ exercises: [exercise] }), getDefinitions()); });
    return result;
  };

  it("completeSetAsPlanned logs the planned reps and weight as a normal set, then starts the rest", async () => {
    const result = await start();
    act(() => { result.current.completeSetAsPlanned(); });
    const logged = result.current.session!.completedSets;
    expect(logged).toHaveLength(1);
    expect(logged[0]).toMatchObject({ actualReps: 10, actualWeight: 135, completed: true, rating: "normal", setNumber: 1 });
    expect(result.current.session!.currentSetNumber).toBe(2);
    expect(result.current.session!.isResting).toBe(true);
  });

  it("completeSetAsPlanned refuses while resting, so a stale tap can't log a second set", async () => {
    const result = await start();
    act(() => { result.current.completeSetAsPlanned(); });
    expect(() => result.current.completeSetAsPlanned()).toThrow(/rest/i);
    expect(result.current.session!.completedSets).toHaveLength(1);
  });

  it("completeSetAsPlanned refuses a weighted set with no weight set yet", async () => {
    const result = await start();
    act(() => { result.current.updateWeight(result.current.currentExercise!.id, 0); });
    expect(() => result.current.completeSetAsPlanned()).toThrow(/weight/i);
    expect(result.current.session!.completedSets).toHaveLength(0);
  });

  it("extendRest adds time to the countdown and moves the rest-complete notification with it", async () => {
    const result = await start();
    act(() => { result.current.completeSetAsPlanned(); });
    const before = result.current.session!.restTimeRemaining;
    act(() => { result.current.extendRest(30); });
    expect(result.current.session!.restTimeRemaining).toBeGreaterThanOrEqual(before + 29);
    await act(async () => { vi.advanceTimersByTime(65000); });
    expect(notifyRestCompleteMock).not.toHaveBeenCalled();
    expect(result.current.session!.isResting).toBe(true);
    await act(async () => { vi.advanceTimersByTime(30000); });
    expect(notifyRestCompleteMock).toHaveBeenCalledTimes(1);
    expect(result.current.session!.isResting).toBe(false);
  });

  it("extendRest refuses when not resting", async () => {
    const result = await start();
    expect(() => result.current.extendRest(30)).toThrow(/rest/i);
  });
});

describe("useWorkout swapping an exercise", () => {
  it("saves the original's sets, and progresses only the replacement", async () => {
    const workout = makeWorkout({ exercises: [makeExercise({ definitionId: "bench", sets: 2, restSeconds: 0 })] });
    makeExercise({ definitionId: "incline", name: "Incline Press", currentWeight: 95 });
    const { result } = renderHook(() => useWorkout("user-1"));
    act(() => { result.current.startWorkout(workout, getDefinitions()); });
    act(() => { result.current.completeSet(12, 135, false, "easy"); });
    act(() => { expect(result.current.swapExercise(getDefinitions().incline)).toBe(true); });
    expect(result.current.currentExercise?.name).toBe("Incline Press");
    expect(result.current.currentWeight).toBe(95);
    expect(result.current.canAddAnotherSet).toBe(false);
    act(() => { result.current.completeSet(10, 95, false, "normal"); });
    await act(async () => { result.current.completeSet(10, 95, false, "normal"); });

    const { saveSession } = await import("@/lib/firestore");
    const saved = vi.mocked(saveSession).mock.calls[0][1];
    expect(saved.sets.map((s) => [s.exerciseName, s.exerciseOrder, s.setNumber])).toEqual([
      ["Bench Press", 1, 1], ["Incline Press", 2, 1], ["Incline Press", 2, 2],
    ]);
    expect(updateProgramExerciseWeightMock.mock.calls.map((c) => c[2])).toEqual(["incline"]);
  });
});

describe("useWorkout equipment settings after a reload", () => {
  // Regression: they were only held in memory, so a reload lost them and "next weight step" stopped progressing.
  it.each(["reload", "pause, reload and resume"])("still progresses with your equipment after a %s", async (how) => {
    localStorage.clear();
    const { DEFAULT_EQUIPMENT_CONFIG } = await import("@/lib/equipment-calculator");
    const config = { ...DEFAULT_EQUIPMENT_CONFIG, powerBlock: { ...DEFAULT_EQUIPMENT_CONFIG.powerBlock, owned: false }, fixedDumbbells: [40, 47, 60] };
    const workout = makeWorkout({ exercises: [makeExercise({
      definitionId: "db", equipmentType: "dumbbell", progressionRule: "add_weight", currentWeight: 40, sets: 1,
    })] });
    const first = renderHook(() => useWorkout("user-1"));
    act(() => { first.result.current.startWorkout(workout, getDefinitions(), config); });
    if (how !== "reload") act(() => { first.result.current.pauseWorkout(); });
    first.unmount();

    const { result } = renderHook(() => useWorkout("user-1"));
    if (how !== "reload") act(() => { result.current.resumeWorkout(); });
    await act(async () => { result.current.completeSet(10, 40, false, "normal"); });
    expect(updateProgramExerciseWeightMock.mock.calls.map((c) => c.slice(2, 4))).toEqual([["db", 47]]);
  });
});

describe("useWorkout discarding a paused workout", () => {
  it("doesn't bring it back after a reload", () => {
    localStorage.clear();
    const first = renderHook(() => useWorkout("user-1"));
    act(() => { first.result.current.startWorkout(makeWorkout(), getDefinitions()); });
    act(() => { first.result.current.pauseWorkout(); });
    act(() => { first.result.current.dismissWorkout(); });
    first.unmount();

    const { result } = renderHook(() => useWorkout("user-1"));
    expect(result.current.pausedSession).toBeNull();
    expect(result.current.session).toBeNull();
    expect(localStorage.getItem("workoutPaused")).toBeNull();
  });
});
