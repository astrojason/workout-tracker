import { describe, expect, it } from "vitest";
import { DEFAULT_EQUIPMENT_CONFIG, getPowerBlockInstructions, nearestPowerBlock, powerBlockWeights } from "../equipment-calculator";

// The PowerBlock can't be set to 22.5 lb, so it's never offered or suggested.
describe("PowerBlock settings without entered weights", () => {
  it("leaves out 22.5 lb", () => {
    const weights = powerBlockWeights(DEFAULT_EQUIPMENT_CONFIG);
    expect(weights).not.toContain(22.5);
    expect(weights).toEqual([5, 7.5, 10, 12.5, 15, 17.5, 20, 25, 27.5, 30, 32.5, 35, 37.5, 40, 42.5, 45, 47.5, 50]);
  });
  it("snaps 22.5 to a real setting and rounds down to 20 for progression", () => {
    expect(nearestPowerBlock(22.5, DEFAULT_EQUIPMENT_CONFIG)).toBe(25);
    expect(nearestPowerBlock(22.5, DEFAULT_EQUIPMENT_CONFIG, true)).toBe(20);
  });
  it("has no selector instructions for 22.5 lb", () => {
    expect(getPowerBlockInstructions(22.5).label).toBe("—");
  });
});
