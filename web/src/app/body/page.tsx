"use client";

import { useState } from "react";
import { useAuth } from "@/components/providers/AuthProvider";
import { useBodyMeasurements } from "@/hooks/useBodyMeasurements";
import { BodyReport } from "@/components/body/BodyReport";

// Body measurements: trends, logging and editing check-ins, history.
export default function BodyPage() {
  const { user } = useAuth();
  const body = useBodyMeasurements(user?.uid ?? null);
  const [now] = useState(() => new Date());

  if (!user) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <p className="text-gray-400">Sign in to view body measurements.</p>
      </div>
    );
  }

  if (body.loading) {
    return (
      <div role="status" className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-500" aria-hidden="true" />
      </div>
    );
  }

  return (
    <div className="max-w-[1360px] mx-auto p-4 lg:p-8">
      <BodyReport entries={body.entries} onSave={body.save} onUpdate={body.update} onDelete={body.remove} now={now} />
    </div>
  );
}
