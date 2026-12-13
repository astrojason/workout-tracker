import { useEffect, useRef } from "react";
import { useError } from "@/components/providers/ErrorProvider";
import { isNativeApp } from "@/lib/native-bridge";

export const WATCH_ADD_REST_SECONDS = 30;

export interface WatchActions {
  completeSetAsPlanned: () => void;
  skipRest: () => void;
  extendRest: (seconds: number) => void;
}

// Runs one command sent from the Apple Watch. Throws for anything it can't do, so the caller shows it.
export function runWatchCommand(command: string, actions: WatchActions): void {
  switch (command) {
    case "completeSet": return actions.completeSetAsPlanned();
    case "skipRest": return actions.skipRest();
    case "addRest": return actions.extendRest(WATCH_ADD_REST_SECONDS);
    default: throw new Error(`Unknown watch command: ${command}`);
  }
}

/**
 * Inside the iOS app, receives the Apple Watch's buttons: the app forwards each one by calling
 * window.__nativeCommand(name) in the WebView. A command that can't run (resting, an AMRAP set,
 * no weight yet, an unknown name) is shown on the phone with showError. When a command works, the
 * workout state it changes is mirrored back to the watch as usual.
 */
export function useNativeCommands(actions: WatchActions) {
  const { showError } = useError();
  const actionsRef = useRef(actions);
  actionsRef.current = actions;

  useEffect(() => {
    if (!isNativeApp()) return;
    const w = window as unknown as { __nativeCommand?: (command: string) => void };
    w.__nativeCommand = (command) => {
      try {
        runWatchCommand(command, actionsRef.current);
      } catch (error) {
        showError(error);
      }
    };
    return () => { delete w.__nativeCommand; };
  }, [showError]);
}
