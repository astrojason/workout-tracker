import { describe, expect, it } from "vitest";
import type { WorkoutSessionDoc } from "../types";
import { calculateWorkoutConsistency, missWarning, sessionDaysForWeek } from "../workout-consistency";

function session(
  id: string,
  date: string,
  overrides: Partial<WorkoutSessionDoc> = {},
): WorkoutSessionDoc {
  return {
    id,
    programId: "program-1",
    programName: "Program One",
    week: 2,
    dayOfWeek: "Monday",
    date: new Date(`${date}T12:00:00`),
    completed: true,
    durationSeconds: 1800,
    sets: [],
    ...overrides,
  };
}

const schedule = [{
  programId: "program-1",
  week: 2,
  days: ["Monday", "Wednesday", "Friday", "Sunday"],
}];

describe("calculateWorkoutConsistency", () => {
  it("shows a streak through today and this week's scheduled completion count", () => {
    const result = calculateWorkoutConsistency(
      [
        session("sun", "2026-08-30", { dayOfWeek: "Sunday" }),
        session("mon", "2026-08-31"),
        session("wed", "2026-09-02", { dayOfWeek: "Wednesday" }),
        session("thu", "2026-09-03", { dayOfWeek: "Thursday" }),
        session("fri", "2026-09-04", { dayOfWeek: "Friday" }),
      ],
      schedule,
      new Date("2026-09-04T18:00:00"),
    );

    // Tuesday isn't scheduled, so it isn't a miss: Sun, Mon, Wed, Thu, Fri all count.
    expect(result).toEqual({ currentStreak: 5, completedThisWeek: 3, plannedThisWeek: 4, missedDate: null, nextDueDate: null });
  });

  it("keeps a streak alive when the most recent workout was yesterday", () => {
    const result = calculateWorkoutConsistency(
      [session("mon", "2026-08-31"), session("tue", "2026-09-01", { dayOfWeek: "Tuesday" })],
      schedule,
      new Date("2026-09-02T08:00:00"),
    );

    expect(result.currentStreak).toBe(2);
  });

  it("ignores incomplete, duplicate, unscheduled, and inactive-program sessions for adherence", () => {
    const result = calculateWorkoutConsistency(
      [
        session("mon", "2026-08-31"),
        session("mon-duplicate", "2026-08-31"),
        session("wed-incomplete", "2026-09-02", { dayOfWeek: "Wednesday", completed: false }),
        session("tue-unscheduled", "2026-09-01", { dayOfWeek: "Tuesday" }),
        session("other-program", "2026-09-04", { programId: "archived", dayOfWeek: "Friday" }),
      ],
      schedule,
      new Date("2026-09-04T18:00:00"),
    );

    expect(result.completedThisWeek).toBe(1);
  });

  it("expands a Daily workout into one planned slot per day", () => {
    const result = calculateWorkoutConsistency(
      [
        session("daily-mon", "2026-08-31", { dayOfWeek: "Daily" }),
        session("daily-tue", "2026-09-01", { dayOfWeek: "Daily" }),
        session("daily-tue-duplicate", "2026-09-01", { dayOfWeek: "Daily" }),
      ],
      [{ programId: "program-1", week: 2, days: ["Daily"] }],
      new Date("2026-09-02T08:00:00"),
    );

    expect(result).toMatchObject({ completedThisWeek: 2, plannedThisWeek: 7 });
  });
});

