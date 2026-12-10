import { DEFAULT_EQUIPMENT_CONFIG } from "../equipment-calculator";
import { describe, it, expect } from "vitest";
import { rampWarmups } from "../warmup-ramp";
import { DEFAULT_WARMUP_RULES } from "../warmup-rules";
import type { ResolvedExercise } from "../types";

function ex(overrides: Partial<ResolvedExercise>): ResolvedExercise {
  return {
    id: "e",
    definitionId: "bench",
    order: 1,
    name: "Bench Press",
    phase: "main",
    equipmentType: "barbell_45",
    equipmentDetail: null,
    muscleGroups: [],
    sets: 3,
    repMin: 6,
    repMax: { type: "count", value: 8 },
    restSeconds: 120,
    progressionRule: "add_5lb",
    isUnilateral: false,
    isTimeBased: false,
    notes: null,
    currentWeight: 200,
    hardStreak: 0,
    ...overrides,
  };
}

const sheetWarmup = (o: Partial<ResolvedExercise> = {}) =>
  ex({ id: "wu", order: 1, phase: "warmup", sets: 2, repMin: 10, repMax: { type: "count", value: 10 }, restSeconds: 45, restAfter: false, currentWeight: 45, weight: 45, progressionRule: "none", ...o });
const work = (o: Partial<ResolvedExercise> = {}) => ex({ id: "main", order: 2, ...o });

