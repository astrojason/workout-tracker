import { describe, it, expect } from "vitest";
import { calculateBarbell, calculateLandmine, DEFAULT_EQUIPMENT_CONFIG } from "../equipment-calculator";
import { plateLoads } from "../equipment-items";
import { validatePlateSize } from "../plate-sizes";
import type { UserEquipmentConfig } from "../types";

const own = (...plates: [number, number][]): UserEquipmentConfig => ({
  ...DEFAULT_EQUIPMENT_CONFIG, plates: plates.map(([weight, totalOwned]) => ({ weight, totalOwned })),
});

describe("any plate size", () => {
  it("owns two 0.25 lb plates by default", () => {
    expect(DEFAULT_EQUIPMENT_CONFIG.plates.find((p) => p.weight === 0.25)?.totalOwned).toBe(2);
  });

  it("loads sizes that aren't multiples of 0.25 lb", () => {
    const metric = own([2.76, 4], [1.1, 2]);
    expect(calculateLandmine(3.86, 0, metric).achievedWeight).toBeCloseTo(3.86);
    expect(calculateLandmine(3.8, 0, metric).achievedWeight).toBeCloseTo(2.76);
    expect(calculateBarbell(52.72, 45, metric).achievedWeight).toBeCloseTo(52.72);
    expect(plateLoads(0, 1, metric)).toEqual([0, 1.1, 2.2, 2.76, 3.86, 4.96, 5.52, 6.62, 7.72, 8.28, 9.38, 10.48, 11.04, 12.14, 13.24]);
  });

  it("finds a load a heaviest-first pick would miss", () => {
    // 30 per side: a 25 leaves 5 with no 5, but three 10s make it.
    const config = own([25, 2], [10, 6]);
    expect(calculateBarbell(105, 45, config).perSide).toEqual([{ plate: 10, count: 3 }]);
  });

  it("checks a new size", () => {
    const plates = [{ weight: 5, totalOwned: 2 }];
    expect(validatePlateSize("1.25", "4", plates)).toEqual({ ok: true, plate: { weight: 1.25, totalOwned: 4 } });
    for (const [w, n] of [["", "2"], ["0", "2"], ["-1", "2"], ["abc", "2"], ["1.255", "2"], ["5", "2"], ["1", "0"], ["1", "1.5"]]) {
      expect(validatePlateSize(w, n, plates).ok, `${w} × ${n}`).toBe(false);
    }
  });
});
