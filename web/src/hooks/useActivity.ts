"use client";

import { useEffect, useState } from "react";
import { subscribeToActivity } from "@/lib/firestore";
import { useError } from "@/components/providers/ErrorProvider";

// All-time local dates with a completed workout (for the streak). Empty until loaded.
export function useActivity(userId: string | null): string[] {
  const { showError } = useError();
  const [completedDates, setCompletedDates] = useState<string[]>([]);

  useEffect(() => {
    if (!userId) return;
    return subscribeToActivity(userId, setCompletedDates, showError);
  }, [userId, showError]);

  return completedDates;
}