describe("rampWarmups", () => {
  it("replaces a lift's warm-up with a ramp of lighter sets built from the work weight", () => {
    const result = rampWarmups([sheetWarmup(), work()]);
    const ramp = result.filter((e) => e.phase === "warmup");
    // empty bar, then 40% / 60% / 80% of 200 — all exactly loadable
    expect(ramp.map((e) => e.currentWeight)).toEqual([45, 80, 120, 160]);
    expect(ramp.map((e) => e.sets)).toEqual([1, 1, 1, 1]);
    expect(ramp.map((e) => e.repMin)).toEqual([8, 5, 3, 2]);
    expect(result[result.length - 1].id).toBe("main");
    expect(result[result.length - 1].currentWeight).toBe(200);
  });

  it("never loads a warm-up at or above the work weight, or above 85% of it, whatever the work weight", () => {
    for (const w of [50, 65, 95, 105, 135, 155, 185, 225, 315, 405]) {
      const ramp = rampWarmups([sheetWarmup(), work({ currentWeight: w })]).filter((e) => e.phase === "warmup");
      for (const step of ramp) {
        expect(step.currentWeight).toBeLessThan(w);
        expect(step.currentWeight).toBeLessThanOrEqual(w * 0.85 + 1e-9);
      }
    }
  });

  it("ramps strictly upward with no duplicate weights", () => {
    for (const w of [65, 95, 105, 135, 185, 225]) {
      const weights = rampWarmups([sheetWarmup(), work({ currentWeight: w })])
        .filter((e) => e.phase === "warmup").map((e) => e.currentWeight);
      expect(weights).toEqual([...new Set(weights)].sort((a, b) => a - b));
    }
  });

  it("drops the warm-up when the work weight is about the bar: a set at the work weight is not a warm-up", () => {
    const result = rampWarmups([sheetWarmup(), work({ currentWeight: 45 })]);
    expect(result.map((e) => e.id)).toEqual(["main"]);
  });

  it("never leaves a warm-up at the work weight, whatever the work weight", () => {
    for (const w of [0, 5, 15, 25, 45, 50, 55, 65]) {
      const result = rampWarmups([sheetWarmup(), work({ currentWeight: w })]);
      for (const step of result.filter((e) => e.phase === "warmup" && e.id !== "wu")) expect(step.currentWeight).toBeLessThan(w);
    }
  });

  it("gives no warm-up to a light lift (under the work-weight floor), and skips steps that are tiny jumps", () => {
    expect(rampWarmups([work({ equipmentType: "dumbbell", currentWeight: 15 })]).map((e) => e.phase)).toEqual(["main"]);
    // 95 lb: 45 → 55 would be a 10 lb jump, but 40% of 95 rounds to 35 (under the bar) and 80% leaves under 10 lb to the work set
    const weights = rampWarmups([work({ currentWeight: 95 })]).filter((e) => e.phase === "warmup").map((e) => e.currentWeight);
    for (let i = 0; i < weights.length; i++) expect(weights[i] - (weights[i - 1] ?? 0)).toBeGreaterThanOrEqual(10);
    expect(95 - weights[weights.length - 1]).toBeGreaterThanOrEqual(10);
  });

  it("gives ramp steps no progression, so a warm-up can never change a weight", () => {
    const ramp = rampWarmups([sheetWarmup({ progressionRule: "add_5lb" }), work()]).filter((e) => e.phase === "warmup");
    expect(ramp.every((e) => e.progressionRule === "none")).toBe(true);
    expect(ramp.every((e) => e.lastSetAmrap !== true)).toBe(true);
  });

  it("rests between ramp steps, then keeps the sheet's transition into the work set", () => {
    const ramp = rampWarmups([sheetWarmup(), work()]).filter((e) => e.phase === "warmup");
    expect(ramp.slice(0, -1).every((e) => e.restAfter === 60)).toBe(true);
    expect(ramp[ramp.length - 1].restAfter).toBe(false);
  });

  it("re-indexes order 1..N with unique ids", () => {
    const other = ex({ id: "row", order: 3, definitionId: "row", name: "Row" });
    const result = rampWarmups([sheetWarmup(), work(), other]);
    expect(result.map((e) => e.order)).toEqual(result.map((_, i) => i + 1));
    expect(new Set(result.map((e) => e.id)).size).toBe(result.length);
  });

  it("collapses several warm-up rows for the same lift into one ramp", () => {
    const result = rampWarmups([sheetWarmup({ id: "wu1" }), sheetWarmup({ id: "wu2", order: 2, currentWeight: 95, weight: 95 }), work({ order: 3 })]);
    expect(result.filter((e) => e.phase === "warmup").map((e) => e.currentWeight)).toEqual([45, 80, 120, 160]);
  });

  it("ramps PowerBlock warm-ups, rounded down to its 2.5 lb steps", () => {
    const ramp = rampWarmups([
      sheetWarmup({ equipmentType: "powerblock", currentWeight: 10, weight: 10 }),
      work({ equipmentType: "powerblock", currentWeight: 45 }),
    ]).filter((e) => e.phase === "warmup");
    expect(ramp.length).toBeGreaterThan(0);
    for (const step of ramp) {
      expect(step.currentWeight % 2.5).toBe(0);
      expect(step.currentWeight).toBeLessThan(45);
    }
  });

  it("leaves a warm-up with no matching work set alone", () => {
    const solo = ex({ id: "wu", definitionId: "ext-rot", name: "External Rotations", phase: "warmup", equipmentType: "band", currentWeight: 0 });
    const result = rampWarmups([solo, work({ order: 2 })]);
    expect(result[0]).toMatchObject({ id: "wu", currentWeight: 0, sets: 3 });
    expect(result[result.length - 1].id).toBe("main");
  });

  it("drops a non-ramped warm-up row (e.g. kettlebell) that is at or above the work weight", () => {
    const result = rampWarmups([
      sheetWarmup({ equipmentType: "kettlebell", currentWeight: 45, weight: 45 }),
      work({ equipmentType: "kettlebell", currentWeight: 25 }),
    ]);
    expect(result.find((e) => e.id === "wu")).toBeUndefined();
  });

  it("keeps a non-ramped warm-up row that is lighter than the work weight", () => {
    const result = rampWarmups([
      sheetWarmup({ equipmentType: "kettlebell", currentWeight: 15, weight: 15 }),
      work({ equipmentType: "kettlebell", currentWeight: 35 }),
    ]);
    expect(result.find((e) => e.id === "wu")!.currentWeight).toBe(15);
  });

  describe("a program's own warm-up row on fixed-weight equipment uses only what you own", () => {
    const bells = (kettlebells: number[]) => ({ ...DEFAULT_EQUIPMENT_CONFIG, kettlebells });
    const kbRow = (w: number) => sheetWarmup({ equipmentType: "kettlebell", currentWeight: w, weight: w });
    const kbWork = (w: number) => work({ equipmentType: "kettlebell", currentWeight: w });

    it("rounds a row down to the heaviest bell you own under it", () => {
      const result = rampWarmups([kbRow(25), kbWork(35)], bells([15, 35]));
      expect(result.find((e) => e.id === "wu")!.currentWeight).toBe(15);
    });

    it("drops the row when you own no lighter bell", () => {
      const result = rampWarmups([kbRow(25), kbWork(35)], bells([35]));
      expect(result.map((e) => e.id)).toEqual(["main"]);
    });

    it("keeps a row that is already a bell you own", () => {
      const result = rampWarmups([kbRow(15), kbWork(35)], bells([15, 35]));
      expect(result.find((e) => e.id === "wu")!.currentWeight).toBe(15);
    });
  });

  it("keeps the sheet warm-up as is when the work weight isn't set yet", () => {
    const result = rampWarmups([sheetWarmup(), work({ currentWeight: 0 })]);
    expect(result.find((e) => e.id === "wu")!.currentWeight).toBe(45);
  });

  describe("auto-generated warm-ups (no warm-up row in the program)", () => {
    const warmupsBefore = (result: ResolvedExercise[], id: string) => {
      const i = result.findIndex((e) => e.id === id);
      const out: ResolvedExercise[] = [];
      for (let j = i - 1; j >= 0 && result[j].phase === "warmup"; j--) out.unshift(result[j]);
      return out;
    };

    it("adds a full ramp right before a barbell lift that has no warm-up row", () => {
      const other = ex({ id: "curl", definitionId: "curl", name: "Curl", equipmentType: "dumbbell", currentWeight: 30 });
      const result = rampWarmups([other, work()]);
      expect(warmupsBefore(result, "main").map((e) => e.currentWeight)).toEqual([45, 80, 120, 160]);
      expect(result[result.length - 1].id).toBe("main");
    });

    it("gives every non-warm-up exercise except bodyweight ones at least one warm-up set", () => {
      const exercises = [
        ex({ id: "db", definitionId: "db", name: "DB Press", equipmentType: "dumbbell", currentWeight: 50 }),
        ex({ id: "kb", definitionId: "kb", name: "KB Swing", equipmentType: "kettlebell", currentWeight: 35 }),
        ex({ id: "bw", definitionId: "bw", name: "Push-up", equipmentType: "bodyweight", currentWeight: 0, repMin: 10 }),
        ex({ id: "band", definitionId: "band", name: "Band Pull-apart", equipmentType: "band", currentWeight: 0, equipmentDetail: "Red" }),
        ex({ id: "plank", definitionId: "plank", name: "Plank", equipmentType: "bodyweight", isTimeBased: true, currentWeight: 0, repMin: 60, repMax: { type: "count", value: 60 } }),
        ex({ id: "mach", definitionId: "mach", name: "Leg Press", equipmentType: "machine", currentWeight: 150, weightOptions: [50, 70, 90, 110, 130, 150] }),
        ex({ id: "fin", definitionId: "fin", name: "Finisher", phase: "finisher", equipmentType: "bodyweight", currentWeight: 0 }),
        work(),
      ];
      const result = rampWarmups(exercises);
      for (const e of exercises) {
        const wu = warmupsBefore(result, e.id);
        if (e.equipmentType === "bodyweight") {
          expect(wu, e.name).toEqual([]);
          continue;
        }
        for (const step of wu) {
          expect(step.definitionId).toBe(e.definitionId);
          expect(step.progressionRule).toBe("none");
          expect(step.sets).toBe(1);
          if (e.currentWeight > 0) expect(step.currentWeight).toBeLessThan(e.currentWeight);
        }
      }
    });

    it("loads a dumbbell warm-up at about half, on a dumbbell you have", () => {
      // Default equipment: a 5–50 lb PowerBlock in 2.5 lb steps, so half of 55 is makeable exactly.
      const result = rampWarmups([ex({ id: "db", definitionId: "db", equipmentType: "dumbbell", currentWeight: 55 })]);
      expect(warmupsBefore(result, "db").map((e) => e.currentWeight)).toEqual([27.5]);
    });

    describe("kettlebells: only the bells you own", () => {
      const bells = (kettlebells: number[]) => ({ ...DEFAULT_EQUIPMENT_CONFIG, kettlebells });
      const kb = (w: number) => ex({ id: "kb", definitionId: "kb", equipmentType: "kettlebell", currentWeight: w, repMin: 10 });

      it("uses the heaviest bell you own at or under half, and none when that jump is tiny", () => {
        // Half of 35 is 17.5: the 15.
        expect(warmupsBefore(rampWarmups([kb(35)], bells([10, 15, 35])), "kb").map((e) => e.currentWeight)).toEqual([15]);
        // 25 → 15 is a 10 lb jump (enough); 15 → 10 is only 5, so no warm-up.
        expect(warmupsBefore(rampWarmups([kb(15)], bells([10, 15, 25])), "kb")).toEqual([]);
      });

      it("gives no warm-up when you own nothing lighter", () => {
        expect(warmupsBefore(rampWarmups([kb(15)], bells([15, 25])), "kb")).toEqual([]);
      });

      it("never warms up with a bell you don't own", () => {
        const wu = warmupsBefore(rampWarmups([kb(35)], bells([15, 35])), "kb");
        expect(wu.map((e) => e.currentWeight)).toEqual([15]);
      });
    });

    it("loads a machine warm-up at a weight the machine has, at or under half", () => {
      const result = rampWarmups([ex({ id: "m", definitionId: "m", equipmentType: "machine", currentWeight: 150, weightOptions: [50, 70, 90, 110, 130, 150] })]);
      expect(warmupsBefore(result, "m").map((e) => e.currentWeight)).toEqual([70]);
    });

    it("gives an unloaded or time-based exercise no warm-up: it would be the same weight", () => {
      const result = rampWarmups([
        ex({ id: "bw", definitionId: "bw", equipmentType: "band", currentWeight: 0, repMin: 10 }),
        ex({ id: "plank", definitionId: "plank", equipmentType: "gripper", isTimeBased: true, currentWeight: 0, repMin: 60, repMax: { type: "count", value: 60 } }),
      ]);
      expect(result.map((e) => e.id)).toEqual(["bw", "plank"]);
    });

    describe("pull-up assist", () => {
      const pull = (bands: number) => ex({ id: "pull", definitionId: "pull", equipmentType: "assisted_pullup", currentWeight: bands, repMin: 6 });
      const config = { ...DEFAULT_EQUIPMENT_CONFIG, assistedPullupBands: 4 };

      it("warms up on more bands than the work set, easiest last-but-one", () => {
        const wu = warmupsBefore(rampWarmups([pull(1)], config), "pull");
        expect(wu.map((e) => e.currentWeight)).toEqual([3, 2]);
        expect(wu.every((e) => e.repMin === 6 && e.progressionRule === "none")).toBe(true);
      });

      it("never uses more bands than you own", () => {
        expect(warmupsBefore(rampWarmups([pull(3)], config), "pull").map((e) => e.currentWeight)).toEqual([4]);
        expect(warmupsBefore(rampWarmups([pull(4)], config), "pull")).toEqual([]);
      });
    });

    it("gives a bodyweight exercise no warm-up, since it would be the same exercise", () => {
      const result = rampWarmups([
        ex({ id: "bw", definitionId: "bw", equipmentType: "bodyweight", currentWeight: 0, repMin: 10 }),
        ex({ id: "pull", definitionId: "pull", equipmentType: "bodyweight", currentWeight: 25 }),
        ex({ id: "plank", definitionId: "plank", equipmentType: "bodyweight", isTimeBased: true, currentWeight: 0 }),
      ]);
      expect(result.map((e) => e.id)).toEqual(["bw", "pull", "plank"]);
    });

    it("drops a program's warm-up row that is the same bodyweight exercise", () => {
      const bw = { definitionId: "bw", equipmentType: "bodyweight" as const, currentWeight: 0, weight: undefined };
      const result = rampWarmups([sheetWarmup(bw), work(bw)]);
      expect(result.map((e) => [e.id, e.order])).toEqual([["main", 1]]);
    });

    it("keeps a program's warm-up row that is lighter than a weighted bodyweight lift", () => {
      const bw = { definitionId: "bw", equipmentType: "bodyweight" as const };
      const result = rampWarmups([sheetWarmup({ ...bw, currentWeight: 0 }), work({ ...bw, currentWeight: 25 })]);
      expect(result.map((e) => e.id)).toEqual(["wu", "main"]);
    });

    it("never makes a warm-up AMRAP or to failure", () => {
      const result = rampWarmups([ex({ id: "bench", definitionId: "bench", currentWeight: 200, repMax: { type: "failure" }, lastSetAmrap: true })]);
      const wu = warmupsBefore(result, "bench")[0];
      expect(wu.repMax.type).toBe("count");
      expect(wu.lastSetAmrap).toBeUndefined();
    });

    it("skips an exercise marked skipWarmup", () => {
      const result = rampWarmups([work({ skipWarmup: true })]);
      expect(result.map((e) => e.id)).toEqual(["main"]);
    });

    it("doesn't add warm-ups to a lift already warmed up earlier in the workout", () => {
      const result = rampWarmups([work(), ex({ id: "main2", definitionId: "bench", order: 3, sets: 2 })]);
      expect(warmupsBefore(result, "main2")).toEqual([]);
    });

    it("doesn't add a second warm-up when the program already has a warm-up row for the lift", () => {
      const result = rampWarmups([sheetWarmup(), work()]);
      expect(result.filter((e) => e.phase === "warmup").map((e) => e.currentWeight)).toEqual([45, 80, 120, 160]);
    });

    it("leaves warm-up-phase exercises alone (no warm-up for a warm-up)", () => {
      const solo = ex({ id: "wu", definitionId: "ext-rot", phase: "warmup", equipmentType: "band", currentWeight: 0 });
      expect(rampWarmups([solo]).map((e) => e.id)).toEqual(["wu"]);
    });

    it("rests a minute between auto warm-up steps and into the work set", () => {
      const ramp = rampWarmups([work()]).filter((e) => e.phase === "warmup");
      expect(ramp.every((e) => e.restAfter === 60)).toBe(true);
    });
  });
});

