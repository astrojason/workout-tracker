const POPUPS_DISABLED_KEY = "workout-tips-disabled";

export interface Tip {
  text: string;
  keys: string[];
}

export const TIPS: Tip[] = [
  { text: "Log a set by tapping the + button on any exercise in a workout.", keys: [] },
  { text: "Rest timer starts automatically after each set — tap to override.", keys: [] },
  { text: "Long-press an exercise to swap it for another in the same muscle group.", keys: [] },
  { text: "Create a custom program to plan your training week.", keys: [] },
  { text: "Ask the AI coach for form tips or workout modification ideas.", keys: [] },
  { text: "The History tab shows your previous sets for every exercise.", keys: [] },
  { text: "Warm-up sets don't count toward your working-set total.", keys: [] },
  { text: "Track body measurements in the Body tab.", keys: [] },
  { text: "Scan your home gym equipment for automatic weight suggestions.", keys: [] },
  { text: "The Streak card shows how many consecutive weeks you've trained.", keys: [] },
  { text: "Exercise notes let you jot cues or reminders for next session.", keys: [] },
  { text: "The Body tab tracks weight, body fat, and other measurements over time.", keys: [] },
];

export function pickTip(random: () => number = Math.random): string {
  const idx = Math.min(TIPS.length - 1, Math.floor(random() * TIPS.length));
  return TIPS[idx].text;
}

export function tipPopupsDisabled(): boolean {
  try {
    return localStorage.getItem(POPUPS_DISABLED_KEY) === "1";
  } catch {
    // localStorage unavailable — treat as enabled
    return false;
  }
}

export function setTipPopupsDisabled(disabled: boolean): void {
  try {
    localStorage.setItem(POPUPS_DISABLED_KEY, disabled ? "1" : "0");
  } catch {
    // localStorage unavailable — preference won't persist
  }
}
