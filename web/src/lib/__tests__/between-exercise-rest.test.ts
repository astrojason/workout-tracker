import { describe, expect, it } from "vitest";
import { restBeforeNextExercise } from "../between-exercise-rest";

// Moving on to a different exercise needs no rest, unless it works a muscle the last one just did.
const ex = (muscleGroups: string[], extra: { restSeconds?: number; restAfter?: false | number } = {}) =>
  ({ restSeconds: 90, muscleGroups, ...extra });

describe("restBeforeNextExercise", () => {
  it("skips the rest when the next exercise works different muscles", () => {
    expect(restBeforeNextExercise(ex(["Chest", "Triceps"]), ex(["Back", "Biceps"]))).toBe(0);
  });
  it("rests when the next exercise shares a muscle group, ignoring case and spacing", () => {
    expect(restBeforeNextExercise(ex(["Chest", "Triceps"]), ex([" triceps "]))).toBe(90);
  });
  it("skips the rest when either exercise has no muscle groups to compare", () => {
    expect(restBeforeNextExercise(ex([]), ex(["Back"]))).toBe(0);
    expect(restBeforeNextExercise(ex(["Back"]), ex([]))).toBe(0);
  });
  it("rests before the same lift again, e.g. a warm-up into its working sets", () => {
    expect(restBeforeNextExercise({ ...ex([]), definitionId: "bench" }, { ...ex([]), definitionId: "bench" })).toBe(90);
  });
  it("an explicit rest-after wins: false skips it, a number is used whatever the muscles", () => {
    expect(restBeforeNextExercise(ex(["Chest"], { restAfter: false }), ex(["Chest"]))).toBe(0);
    expect(restBeforeNextExercise(ex(["Chest"], { restAfter: 45 }), ex(["Back"]))).toBe(45);
  });
});
