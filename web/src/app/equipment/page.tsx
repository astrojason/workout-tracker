"use client";

import { useAuth } from "@/components/providers/AuthProvider";
import { DesktopEquipment } from "@/components/equipment/DesktopEquipment";

export default function EquipmentRoute() {
  const { user } = useAuth();

  if (!user) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <p className="text-gray-400">Sign in to manage equipment.</p>
      </div>
    );
  }

  return (
    <div className="max-w-[1360px] mx-auto p-4 lg:p-8">
      <DesktopEquipment userId={user.uid} />
    </div>
  );
}
