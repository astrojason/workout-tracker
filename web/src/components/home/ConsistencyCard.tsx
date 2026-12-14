interface ConsistencyCardProps {
  currentStreak: number;
  completedThisWeek: number;
  plannedThisWeek: number;
  warning?: string | null; // "don't miss twice" nudge after one missed day (see missWarning)
}

export function ConsistencyCard({
  currentStreak,
  completedThisWeek,
  plannedThisWeek,
  warning,
}: ConsistencyCardProps) {
  const progress = plannedThisWeek === 0
    ? 0
    : Math.min(100, Math.round((completedThisWeek / plannedThisWeek) * 100));

  return (
    <section className="desk-flat mb-6 lg:mb-0 rounded-2xl border border-gray-800 bg-gray-900 p-5">
      <h2 className="text-sm font-bold uppercase tracking-wider text-gray-400">
        Workout consistency
      </h2>
      <div className="mt-3 flex items-end justify-between gap-4">
        <div>
          <p className="text-2xl font-bold text-orange-300">
            {currentStreak} day streak
          </p>
          <p className="mt-1 text-sm text-gray-400">
            {plannedThisWeek === 0
              ? "No sessions planned this week"
              : `This week: ${completedThisWeek}/${plannedThisWeek} planned sessions`}
          </p>
        </div>
        <span className="text-3xl" aria-hidden="true">&#x1F525;</span>
      </div>
      {warning && <MissWarning text={warning} />}
      {plannedThisWeek > 0 && (
        <div
          role="progressbar"
          aria-label="Weekly workout progress"
          aria-valuemin={0}
          aria-valuemax={plannedThisWeek}
          aria-valuenow={completedThisWeek}
          className="mt-4 h-2 overflow-hidden rounded-full bg-gray-800"
        >
          <div
            className="h-full rounded-full bg-green-500 transition-[width]"
            style={{ width: `${progress}%` }}
          />
        </div>
      )}
    </section>
  );
}

export function MissWarning({ text }: { text: string }) {
  return (
    <p role="status" className="mt-3 rounded-lg border border-amber-700/60 bg-amber-950/40 px-3 py-2 text-sm text-amber-200">
      {text}
    </p>
  );
}
