import type { UserEquipmentConfig } from "./types";

type Plate = UserEquipmentConfig["plates"][number];

export type PlateSizeValidation = { ok: true; plate: Plate } | { ok: false; error: string };

// Validates the "add a plate size" form.
export function validatePlateSize(weightText: string, countText: string, plates: Plate[]): PlateSizeValidation {
  const weight = Number(weightText.trim());
  if (!/^\d*\.?\d{1,2}$/.test(weightText.trim()) || !(weight > 0) || weight > 100) {
    return { ok: false, error: "Enter a plate weight above 0 and up to 100 lb, with at most two decimals." };
  }
  if (plates.some((p) => p.weight === weight)) return { ok: false, error: `You already have a ${weight} lb size.` };
  const totalOwned = Number(countText.trim());
  if (!Number.isInteger(totalOwned) || totalOwned < 1 || totalOwned > 100) return { ok: false, error: "Enter how many you own, from 1 to 100." };
  return { ok: true, plate: { weight, totalOwned } };
}
