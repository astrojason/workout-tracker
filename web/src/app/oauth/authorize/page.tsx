import { Suspense } from "react";
import { AuthorizeConsent } from "@/components/oauth/AuthorizeConsent";

export const metadata = { title: "Connect · Workout Tracker" };

export default function AuthorizePage() {
  return (
    <Suspense fallback={<main className="flex items-center justify-center min-h-screen text-gray-400">Loading…</main>}>
      <AuthorizeConsent />
    </Suspense>
  );
}
