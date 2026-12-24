import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { notifyRestComplete, restCompleteBody, setRestNotificationsEnabled } from "../rest-notifications";

const showNotification = vi.fn().mockResolvedValue(undefined);

beforeEach(() => {
  const storage = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
  });
  showNotification.mockClear();
  vi.stubGlobal("isSecureContext", true);
  vi.stubGlobal("Notification", { permission: "granted" });
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: {
      register: vi.fn().mockResolvedValue({}),
      ready: Promise.resolve({ showNotification }),
    },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, "serviceWorker");
});

describe("rest notifications", () => {
  it("does not notify without explicit opt-in", async () => {
    await notifyRestComplete(() => true);
    expect(showNotification).not.toHaveBeenCalled();
  });

  it("shows a rest completion notification when enabled", async () => {
    setRestNotificationsEnabled(true);
    await notifyRestComplete(() => true);
    expect(showNotification).toHaveBeenCalledWith("Rest complete", expect.objectContaining({ tag: "workout-rest-complete" }));
  });

  it("does not deliver after rest is cancelled during registration", async () => {
    setRestNotificationsEnabled(true);
    let current = true;
    const pending = notifyRestComplete(() => current);
    current = false;
    await pending;
    expect(showNotification).not.toHaveBeenCalled();
  });

  it("respects revoked permission and disabled preferences", async () => {
    setRestNotificationsEnabled(true);
    vi.stubGlobal("Notification", { permission: "denied" });
    await notifyRestComplete(() => true);
    expect(showNotification).not.toHaveBeenCalled();
    vi.stubGlobal("Notification", { permission: "granted" });
    const pending = notifyRestComplete(() => true);
    setRestNotificationsEnabled(false);
    await pending;
    expect(showNotification).not.toHaveBeenCalled();
  });
});

describe("restCompleteBody", () => {
  it("names the next set with its weight and reps", () => {
    expect(restCompleteBody({ label: "Next Set", detail: "Bench - Set 2 of 3", weight: 135, reps: "8–10 reps", warmup: false }))
      .toBe("Next Set: Bench - Set 2 of 3\n135 lb · 8–10 reps");
  });
  it("leaves out the weight when there's no load", () => {
    expect(restCompleteBody({ label: "Up Next", detail: "Plank - Set 1 of 3", weight: 0, reps: "45s", warmup: false }))
      .toBe("Up Next: Plank - Set 1 of 3\n45s");
  });
});
