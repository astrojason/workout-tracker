"use client";

import { useEffect, useState } from "react";
import { pickTip, setTipPopupsDisabled, tipPopupsDisabled } from "@/lib/tips";

const SHOW_AFTER_MS = 1500;
const VISIBLE_MS = 9000;
const REPEAT_MS = 10 * 60 * 1000;

/**
 * A small hint toast that appears shortly after load, then every 10 minutes.
 * It dismisses itself, and popups can be turned off here or in Settings.
 */
export function TipToast() {
  const [tip, setTip] = useState<string | null>(null);

  useEffect(() => {
    if (tipPopupsDisabled()) return;
    let timer: ReturnType<typeof setTimeout>;
    const round = () => {
      if (tipPopupsDisabled()) return;
      setTip(pickTip());
      timer = setTimeout(round, REPEAT_MS);
    };
    timer = setTimeout(round, SHOW_AFTER_MS);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!tip) return;
    const hide = setTimeout(() => setTip(null), VISIBLE_MS);
    return () => clearTimeout(hide);
  }, [tip]);

  if (!tip) return null;

  return (
    <div
      role="status"
      data-testid="tip-toast"
      className="fixed right-4 top-20 z-50 w-72 overflow-hidden rounded-xl border border-gray-700 bg-gray-900 shadow-2xl animate-tip"
    >
      <div className="px-4 pt-3 pb-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-mono uppercase tracking-[0.2em] text-indigo-400">Tip</span>
          <button
            type="button"
            onClick={() => setTip(null)}
            aria-label="Dismiss tip"
            className="text-gray-500 hover:text-gray-200 transition-colors leading-none"
          >
            ×
          </button>
        </div>
        <p className="mt-1 text-sm text-gray-300 leading-snug">{tip}</p>
        <button
          type="button"
          onClick={() => {
            setTipPopupsDisabled(true);
            setTip(null);
          }}
          className="mt-2 text-[11px] text-gray-500 hover:text-gray-300 underline underline-offset-2"
        >
          Don&apos;t show tip popups
        </button>
      </div>
      <div className="h-0.5 bg-gray-700">
        <div
          className="h-full bg-indigo-500 origin-left animate-tip-bar"
          style={{ animationDuration: `${VISIBLE_MS}ms` }}
        />
      </div>
    </div>
  );
}
