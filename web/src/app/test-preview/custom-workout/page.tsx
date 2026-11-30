"use client";

import { notFound } from "next/navigation";
import { CustomWorkout } from "@/components/workout/CustomWorkout";
import { WorkoutEquipmentSheet } from "@/components/workout/WorkoutEquipmentSheet";
import { DEFAULT_EQUIPMENT_CONFIG } from "@/lib/equipment-calculator";

export default function CustomWorkoutTestPage() {
  // Browser-test fixture only. Production builds expose no preview UI or data.
  if (process.env.NODE_ENV !== "development") notFound();

  return (
    <CustomWorkout
      exerciseNames={["Bench Press", "Deadlift", "Row"]}
      suggestWeight={(name) =>
        name.toLowerCase() === "bench press" ? { weight: 140, lastWeight: 135, lastReps: 8, daysAgo: 3 } : null
      }
      onFinish={async () => []}
      onClose={() => {}}
      renderEquipment={(close) => (
        <WorkoutEquipmentSheet
          config={DEFAULT_EQUIPMENT_CONFIG}
          machines={[]}
          onSaveConfig={async () => true}
          onSwitchEquipment={async () => false}
          onClose={close}
          machinesSlot={<p className="text-sm text-gray-400">No gym machines yet.</p>}
        />
      )}
      onScanPhoto={async () => {
        if (new URLSearchParams(window.location.search).get("fail") === "1") {
          throw new Error("OpenAI API error 529: overloaded");
        }
        return {
          name: "Seated Cable Row", equipmentType: "pulley", equipmentDetail: null, muscleGroups: ["back"],
          isUnilateral: false, isTimeBased: false, suggestedWeight: 80,
          reasoning: "Based on your Lat Pulldown at 90 lbs",
        };
      }}
    />
  );
}
