import type { CompletedSet, PRResult } from "./types";
import { getPR, savePR } from "./firestore";
import { detectPRs } from "./pr-rules";

export { detectPRs, type PRRecordStore } from "./pr-rules";

export function checkForPRs(
  userId: string,
  exerciseName: string,
  newSets: CompletedSet[]
): Promise<PRResult[]> {
  return detectPRs({
    getPR: (name, type) => getPR(userId, name, type),
    savePR: (name, type, value) => savePR(userId, name, type, value),
  }, exerciseName, newSets);
}
