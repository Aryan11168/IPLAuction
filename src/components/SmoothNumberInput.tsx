"use client";

import { useEffect, useState } from "react";

interface SmoothNumberInputProps {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  allowDecimal?: boolean;
  onValueChange: (val: number) => void;
  className?: string;
  "aria-label"?: string;
  placeholder?: string;
}

/**
 * Allows free typing and backspacing (including temporary empty state)
 * without snapping to 0/min on every keystroke; commits clamped integer/float on blur.
 */
export function SmoothNumberInput({
  value,
  min,
  max,
  step,
  allowDecimal,
  onValueChange,
  className,
  "aria-label": ariaLabel,
  placeholder,
}: SmoothNumberInputProps) {
  const [draft, setDraft] = useState<string>(String(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(String(value));
    }
  }, [value, focused]);

  const clampVal = (n: number) => {
    let v = n;
    if (min !== undefined) v = Math.max(min, v);
    if (max !== undefined) v = Math.min(max, v);
    return v;
  };

  return (
    <input
      type="text"
      inputMode={allowDecimal || (step && step < 1) ? "decimal" : "numeric"}
      value={draft}
      placeholder={placeholder}
      aria-label={ariaLabel}
      className={className}
      onFocus={() => setFocused(true)}
      onChange={(e) => {
        const raw = e.target.value;
        // Allow empty string or valid numeric draft while typing
        if (raw === "" || /^-?\d*\.?\d*$/.test(raw)) {
          setDraft(raw);
          const parsed = Number(raw);
          if (raw !== "" && Number.isFinite(parsed)) {
            // Only emit live update when within valid bounds so typing "1" -> "15" stays smooth
            if (
              (min === undefined || parsed >= min) &&
              (max === undefined || parsed <= max)
            ) {
              onValueChange(parsed);
            }
          }
        }
      }}
      onBlur={() => {
        setFocused(false);
        const parsed = Number(draft);
        if (draft.trim() === "" || !Number.isFinite(parsed)) {
          setDraft(String(value));
          return;
        }
        const finalVal = clampVal(parsed);
        setDraft(String(finalVal));
        onValueChange(finalVal);
      }}
    />
  );
}
