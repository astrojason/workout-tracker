"use client";

import { useEffect, useId, useState } from "react";
import { isNativeApp } from "@/lib/native-bridge";
import { useError } from "@/components/providers/ErrorProvider";
import {
  prepareRestNotifications, requestRestPermission, restNotificationsEnabled,
  setRestNotificationsEnabled, supportsRestNotifications,
} from "@/lib/rest-notifications";

// The rest-notifications switch, in Settings (the rest screen no longer carries it).
// The choice is kept on this device; turning it on asks for notification permission.
export function RestNotificationSetting({ className = "", labelClassName = "" }: { className?: string; labelClassName?: string }) {
  const { showError } = useError();
  const labelId = useId();
  const [supported, setSupported] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission>("default");
  const [status, setStatus] = useState<"idle" | "busy" | "on" | "off">("idle");

  useEffect(() => {
    function refresh() {
      const available = supportsRestNotifications();
      setSupported(available);
      if (available && isNativeApp()) {
        setEnabled(restNotificationsEnabled());
      } else if (available) {
        setPermission(Notification.permission);
        setEnabled(restNotificationsEnabled() && Notification.permission === "granted");
      }
    }
    refresh();
    window.addEventListener("focus", refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);

  async function toggle() {
    setStatus("busy");
    try {
      if (enabled) {
        setRestNotificationsEnabled(false);
        setEnabled(false);
        setStatus("off");
        return;
      }
      // Request directly from the click, before awaiting service worker setup.
      const result = await requestRestPermission();
      setPermission(result);
      if (result !== "granted") { setStatus("idle"); return; }
      if (!isNativeApp()) await prepareRestNotifications();
      setRestNotificationsEnabled(true);
      setEnabled(true);
      setStatus("on");
    } catch (error) {
      setStatus("idle");
      showError(error);
    }
  }

  const available = supported && permission !== "denied";
  const note = !supported
    ? "Not available here. On iPhone or iPad, add this app to your Home Screen and open it there."
    : permission === "denied"
      ? "Blocked. Allow notifications for this site in your browser settings."
      : status === "busy" ? (enabled ? "Turning off…" : "Turning on…")
      : status === "on" ? "✓ Rest notifications on"
      : status === "off" ? "Rest notifications off"
      : "Alerts you when a rest ends.";

  return (
    <div className={`flex items-center justify-between gap-4 ${className}`}>
      <div>
        <div id={labelId} className={labelClassName}>Rest notifications</div>
        <p role="status" className={`text-xs ${status === "on" ? "text-green-400" : "text-gray-400"}`}>{note}</p>
      </div>
      {available && (
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-labelledby={labelId}
          aria-busy={status === "busy"}
          disabled={status === "busy"}
          onClick={toggle}
          className={`relative w-12 h-7 shrink-0 rounded-full transition disabled:opacity-60 ${enabled ? "bg-indigo-600" : "bg-gray-700"}`}
        >
          <span className={`absolute left-0 top-1 h-5 w-5 rounded-full bg-white transition-transform ${enabled ? "translate-x-6" : "translate-x-1"}`} />
        </button>
      )}
    </div>
  );
}
