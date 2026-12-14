import { notFound } from "next/navigation";
import { ConsistencyCard } from "@/components/home/ConsistencyCard";

export default async function ConsistencyTestPage({ searchParams }: { searchParams: Promise<{ missed?: string }> }) {
  // Browser-test fixture only. Production builds expose no preview UI or data.
  if (process.env.NODE_ENV !== "development") notFound();
  const { missed } = await searchParams;

  return (
    <main className="mx-auto max-w-lg p-4">
      <ConsistencyCard
        currentStreak={3}
        completedThisWeek={3}
        plannedThisWeek={4}
        warning={missed ? "You missed yesterday. Don't miss twice: train today." : null}
      />
    </main>
  );
}
