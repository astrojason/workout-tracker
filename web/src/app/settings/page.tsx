"use client";

import { useAuth } from "@/components/providers/AuthProvider";
import { usePrograms } from "@/hooks/usePrograms";
import { DesktopSettings } from "@/components/settings/DesktopSettings";

export default function SettingsPage() {
  const { user, signOut } = useAuth();
  const { settings, updateUserSettings } = usePrograms(user?.uid ?? null);

  if (!user) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <p className="text-gray-400">Sign in to access settings.</p>
      </div>
    );
  }

  return (
    <div className="p-4 lg:p-8">
      <DesktopSettings
        defaultRestSeconds={settings.defaultRestSeconds}
        soundEnabled={settings.soundEnabled}
        email={user.email ?? user.displayName ?? null}
        onUpdate={updateUserSettings}
        onSignOut={signOut}
      />
    </div>
  );
}
