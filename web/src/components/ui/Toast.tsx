"use client";

import { useCallback, useEffect, useState } from "react";

// A success toast, bottom right, over the content; dismisses itself after 3 seconds.
export function useToast() {
  const [toasts, setToasts] = useState<{ id: number; message: string }[]>([]);
  const dismiss = useCallback((id: number) => setToasts((ts) => ts.filter((t) => t.id !== id)), []);
  const toast = useCallback((message: string) => setToasts((ts) => [...ts, { id: (ts.at(-1)?.id ?? 0) + 1, message }]), []);
  const toaster = (
    <div className="fixed bottom-24 right-4 z-50 flex flex-col items-end gap-2">
      {toasts.map((t) => <Toast key={t.id} {...t} onDismiss={dismiss} />)}
    </div>
  );
  return { toast, toaster };
}

function Toast({ id, message, onDismiss }: { id: number; message: string; onDismiss: (id: number) => void }) {
  useEffect(() => {
    const t = setTimeout(() => onDismiss(id), 3000);
    return () => clearTimeout(t);
  }, [id, onDismiss]);
  return (
    <div role="status" className="flex items-center gap-3 rounded-xl border border-green-800 bg-gray-900 px-4 py-3 text-sm text-green-400 shadow-lg">
      <span>{message}</span>
      <button type="button" aria-label="Dismiss" onClick={() => onDismiss(id)} className="text-gray-400 hover:text-white">&times;</button>
    </div>
  );
}
