// Rest when moving on to the NEXT exercise. A different exercise usually needs no rest; one that
// works a muscle the last exercise just worked gets that exercise's rest. An explicit restAfter on
// the exercise wins: false skips the rest, a number is the rest whatever the muscles.
// Rest between an exercise's own sets is not decided here; it always follows restSeconds.

interface RestingExercise {
  definitionId?: string;
  restSeconds: number;
  restAfter?: false | number;
  muscleGroups: string[];
}

const norm = (groups: string[]) => new Set(groups.map((g) => g.trim().toLowerCase()).filter(Boolean));

export function sharesMuscleGroup(a: string[], b: string[]): boolean {
  const first = norm(a);
  return [...norm(b)].some((g) => first.has(g));
}

export function restBeforeNextExercise(current: RestingExercise, next: Pick<RestingExercise, "muscleGroups" | "definitionId">): number {
  if (current.restAfter === false) return 0;
  if (typeof current.restAfter === "number") return current.restAfter;
  // The same lift again (e.g. its last warm-up into the working sets) works the same muscles.
  const sameLift = current.definitionId !== undefined && current.definitionId === next.definitionId;
  return sameLift || sharesMuscleGroup(current.muscleGroups, next.muscleGroups) ? current.restSeconds : 0;
}
