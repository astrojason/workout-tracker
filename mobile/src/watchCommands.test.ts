import { describe, expect, it } from "vitest";
import { commandScript, parseWatchCommand } from "./watchCommands";

describe("parseWatchCommand", () => {
  it("accepts the watch's three buttons", () => {
    for (const command of ["completeSet", "skipRest", "addRest"]) {
      expect(parseWatchCommand({ command })).toBe(command);
    }
  });

  it("throws on anything else, so a bad message is reported instead of ignored", () => {
    expect(() => parseWatchCommand({ command: "deleteEverything" })).toThrow(/Unknown watch command: deleteEverything/);
    expect(() => parseWatchCommand({})).toThrow(/Malformed watch message/);
    expect(() => parseWatchCommand({ command: 3 })).toThrow(/Malformed watch message/);
  });
});

describe("commandScript", () => {
  it("calls the web app's command hook", () => {
    expect(commandScript("skipRest")).toContain('window.__nativeCommand("skipRest")');
  });

  it("reports an error to the app when the web app isn't ready to take commands", () => {
    const script = commandScript("completeSet");
    expect(script).toContain("webError");
    expect(script).toMatch(/not ready/i);
  });
});
