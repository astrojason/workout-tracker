import { useState } from "react";

// A number field that keeps what you typed as text. A controlled <input type="number"> bound to a
// number turns an emptied field into 0 and shows it, so the next digit lands after it ("05").
// Here the field can be empty while you type; `value` is the number it parses to (0 when empty
// or invalid) and `setValue` writes a number back, e.g. from a +/- button.
export function useNumberInput(initial: number, { integer = false }: { integer?: boolean } = {}) {
  const [text, setText] = useState(String(initial));
  const parsed = integer ? parseInt(text, 10) : parseFloat(text);
  const value = Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
  return { text, value, setText, setValue: (n: number) => setText(String(n)) };
}
