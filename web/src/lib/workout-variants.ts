import type { Workout } from "./types";

// A program day can hold several workouts (e.g. "Gym" and "Home Gym"). A workout with no
// variant is the day's only/default one and keeps the id it always had.
export function workoutDocId(programId: string, week: number, day: string, variant?: string): string {
  const base = `${programId}_${week}_${day}`;
  return variant ? `${base}__${variant}` : base;
}

// Every workout scheduled for a day, ordered by variant name so the picker is stable.
export function variantsForDay(workouts: Workout[], day: string): Workout[] {
  return workouts
    .filter((w) => w.dayOfWeek === day)
    .sort((a, b) => (a.variant ?? "").localeCompare(b.variant ?? ""));
}

export function variantLabel(w: Pick<Workout, "dayOfWeek" | "variant">): string {
  return w.variant ? `${w.dayOfWeek} · ${w.variant}` : w.dayOfWeek;
}

// Why a variant name can't be used, or null when it can. `existing` are the day's other names.
export function validateVariantName(name: string, existing: string[]): string | null {
  const trimmed = name.trim();
  if (!trimmed) return "Enter a name for the workout.";
  if (trimmed.includes("/")) return "The name can't contain \"/\".";
  if (trimmed.includes("__")) return "The name can't contain \"__\".";
  if (existing.some((e) => e.toLowerCase() === trimmed.toLowerCase())) return `A "${trimmed}" workout already exists for this day.`;
  return null;
}

// The workouts to write to add a variant to a day: a copy of the source variant for every week
// that has one. A fresh id is not needed; the id is derived from the variant when saved.
export function planVariantCopy(all: Workout[], day: string, sourceVariant: string | undefined, newName: string): Workout[] {
  return all
    .filter((w) => w.dayOfWeek === day && (w.variant ?? undefined) === sourceVariant)
    .map((w) => ({ ...w, variant: newName.trim(), id: workoutDocId(w.programId, w.week, w.dayOfWeek, newName.trim()) }));
}