describe("sessionDaysForWeek", () => {
  // The Home week grid and today button read these from the live session list, the
  // same source as the streak, so finishing a workout updates all three together.
  // 2026-10-08 is a Thursday, 2026-10-09 a Friday, 2026-10-10 a Saturday.
  const thu = { dayOfWeek: "Thursday" };

  it("returns the local dates of completed sessions for the program's current week", () => {
    const days = sessionDaysForWeek([
      session("a", "2026-10-08", thu),
      session("b", "2026-10-01", { ...thu, week: 1 }),
      session("c", "2026-10-07", { ...thu, programId: "other" }),
      session("d", "2026-10-06", { ...thu, completed: false }),
    ], "program-1", 2, "completed");

    expect([...days]).toEqual(["2026-10-08"]);
  });

  it("returns skipped days separately", () => {
    const sessions = [
      session("a", "2026-10-08", thu),
      session("b", "2026-10-09", { dayOfWeek: "Friday", completed: false, skipped: true }),
    ];

    expect([...sessionDaysForWeek(sessions, "program-1", 2, "skipped")]).toEqual(["2026-10-09"]);
  });

  it("ignores sessions from before the program was created", () => {
    const days = sessionDaysForWeek(
      [session("a", "2026-10-01", thu), session("b", "2026-10-08", thu)],
      "program-1", 2, "completed", new Date("2026-10-05T00:00:00"),
    );

    expect([...days]).toEqual(["2026-10-08"]);
  });

  // "Choose different day": Thursday's workout done on Saturday is Thursday's, not Saturday's.
  it("marks the day a workout was scheduled for, not the day it was done", () => {
    const days = sessionDaysForWeek([session("a", "2026-10-10", thu)], "program-1", 2, "completed");
    expect([...days]).toEqual(["2026-10-08"]);
  });

  it("marks a later scheduled day when a workout is done early", () => {
    const days = sessionDaysForWeek([session("a", "2026-10-08", { dayOfWeek: "Saturday" })], "program-1", 2, "completed");
    expect([...days]).toEqual(["2026-10-10"]);
  });

  it("places a Sunday session in the Monday-to-Sunday week it was done in", () => {
    // Sunday 2026-10-11 belongs to the week of Monday 2026-10-05, so Thursday is 2026-10-08.
    const days = sessionDaysForWeek([session("a", "2026-10-11", thu)], "program-1", 2, "completed");
    expect([...days]).toEqual(["2026-10-08"]);
  });

  it("marks a skipped day by its scheduled day too", () => {
    const days = sessionDaysForWeek(
      [session("a", "2026-10-10", { ...thu, completed: false, skipped: true })], "program-1", 2, "skipped",
    );
    expect([...days]).toEqual(["2026-10-08"]);
  });

  it("falls back to the date done for a Daily workout", () => {
    const days = sessionDaysForWeek([session("a", "2026-10-10", { dayOfWeek: "Daily" })], "program-1", 2, "completed");
    expect([...days]).toEqual(["2026-10-10"]);
  });
});

describe("custom workouts count for the day", () => {
  const custom = (id: string, date: string, dayOfWeek: string) =>
    session(id, date, { programId: "custom", programName: "Custom Workout", week: 1, dayOfWeek });

  it("checks off a program's scheduled day done as a custom workout", () => {
    const days = sessionDaysForWeek([custom("c", "2026-09-04", "Friday")], "program-1", 2, "completed");
    expect([...days]).toEqual(["2026-09-04"]);
  });

  it("does not check off the program's other days", () => {
    const days = sessionDaysForWeek([custom("c", "2026-09-04", "Friday")], "program-1", 2, "completed");
    expect(days.has("2026-09-03")).toBe(false);
  });

  it("counts toward this week's completed scheduled days", () => {
    const result = calculateWorkoutConsistency(
      [custom("c", "2026-09-04", "Friday")],
      schedule,
      new Date("2026-09-04T18:00:00"),
    );
    expect(result.completedThisWeek).toBe(1);
  });

  it("doesn't count on a weekday the program has nothing scheduled", () => {
    const result = calculateWorkoutConsistency(
      [custom("c", "2026-09-03", "Thursday")],
      schedule,
      new Date("2026-09-03T18:00:00"),
    );
    expect(result.completedThisWeek).toBe(0);
    expect(result.currentStreak).toBe(1);
  });
});

