import { describe, it, expect, vi } from "vitest";
import * as XLSX from "xlsx";
vi.mock("@/lib/firebase", () => ({ db: {} }));
vi.mock("firebase/firestore", () => ({ Timestamp: { now: () => ({}) } }));

import { workoutDocId, variantsForDay, variantLabel } from "../workout-variants";
import { parseXLSX } from "../xlsx-parser";
import type { Workout } from "../types";

const w = (dayOfWeek: string, variant?: string): Workout => ({
  id: `${dayOfWeek}-${variant ?? ""}`, programId: "p", programName: "P", week: 1, dayOfWeek, exercises: [],
  ...(variant ? { variant } : {}),
});

describe("workoutDocId", () => {
  it("keeps the legacy id when there is no variant", () => {
    expect(workoutDocId("p", 2, "Monday")).toBe("p_2_Monday");
  });
  it("adds the variant to the id", () => {
    expect(workoutDocId("p", 2, "Monday", "Home Gym")).toBe("p_2_Monday__Home Gym");
  });
});

describe("variantsForDay", () => {
  it("returns every workout for the day, in a stable order", () => {
    const all = [w("Monday", "Home"), w("Tuesday"), w("Monday", "Gym")];
    expect(variantsForDay(all, "Monday").map((x) => x.variant)).toEqual(["Gym", "Home"]);
  });
  it("returns an empty list for an unscheduled day", () => {
    expect(variantsForDay([w("Monday")], "Friday")).toEqual([]);
  });
});

describe("variantLabel", () => {
  it("falls back to the day name for an unnamed variant", () => {
    expect(variantLabel(w("Monday"))).toBe("Monday");
    expect(variantLabel(w("Monday", "Gym"))).toBe("Monday · Gym");
  });
});

function book(sheets: Record<string, Record<string, unknown>[]>): ArrayBuffer {
  const wb = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(sheets)) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), name);
  return XLSX.write(wb, { type: "array", bookType: "xlsx" });
}
const row = (extra: Record<string, unknown> = {}) => ({
  Week: 1, Phase: "main", Order: 1, Exercise: "Bench Press", "Equip Category": "Barbell", "Equip Type": "barbell_45",
  "Equip Detail": "", "Total Weight": 135, Sets: 3, "Rep Min": 8, "Rep Max": 10, "Rest (s)": 120, "Rest After": "",
  Progression: "add_5lb", Unilateral: false, "Last Set AMRAP": false, Notes: "", ...extra,
});

describe("xlsx import of variants", () => {
  it("reads 'Monday - Home Gym' sheets as a variant of Monday", () => {
    const { workouts } = parseXLSX(book({ Monday: [row()], "Monday - Home Gym": [row({ Exercise: "Push-up", "Equip Type": "bodyweight", "Total Weight": 0 })] }));
    const mondays = workouts.filter((x) => x.dayOfWeek === "Monday");
    expect(mondays.map((x) => x.variant ?? "").sort()).toEqual(["", "Home Gym"]);
  });
  it("reads a Variant column", () => {
    const { workouts } = parseXLSX(book({ Monday: [row({ Variant: "Gym" }), row({ Variant: "Home", Exercise: "Push-up", "Equip Type": "bodyweight", "Total Weight": 0 })] }));
    expect(workouts.map((x) => x.variant).sort()).toEqual(["Gym", "Home"]);
  });
});

import { validateVariantName, planVariantCopy } from "../workout-variants";

describe("validateVariantName", () => {
  it("accepts a fresh name", () => expect(validateVariantName("Home Gym", ["Gym"])).toBeNull());
  it("rejects blank", () => expect(validateVariantName("  ", [])).toMatch(/name/i));
  it("rejects a duplicate, ignoring case", () => expect(validateVariantName("gym", ["Gym"])).toMatch(/already/i));
  it("rejects characters that break ids", () => {
    expect(validateVariantName("a/b", [])).toMatch(/\//);
    expect(validateVariantName("a__b", [])).toMatch(/__/);
  });
});

describe("planVariantCopy", () => {
  it("copies every week's source workout for the day under the new name", () => {
    const all = [{ ...w("Monday", "Gym"), week: 1 }, { ...w("Monday", "Gym"), week: 2 }, w("Tuesday", "Gym")];
    const copies = planVariantCopy(all, "Monday", "Gym", "Home");
    expect(copies.map((c) => [c.week, c.dayOfWeek, c.variant])).toEqual([[1, "Monday", "Home"], [2, "Monday", "Home"]]);
  });
  it("treats an unnamed source as the day's default", () => {
    expect(planVariantCopy([w("Monday")], "Monday", undefined, "Home")).toHaveLength(1);
  });
});
