import { notFound } from "next/navigation";
import { WorkoutEquipmentPreview } from "./WorkoutEquipmentPreview";

export default function WorkoutEquipmentTestPage() {
  // Browser-test fixture only. Production builds expose no preview UI or data.
  if (process.env.NODE_ENV !== "development") notFound();
  return <WorkoutEquipmentPreview />;
}
