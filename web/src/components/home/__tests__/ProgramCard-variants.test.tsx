import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { ProgramCard } from "../ProgramCard";
import type { Program, Workout } from "@/lib/types";

const program: Program = { id: "p", name: "Test Program", totalWeeks: 4, createdAt: new Date() };
const mk = (variant?: string): Workout => ({
  id: `w-${variant ?? "x"}`, programId: "p", programName: "Test Program", week: 1, dayOfWeek: "Monday", exercises: [],
  ...(variant ? { variant } : {}),
});

function setup(variants: Workout[]) {
  const onStartWorkout = vi.fn().mockReturnValue(true);
  render(
    <ProgramCard
      program={program} week={1} todaysWorkout={variants[0]} availableDays={["Monday"]}
      completedDays={new Set()} onStartWorkout={onStartWorkout} onSelectDay={vi.fn().mockReturnValue(true)}
      variantsForDay={() => variants}
    />,
  );
  return onStartWorkout;
}

describe("starting a day with variants", () => {
  it("starts straight away when the day has one workout", async () => {
    const start = setup([mk()]);
    await act(async () => { fireEvent.click(screen.getByText("Start Monday")); await new Promise((r) => setTimeout(r, 5)); });
    expect(start).toHaveBeenCalledWith(expect.objectContaining({ id: "w-x" }));
  });

  it("asks which variant when the day has two, then starts the chosen one", async () => {
    const start = setup([mk("Gym"), mk("Home Gym")]);
    fireEvent.click(screen.getByText("Start Monday"));
    expect(start).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: /choose a monday workout/i })).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByText("Home Gym")); await new Promise((r) => setTimeout(r, 5)); });
    expect(start).toHaveBeenCalledWith(expect.objectContaining({ variant: "Home Gym" }));
  });

  it("cancel closes the picker without starting", () => {
    const start = setup([mk("Gym"), mk("Home Gym")]);
    fireEvent.click(screen.getByText("Start Monday"));
    fireEvent.click(screen.getByText("Cancel"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(start).not.toHaveBeenCalled();
  });
});
