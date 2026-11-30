"use client";

import type { UserEquipmentConfig } from "@/lib/types";
import { BarbellSection } from "./BarbellSection";
import { PlatesSection } from "./PlatesSection";
import { PowerBlockSection } from "./PowerBlockSection";
import { KettlebellsSection } from "./KettlebellsSection";
import { BandsSection } from "./BandsSection";
import { LoopBandsSection } from "./LoopBandsSection";
import { FixedDumbbellsSection } from "./FixedDumbbellsSection";
import { GripperSection } from "./GripperSection";
import { AssistedPullupSection } from "./AssistedPullupSection";

// The editors for everything owned, editing a draft that's saved together (Settings → Equipment
// and the equipment sheet in a workout).
export function EquipmentSections({ config, onChange }: {
  config: UserEquipmentConfig;
  onChange: (updates: Partial<UserEquipmentConfig>) => void;
}) {
  return (
    <>
      <BarbellSection config={config} onChange={onChange} />
      <PlatesSection config={config} onChange={onChange} />
      <PowerBlockSection config={config} onChange={onChange} />
      <KettlebellsSection config={config} onChange={onChange} />
      <BandsSection config={config} onChange={onChange} />
      <LoopBandsSection config={config} onChange={onChange} />
      <FixedDumbbellsSection config={config} onChange={onChange} />
      <GripperSection config={config} onChange={onChange} />
      <AssistedPullupSection config={config} onChange={onChange} />
    </>
  );
}
