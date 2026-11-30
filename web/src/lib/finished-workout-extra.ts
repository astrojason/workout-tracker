import type {
  CompletedSet, ExerciseDefinition, ProgramExerciseWeight, ProgressionChange, ResolvedExercise, UserEquipmentConfig,
} from "./types";
import { computeNextWeight, type ProgressionResult } from "./progression-service";
import { getAllWorkoutsForProgram, getSession, setSessionProgressionChanges, updateProgramExerciseWeight } from "./firestore";

// An exercise added on the "Workout complete" screen (after the session is saved). Its sets are
// appended to the session like a forgotten exercise in History (addExerciseAfterTheFact); on top
// of that, when the exercise is part of this program its program weight progresses the same way
// a planned one would, and the change is recorded on the session so deleting it undoes it.

// The next weight, from the last set's rating. An added exercise has no planned weight or rep
// target, so the weight actually used is the starting point and the reps done are the target.
// Null when nothing would change.
export function addedExerciseProgression(
  definition: ExerciseDefinition,
  sets: CompletedSet[],
  start: ProgramExerciseWeight,
  config?: UserEquipmentConfig,
): ProgressionResult | null {
  const done = [...sets].filter((s) => s.completed).sort((a, b) => a.setNumber - b.setNumber);
  if (done.length === 0) return null;
  const finalSet = done[done.length - 1];
  const reps = done.map((s) => s.actualReps);
  const { id, createdAt: _c, updatedAt: _u, progressedDetail: _p, ...fields } = definition;
  const exercise: ResolvedExercise = {
    ...fields,
    id: `added-${id}`,
    definitionId: id,
    order: finalSet.exerciseOrder,
    phase: "main",
    sets: done.length,
    repMin: Math.min(...reps),
    repMax: { type: "count", value: Math.max(...reps) },
    restSeconds: 0,
    notes: null,
    currentWeight: finalSet.actualWeight > 0 ? finalSet.actualWeight : start.currentWeight,
    hardStreak: start.hardStreak,
    equipmentDetail: start.equipmentDetail ?? definition.equipmentDetail,
  };
  const result = computeNextWeight(exercise, finalSet, config);
  if (result.currentWeight === start.currentWeight && result.hardStreak === start.hardStreak && result.equipmentDetail === undefined) return null;
  return result;
}

// Progresses the program weight of an added exercise that's in the program. Returns the change
// recorded on the session, or null when the exercise isn't in the program or nothing changed.
// `definition` carries this program's weight (scopeDefinitions).
export async function progressAddedExercise(userId: string, { sessionId, programId, definition, sets, config }: {
  sessionId: string;
  programId: string;
  definition: ExerciseDefinition;
  sets: CompletedSet[];
  config?: UserEquipmentConfig;
}): Promise<ProgressionChange | null> {
  const workouts = await getAllWorkoutsForProgram(userId, programId);
  if (!workouts.some((w) => w.exercises.some((e) => e.definitionId === definition.id))) return null;

  // An exercise already progressed earlier in this workout carries on from where that left it.
  const session = await getSession(userId, sessionId);
  if (!session) throw new Error("The saved workout couldn't be found, so its weight wasn't progressed.");
  const changes = session.progressionChanges ?? [];
  const earlier = changes.find((c) => c.definitionId === definition.id);
  const start: ProgramExerciseWeight = earlier?.after ?? {
    currentWeight: definition.currentWeight,
    hardStreak: definition.hardStreak,
    ...(definition.progressedDetail ? { equipmentDetail: definition.progressedDetail } : {}),
  };

  const result = addedExerciseProgression(definition, sets, start, config);
  if (!result) return null;
  await updateProgramExerciseWeight(userId, programId, definition.id, result.currentWeight, result.hardStreak, result.equipmentDetail);
  const band = result.equipmentDetail ?? start.equipmentDetail;
  const change: ProgressionChange = {
    definitionId: definition.id,
    before: earlier?.before ?? start,
    after: { currentWeight: result.currentWeight, hardStreak: result.hardStreak, ...(band ? { equipmentDetail: band } : {}) },
  };
  await setSessionProgressionChanges(userId, sessionId, [...changes.filter((c) => c.definitionId !== definition.id), change]);
  return change;
}