describe("a muscle that's already warm", () => {
  const ez = ex({ id: "ez", definitionId: "ez", name: "EZ Bar Curls", equipmentType: "barbell_ez", currentWeight: 52, muscleGroups: ["Biceps"] });
  const hammer = ex({ id: "hammer", definitionId: "hammer", name: "Hammer Curls", equipmentType: "powerblock", currentWeight: 25, muscleGroups: [" biceps", "Forearms"] });
  const warmupIds = (list: ResolvedExercise[]) => [...new Set(list.filter((e) => e.phase === "warmup").map((e) => e.definitionId))];

  it("gets no second warm-up from a different lift for the same main muscle", () => {
    expect(warmupIds(rampWarmups([ez, hammer]))).toEqual(["ez"]);
    const row = ex({ id: "row", definitionId: "row", muscleGroups: ["Back"] });
    expect(warmupIds(rampWarmups([ez, row, hammer]))).toEqual(["ez", "row"]);
  });

  it("still warms up a lift whose main muscle is new, even if a secondary one was worked", () => {
    const pushdown = ex({ id: "pd", definitionId: "pd", muscleGroups: ["Triceps"] });
    const bench = ex({ id: "bench", definitionId: "bench", muscleGroups: ["Chest", "Triceps"] });
    expect(warmupIds(rampWarmups([pushdown, bench]))).toEqual(["pd", "bench"]);
    expect(warmupIds(rampWarmups([bench, pushdown]))).toEqual(["bench"]);
  });

  it("drops the program's own warm-up row for that later lift", () => {
    const row = { ...hammer, id: "hammer-wu", phase: "warmup" as const, currentWeight: 10 };
    expect(warmupIds(rampWarmups([row, ez, hammer]))).toEqual(["ez"]);
  });

  it("doesn't count warm-up rows as having warmed the muscle", () => {
    const circles = ex({ id: "circles", definitionId: "circles", phase: "warmup", currentWeight: 0, muscleGroups: ["Biceps"] });
    expect(warmupIds(rampWarmups([circles, ez]))).toEqual(["circles", "ez"]);
  });

  it("warms up again when once-per-workout is off", () => {
    expect(warmupIds(rampWarmups([ez, hammer], undefined, { ...DEFAULT_WARMUP_RULES, oncePerWorkout: false }))).toEqual(["ez", "hammer"]);
  });
});
