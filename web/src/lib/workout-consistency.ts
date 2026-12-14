import type { WorkoutSessionDoc } from "./types";
import { CUSTOM_PROGRAM_ID } from "./custom-workout";

export interface ProgramSchedule {
  programId: string;
  week: number;
  days: string[];
}

export interface WorkoutConsistency {
  currentStreak: number;
  completedThisWeek: number;
  plannedThisWeek: number;
  // Set while one scheduled day has been missed and nothing done since: the streak survives
  // one miss but not two ("don't miss twice"). nextDueDate is the day that must not be missed.
  missedDate: Date | null;
  nextDueDate: Date | null;
}

function sessionDate(value: WorkoutSessionDoc["date"]): Date {
  if (value instanceof Date) return value;
  if (typeof (value as { toDate?: unknown }).toDate === "function") {
    return (value as { toDate: () => Date }).toDate();
  }
  return new Date(value as unknown as string);
}

function startOfLocalDay(value: Date): Date {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate());
}

function dateKey(value: Date): string {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function startOfWeek(now: Date): Date {
  const day = startOfLocalDay(now);
  const mondayOffset = day.getDay() === 0 ? -6 : 1 - day.getDay();
  day.setDate(day.getDate() + mondayOffset);
  return day;
}

function planKey(programId: string, week: number, day: string, date?: Date): string {
  const dailyDate = day === "Daily" && date ? `|${dateKey(date)}` : "";
  return `${programId}|${week}|${day}${dailyDate}`;
}

// `sessions` are recent sessions (this week's count); `streakSessions` reach back as far as the
// streak can (Home passes the training-days summary), defaulting to the same list.
export function calculateWorkoutConsistency(
  sessions: WorkoutSessionDoc[],
  schedules: ProgramSchedule[],
  now = new Date(),
  streakSessions: WorkoutSessionDoc[] = sessions,
): WorkoutConsistency {
  const completedSessions = sessions.filter((session) => session.completed);
  const streakCompleted = new Set(streakSessions.filter((s) => s.completed).map((s) => dateKey(sessionDate(s.date))));
  const skippedDates = new Set(streakSessions.filter((s) => s.skipped).map((s) => dateKey(sessionDate(s.date))));
  const streak = dontMissTwiceStreak(streakSessions, streakCompleted, skippedDates, scheduledWeekdays(schedules), now);

  const monday = startOfWeek(now);
  const nextMonday = new Date(monday);
  nextMonday.setDate(nextMonday.getDate() + 7);

  const plannedSlots = new Set<string>();
  for (const schedule of schedules) {
    for (const day of schedule.days) {
      if (day === "Daily") {
        for (let offset = 0; offset < 7; offset += 1) {
          const date = new Date(monday);
          date.setDate(monday.getDate() + offset);
          plannedSlots.add(planKey(schedule.programId, schedule.week, day, date));
        }
      } else {
        plannedSlots.add(planKey(schedule.programId, schedule.week, day));
      }
    }
  }

  const completedSlots = new Set<string>();
  for (const session of completedSessions) {
    const date = sessionDate(session.date);
    if (date < monday || date >= nextMonday) continue;
    if (session.programId === CUSTOM_PROGRAM_ID) {
      // A custom workout stands in for whatever each program scheduled on the day it was done.
      const weekday = WEEKDAYS[(date.getDay() + 6) % 7];
      for (const schedule of schedules) {
        if (schedule.days.includes(weekday)) completedSlots.add(planKey(schedule.programId, schedule.week, weekday));
      }
      continue;
    }
    const key = planKey(session.programId, session.week, session.dayOfWeek, date);
    if (plannedSlots.has(key)) completedSlots.add(key);
  }

  return {
    ...streak,
    completedThisWeek: completedSlots.size,
    plannedThisWeek: plannedSlots.size,
  };
}

// The weekdays (0 = Sunday … 6 = Saturday) any active program schedules. Only programs' current
// weeks are known, so their weekdays stand in for the schedule of past weeks too.
function scheduledWeekdays(schedules: ProgramSchedule[]): Set<number> {
  const days = new Set<number>();
  for (const schedule of schedules) {
    for (const day of schedule.days) {
      if (day === "Daily") [0, 1, 2, 3, 4, 5, 6].forEach((d) => days.add(d));
      const index = WEEKDAYS.indexOf(day);
      if (index !== -1) days.add((index + 1) % 7);
    }
  }
  return days;
}

// "Don't miss twice": walking back from today, every day with a completed workout adds one.
// A scheduled day without one is a miss (a deliberate skip too); one miss neither adds nor
// breaks, but two scheduled days missed in a row, with no workout between, end the streak.
// Unscheduled days without a workout don't count either way. Today isn't missed until it's
// over, unless it has been marked skipped.
function dontMissTwiceStreak(
  sessions: WorkoutSessionDoc[],
  completedDates: Set<string>,
  skippedDates: Set<string>,
  scheduled: Set<number>,
  now: Date,
): Pick<WorkoutConsistency, "currentStreak" | "missedDate" | "nextDueDate"> {
  const today = startOfLocalDay(now);
  const earliest = sessions.reduce((min, s) => {
    const d = startOfLocalDay(sessionDate(s.date));
    return d < min ? d : min;
  }, today);

  let currentStreak = 0;
  let missRun = 0;
  let missedDate: Date | null = null; // a miss with nothing done after it, so far
  let seenActivity = false; // a workout, or a second miss, more recent than the cursor
  for (const cursor = new Date(today); cursor >= earliest; cursor.setDate(cursor.getDate() - 1)) {
    const key = dateKey(cursor);
    const isToday = cursor.getTime() === today.getTime();
    if (completedDates.has(key)) {
      currentStreak += 1;
      missRun = 0;
      seenActivity = true;
      continue;
    }
    const missed = scheduled.has(cursor.getDay()) && (!isToday || skippedDates.has(key));
    if (!missed) continue;
    missRun += 1;
    if (missRun >= 2) {
      if (!seenActivity) return { currentStreak: 0, missedDate: null, nextDueDate: null };
      break;
    }
    if (!seenActivity && missedDate === null) missedDate = new Date(cursor);
  }

  if (!missedDate) return { currentStreak, missedDate: null, nextDueDate: null };
  // The next scheduled day from today on (today counts unless it's already been skipped).
  const nextDueDate = new Date(today);
  for (let i = 0; i < 7; i += 1) {
    if (scheduled.has(nextDueDate.getDay()) && !(i === 0 && skippedDates.has(dateKey(nextDueDate)))) break;
    nextDueDate.setDate(nextDueDate.getDate() + 1);
  }
  return { currentStreak, missedDate, nextDueDate };
}

function relativeDay(date: Date, now: Date): string {
  const today = startOfLocalDay(now);
  const days = Math.round((startOfLocalDay(date).getTime() - today.getTime()) / 86_400_000);
  if (days === 0) return "today";
  if (days === -1) return "yesterday";
  if (days === 1) return "tomorrow";
  return date.toLocaleDateString("en-US", { weekday: "long" });
}

// The Home nudge after one miss, e.g. "You missed yesterday. Don't miss twice: train today."
export function missWarning(consistency: Pick<WorkoutConsistency, "missedDate" | "nextDueDate">, now = new Date()): string | null {
  if (!consistency.missedDate) return null;
  const next = consistency.nextDueDate ? `: train ${relativeDay(consistency.nextDueDate, now)}` : "";
  return `You missed ${relativeDay(consistency.missedDate, now)}. Don't miss twice${next}.`;
}

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

// The local date of a session's scheduled day, within the Monday-to-Sunday week it was done
// in. Thursday's workout done on Saturday is still Thursday's, so the week grid checks off
// Thursday. A day that isn't a weekday name (e.g. "Daily") falls back to the date done.
function scheduledDate(done: Date, dayOfWeek: string): Date {
  const index = WEEKDAYS.indexOf(dayOfWeek);
  if (index === -1) return done;
  const monday = startOfLocalDay(done);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  monday.setDate(monday.getDate() + index);
  return monday;
}

// Local YYYY-MM-DD dates on which this program's week was completed (or deliberately
// skipped), keyed by the day each workout was scheduled for. Same rules as getCompletedDays/getSkippedDays in firestore.ts, but over the
// live session list, so Home's week grid can't lag behind the streak after a workout.
export function sessionDaysForWeek(
  sessions: WorkoutSessionDoc[],
  programId: string,
  week: number,
  kind: "completed" | "skipped",
  since?: Date,
): Set<string> {
  const days = new Set<string>();
  for (const s of sessions) {
    const isCustom = s.programId === CUSTOM_PROGRAM_ID && kind === "completed";
    if (!isCustom && (s.programId !== programId || s.week !== week || !s.dayOfWeek)) continue;
    if (kind === "completed" ? s.completed !== true : s.skipped !== true) continue;
    const date = sessionDate(s.date);
    if (since && date < since) continue;
    // A custom workout counts for the day it was done, whichever program scheduled it.
    days.add(dateKey(isCustom ? date : scheduledDate(date, s.dayOfWeek)));
  }
  return days;
}
