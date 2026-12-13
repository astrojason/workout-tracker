/** The buttons the Apple Watch app sends the phone (mobile/targets/watch). */
export const WATCH_COMMANDS = ["completeSet", "skipRest", "addRest"] as const;
export type WatchCommand = (typeof WATCH_COMMANDS)[number];

export function parseWatchCommand(message: unknown): WatchCommand {
  const command = (message as { command?: unknown } | null)?.command;
  if (typeof command !== "string") throw new Error(`Malformed watch message: ${JSON.stringify(message)}`);
  if (!(WATCH_COMMANDS as readonly string[]).includes(command)) throw new Error(`Unknown watch command: ${command}`);
  return command as WatchCommand;
}

/**
 * JS to run in the WebView to hand a watch command to the web app. When the web app has no
 * workout open (or hasn't loaded) it has no hook, and that is reported rather than dropped.
 */
export function commandScript(command: WatchCommand): string {
  return `(function () {
  if (window.__nativeCommand) { window.__nativeCommand(${JSON.stringify(command)}); return; }
  window.ReactNativeWebView.postMessage(JSON.stringify({ type: "webError", payload: "The watch sent ${command}, but the app is not ready for it. Open the workout on the phone." }));
})(); true;`;
}
