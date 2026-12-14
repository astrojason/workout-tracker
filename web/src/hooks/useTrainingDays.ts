"use client";

import { useEffect, useRef, useState } from "react";
import { rebuildTrainingDays, subscribeToTrainingDays } from "@/lib/firestore";
import { trainingDaySessions, trainingDaysCheck, type TrainingDaysDoc } from "@/lib/training-days";
import type { WorkoutSessionDoc } from "@/lib/types";
import { useError } from "@/components/providers/ErrorProvider";

const DAY_MS = 24 * 60 * 60 * 1000;

// The user's whole training history as streak input, from the one-document training-days summary.
// Keeps the summary honest: rebuilds it when missing or outdated, and once per visit checks it
// against the recent sessions Home already has (`recentDays` of them), rebuilding on any mismatch.
// Returns null until the summary is usable (callers fall back to the recent sessions meanwhile).
export function useTrainingDays(
  userId: string | null, recent: WorkoutSessionDoc[], recentLoading: boolean, recentDays: number, recentLimit: number,
): WorkoutSessionDoc[] | null {
  const { showError } = useError();
  const [doc, setDoc] = useState<TrainingDaysDoc | null | undefined>(undefined);
  const checked = useRef(false);
  const rebuilding = useRef(false);

  useEffect(() => {
    if (!userId) return;
    setDoc(undefined);
    checked.current = false;
    return subscribeToTrainingDays(userId, setDoc, showError);
  }, [userId, showError]);

  useEffect(() => {
    if (!userId || checked.current || rebuilding.current) return;
    // When the recent load hit its cap, it covers only back to its oldest session.
    const oldest = recent.length >= recentLimit ? Math.min(...recent.map((s) => sessionMs(s))) : -Infinity;
    const since = new Date(Math.max(Date.now() - recentDays * DAY_MS, oldest));
    const action = trainingDaysCheck(doc, recent, recentLoading, since);
    if (action === "wait") return;
    checked.current = true;
    if (action === "ok") return;
    rebuilding.current = true;
    rebuildTrainingDays(userId)
      .catch(showError)
      .finally(() => { rebuilding.current = false; });
  }, [userId, doc, recent, recentLoading, recentDays, recentLimit, showError]);

  return doc ? trainingDaySessions(doc) : null;
}

function sessionMs(s: WorkoutSessionDoc): number {
  return s.date instanceof Date ? s.date.getTime() : s.date.toDate().getTime();
}
