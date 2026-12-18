"use client";

import { useEffect, useState, type InputHTMLAttributes } from "react";

const FULL = /^([01]\d|2[0-3]):[0-5]\d$/;
const two = (n: number) => String(n).padStart(2, "0");

/** Reads what was typed ("8", "830", "8:5", "14.00") as a 24-hour "HH:MM", or null. */
export function parseTime24(raw: string): string | null {
  const text = raw.trim();
  let hours: string;
  let minutes: string;
  const parts = text.split(/[:.\s]/);
  if (parts.length === 2) [hours, minutes] = parts;
  else if (/^\d{1,2}$/.test(text)) [hours, minutes] = [text, "0"];
  else if (/^\d{3,4}$/.test(text)) [hours, minutes] = [text.slice(0, -2), text.slice(-2)];
  else return null;
  if (!/^\d{1,2}$/.test(hours) || !/^\d{1,2}$/.test(minutes)) return null;
  const h = Number(hours);
  const m = Number(minutes);
  return h < 24 && m < 60 ? `${two(h)}:${two(m)}` : null;
}

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type"> & {
  value: string;
  onChange: (value: string) => void;
};

/**
 * A time field that is always 24-hour ("14:00"), whatever the browser's locale.
 * A native `type="time"` shows AM/PM on English systems.
 */
export function TimeField24({ value, onChange, onBlur, ...rest }: Props) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);

  return (
    <input
      {...rest}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      maxLength={5}
      placeholder="08:00"
      dir="ltr"
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        if (FULL.test(e.target.value)) onChange(e.target.value);
      }}
      onBlur={(e) => {
        const parsed = parseTime24(text);
        if (parsed) {
          setText(parsed);
          if (parsed !== value) onChange(parsed);
        } else setText(value);
        onBlur?.(e);
      }}
    />
  );
}
