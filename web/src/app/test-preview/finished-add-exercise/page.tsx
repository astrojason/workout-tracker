import { notFound } from "next/navigation";
import { FinishedAddExercisePreview } from "./FinishedAddExercisePreview";

export default function FinishedAddExerciseTestPage() {
  // Browser-test fixture only. Production builds expose no preview UI or data.
  if (process.env.NODE_ENV !== "development") notFound();
  return <FinishedAddExercisePreview />;
}