// Mon/Wed/Fri/Sun schedule. 2026-09-07 is a Monday.
describe("don't miss twice", () => {
  const at = (d: string, hour = 18) => new Date(`${d}T${String(hour).padStart(2, "0")}:00:00`);

  it("doesn't break the streak or add to it for one missed scheduled day", () => {
    // Mon done, Wed missed, Fri done (today).
    const result = calculateWorkoutConsistency(
      [session("mon", "2026-09-07"), session("fri", "2026-09-11", { dayOfWeek: "Friday" })],
      schedule,
      at("2026-09-11"),
    );
    expect(result.currentStreak).toBe(2);
    expect(result.missedDate).toBeNull();
  });

  it("ends the streak after two scheduled days missed in a row", () => {
    // Mon done, Wed and Fri missed, Sun done (today).
    const result = calculateWorkoutConsistency(
      [session("mon", "2026-09-07"), session("sun", "2026-09-13", { dayOfWeek: "Sunday" })],
      schedule,
      at("2026-09-13"),
    );
    expect(result.currentStreak).toBe(1);
  });

  it("is broken (zero) once the last two scheduled days were both missed", () => {
    // Mon done, Wed and Fri missed, today Saturday (rest day).
    const result = calculateWorkoutConsistency([session("mon", "2026-09-07")], schedule, at("2026-09-12"));
    expect(result.currentStreak).toBe(0);
    expect(result.missedDate).toBeNull();
  });

  it("lets a workout on a rest day reset the run of misses and count", () => {
    // Mon done, Wed missed, Thu (rest day) done, Fri missed, Sat done (today).
    const result = calculateWorkoutConsistency(
      [
        session("mon", "2026-09-07"),
        session("thu", "2026-09-10", { dayOfWeek: "Thursday", programId: "custom" }),
        session("sat", "2026-09-12", { dayOfWeek: "Saturday", programId: "custom" }),
      ],
      schedule,
      at("2026-09-12"),
    );
    expect(result.currentStreak).toBe(3);
  });

  it("counts a deliberately skipped day as a miss", () => {
    // Mon done, Wed skipped, Fri skipped, Sun done (today).
    const result = calculateWorkoutConsistency(
      [
        session("mon", "2026-09-07"),
        session("wed", "2026-09-09", { dayOfWeek: "Wednesday", completed: false, skipped: true }),
        session("fri", "2026-09-11", { dayOfWeek: "Friday", completed: false, skipped: true }),
        session("sun", "2026-09-13", { dayOfWeek: "Sunday" }),
      ],
      schedule,
      at("2026-09-13"),
    );
    expect(result.currentStreak).toBe(1);
  });

  it("doesn't treat today as missed until it is over", () => {
    // Mon done, today Wed, not done yet.
    const result = calculateWorkoutConsistency([session("mon", "2026-09-07")], schedule, at("2026-09-09", 8));
    expect(result.currentStreak).toBe(1);
    expect(result.missedDate).toBeNull();
  });

  it("counts a skip marker for today as today's miss", () => {
    // Mon done, Wed missed, today Fri skipped: two misses in a row.
    const result = calculateWorkoutConsistency(
      [session("mon", "2026-09-07"), session("fri", "2026-09-11", { dayOfWeek: "Friday", completed: false, skipped: true })],
      schedule,
      at("2026-09-11"),
    );
    expect(result.currentStreak).toBe(0);
  });

  it("warns after one miss, naming the next scheduled day", () => {
    // Mon done, Wed missed; today Thu (rest day), so the next chance is Friday.
    const result = calculateWorkoutConsistency([session("mon", "2026-09-07")], schedule, at("2026-09-10"));
    expect(result.currentStreak).toBe(1);
    expect(result.missedDate?.toDateString()).toBe(at("2026-09-09").toDateString());
    expect(result.nextDueDate?.toDateString()).toBe(at("2026-09-11").toDateString());
    expect(missWarning(result, at("2026-09-10"))).toBe("You missed yesterday. Don't miss twice: train tomorrow.");
  });

  it("warns to train today when today is scheduled", () => {
    // Wed done, Fri missed, today Sun (scheduled).
    const result = calculateWorkoutConsistency([session("wed", "2026-09-09", { dayOfWeek: "Wednesday" })], schedule, at("2026-09-13", 9));
    expect(missWarning(result, at("2026-09-13", 9))).toBe("You missed Friday. Don't miss twice: train today.");
  });

  it("stops warning once you train", () => {
    const result = calculateWorkoutConsistency(
      [session("wed", "2026-09-09", { dayOfWeek: "Wednesday" }), session("sun", "2026-09-13", { dayOfWeek: "Sunday" })],
      schedule,
      at("2026-09-13"),
    );
    expect(result.missedDate).toBeNull();
    expect(missWarning(result, at("2026-09-13"))).toBeNull();
    expect(result.currentStreak).toBe(2);
  });

  it("treats a Daily program as scheduling every day", () => {
    // Daily: Mon done, Tue missed, Wed missed, Thu done (today).
    const result = calculateWorkoutConsistency(
      [session("mon", "2026-09-07", { dayOfWeek: "Daily" }), session("thu", "2026-09-10", { dayOfWeek: "Daily" })],
      [{ programId: "program-1", week: 2, days: ["Daily"] }],
      at("2026-09-10"),
    );
    expect(result.currentStreak).toBe(1);
  });
});

describe("streak history beyond the recent week", () => {
  it("counts back through older training days passed separately", () => {
    // Daily: every day from Aug 20 to Sep 10 done; only the last week is in the recent list.
    const all = Array.from({ length: 22 }, (_, i) => {
      const d = new Date(2026, 7, 20 + i, 12);
      return session(`d${i}`, d.toLocaleDateString("en-CA"), { dayOfWeek: "Daily" });
    });
    const recent = all.slice(-7);
    const daily = [{ programId: "program-1", week: 2, days: ["Daily"] }];
    const now = new Date("2026-09-10T18:00:00");
    expect(calculateWorkoutConsistency(recent, daily, now).currentStreak).toBe(7);
    expect(calculateWorkoutConsistency(recent, daily, now, all).currentStreak).toBe(22);
  });
});
