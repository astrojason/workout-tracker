import { describe, it, expect, beforeEach } from "vitest";
import { TIPS, pickTip, tipPopupsDisabled, setTipPopupsDisabled } from "../tips";

const KEY = "workout-tips-disabled";

beforeEach(() => {
  localStorage.removeItem(KEY);
});

describe("TIPS", () => {
  it("contains at least 8 tips", () => {
    expect(TIPS.length).toBeGreaterThanOrEqual(8);
  });
});

describe("pickTip", () => {
  it("returns a string", () => {
    expect(typeof pickTip()).toBe("string");
  });
});

describe("tipPopupsDisabled / setTipPopupsDisabled", () => {
  it("defaults to false", () => {
    expect(tipPopupsDisabled()).toBe(false);
  });

  it("stores and reads disabled state", () => {
    setTipPopupsDisabled(true);
    expect(tipPopupsDisabled()).toBe(true);
  });

  it("can be re-enabled", () => {
    setTipPopupsDisabled(true);
    setTipPopupsDisabled(false);
    expect(tipPopupsDisabled()).toBe(false);
  });
});
