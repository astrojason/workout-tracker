"use client";

import { useState } from "react";
import { ConfirmDeleteModal } from "@/components/ui/ConfirmDeleteModal";

const BUBBLE = "M5 4h14a2 2 0 012 2v9a2 2 0 01-2 2h-7l-5 4v-4H5a2 2 0 01-2-2V6a2 2 0 012-2z";

// A set's note: an icon that says whether there is one, opening a dialog to read or change it.
// "Done" only edits the session's draft; "Save changes" is what stores it, as for every other field.
export function SetNoteButton({ label, note, disabled, onChange }: {
  label: string; // the set, e.g. "Back Squat set 1"
  note: string;
  disabled: boolean;
  onChange: (note: string) => void;
}) {
  const [text, setText] = useState<string | null>(null); // null while closed
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const has = note.trim() !== "";

  const close = () => { setText(null); setConfirmDiscard(false); };
  const cancel = () => { if (text === note) close(); else setConfirmDiscard(true); };
  const done = () => { onChange(text!); close(); };

  return (
    <>
      <button
        type="button"
        disabled={disabled}
        aria-label={`${has ? "Edit" : "Add"} note, ${label}`}
        title={has ? note : "Add note"}
        onClick={() => setText(note)}
        className={`p-1.5 rounded-lg hover:bg-gray-800 disabled:opacity-40 ${has ? "text-indigo-400 hover:text-indigo-300" : "text-gray-500 hover:text-gray-300"}`}
      >
        <svg data-icon={has ? "note" : "note-empty"} className="w-4 h-4" fill={has ? "currentColor" : "none"} stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={BUBBLE} />
          {/* lines on a filled bubble when there's a note, a plus in an empty one when there isn't */}
          {has
            ? <path stroke="#111827" strokeLinecap="round" strokeWidth={2} d="M7.5 9h9M7.5 12.5h6" />
            : <path strokeLinecap="round" strokeWidth={2} d="M12 7.5v6M9 10.5h6" />}
        </svg>
      </button>
      {text !== null && (
        <div className="fixed inset-0 bg-black/70 z-50 flex items-end sm:items-center justify-center text-left whitespace-normal" onKeyDown={(e) => { if (e.key === "Escape") cancel(); }}>
          <div role="dialog" aria-modal="true" aria-label="Note" className="bg-gray-900 rounded-t-2xl sm:rounded-2xl w-full max-w-md p-6 border border-gray-800">
            <h3 className="text-lg font-bold text-white">Note</h3>
            <p className="text-sm text-gray-400 mb-3">{label}</p>
            <textarea
              aria-label={`Note text, ${label}`}
              autoFocus
              rows={4}
              value={text}
              placeholder="How did it feel?"
              // A note is one line everywhere it's shown and copied, so Enter finishes it.
              onChange={(e) => setText(e.target.value.replace(/\n/g, " "))}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); done(); } }}
              className="w-full rounded-xl border border-gray-700 bg-gray-800 px-3 py-2 text-base text-white outline-none focus:border-indigo-500"
            />
            <div className="flex gap-3 mt-4">
              <button type="button" onClick={cancel} className="flex-1 py-3 rounded-xl bg-gray-800 hover:bg-gray-700 text-white font-semibold transition">Cancel</button>
              <button type="button" onClick={done} className="flex-1 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold transition">Done</button>
            </div>
          </div>
        </div>
      )}
      {confirmDiscard && (
        <ConfirmDeleteModal title="Discard note" message={`Throw away what you typed for ${label}?`} confirmLabel="Discard" cancelLabel="Keep editing" onCancel={() => setConfirmDiscard(false)} onConfirm={close} />
      )}
    </>
  );
}
