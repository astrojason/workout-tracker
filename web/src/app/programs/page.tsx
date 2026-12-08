"use client";

import { useAuth } from "@/components/providers/AuthProvider";
import { DesktopPrograms } from "@/components/library/DesktopLibrary";

export default function ProgramsPage() {
  const { user } = useAuth();

  if (!user) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <p className="text-gray-400">Sign in to view programs.</p>
      </div>
    );
  }

  return (
    <div className="max-w-[1360px] mx-auto p-4 lg:p-8">
      <DesktopPrograms userId={user.uid} />
    </div>
  );
}
