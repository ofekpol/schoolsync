import { useEffect, useRef, useState } from "react";

/** Copies text; if the browser blocks it, selects the field so the teacher can copy by hand. */
export function useCopy<Field extends HTMLInputElement | HTMLTextAreaElement>(text: string) {
  const [result, setResult] = useState<"copied" | "copyFailed" | null>(null);
  const field = useRef<Field>(null);

  // In an effect: the field may only appear with the click that copies.
  useEffect(() => {
    if (result === "copyFailed") field.current?.select();
  }, [result]);

  async function copy() {
    setResult(null);
    try {
      await navigator.clipboard.writeText(text);
      setResult("copied");
      setTimeout(() => setResult((now) => (now === "copied" ? null : now)), 2000);
    } catch {
      setResult("copyFailed");
    }
  }

  return { result, field, copy };
}
