"use client";

import { useState } from "react";
import { useError } from "@/components/providers/ErrorProvider";
import { ConfirmDeleteModal } from "@/components/ui/ConfirmDeleteModal";
import type { SetGroup } from "@/lib/set-groups";

// Confirms removing one logged exercise from a session, and runs it.
export function DeleteExerciseModal({ group, onDelete, onDeleted, onClose }: {
  group: SetGroup;
  onDelete: (setIds: string[]) => Promise<void>;
  onDeleted: (message: string) => void;
  onClose: () => void;
}) {
  const { showError } = useError();
  const [deleting, setDeleting] = useState(false);
  const count = group.sets.length;

  async function run() {
    setDeleting(true);
    try {
      await onDelete(group.sets.map((s) => s.id));
      onDeleted(`Deleted ${group.name}`);
    } catch (err) {
      showError(err);
    }
    onClose();
  }

  return (
    <ConfirmDeleteModal
      title="Delete exercise"
      message={`Delete ${group.name} and its ${count} logged set${count === 1 ? "" : "s"} from this workout? The rest of the workout is kept, and any weight change this exercise made is undone. This cannot be undone.`}
      isConfirming={deleting}
      onCancel={() => { if (!deleting) onClose(); }}
      onConfirm={run}
    />
  );
}
