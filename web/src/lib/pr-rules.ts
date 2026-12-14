import type { CompletedSet, PRResult } from "./types";
import { estimate1RM } from "./one-rep-max";

// Where PR records are read and written: Firestore via the browser SDK in the app, or the
// REST client in the MCP server (lib/mcp/workout-store.ts). The rules below are shared.
export interface PRRecordStore {
  getPR(exerciseName: string, recordType: PRResult["type"]): Promise<number | null>;
  savePR(exerciseName: string, recordType: PRResult["type"], value: number): Promise<void>;
}

export async function detectPRs(
  store: PRRecordStore,
  exerciseName: string,
  newSets: CompletedSet[]
): Promise<PRResult[]> {
  const prs: PRResult[] = [];
  // Time-based sets log seconds in actualReps, so weight x "reps" means nothing here.
  const weightedSets = newSets.filter((s) => s.actualWeight > 0 && s.completed && !s.isTimeBased);
  if (weightedSets.length === 0) return prs;

  // 1. Max weight PR
  const maxWeight = Math.max(...weightedSets.map((s) => s.actualWeight));
  const prevWeight = await store.getPR(exerciseName, "weight");
  if (prevWeight === null || maxWeight > prevWeight) {
    prs.push({
      exerciseName,
      type: "weight",
      value: maxWeight,
      previousBest: prevWeight,
    });
    await store.savePR(exerciseName, "weight", maxWeight);
  }

  // 2. Estimated 1RM (Epley formula)
  const best1RM = Math.max(
    0,
    ...weightedSets.map((s) => estimate1RM(s.actualWeight, s.actualReps) ?? 0)
  );
  if (best1RM > 0) {
    const prev1RM = await store.getPR(exerciseName, "estimated1RM");
    if (prev1RM === null || best1RM > prev1RM) {
      prs.push({
        exerciseName,
        type: "estimated1RM",
        value: best1RM,
        previousBest: prev1RM,
      });
      await store.savePR(exerciseName, "estimated1RM", best1RM);
    }
  }

  // 3. Volume PR (total weight x reps)
  const totalVolume = weightedSets.reduce(
    (sum, s) => sum + s.actualWeight * s.actualReps, 0
  );
  if (totalVolume > 0) {
    const prevVolume = await store.getPR(exerciseName, "volume");
    if (prevVolume === null || totalVolume > prevVolume) {
      prs.push({
        exerciseName,
        type: "volume",
        value: totalVolume,
        previousBest: prevVolume,
      });
      await store.savePR(exerciseName, "volume", totalVolume);
    }
  }

  return prs;
}
