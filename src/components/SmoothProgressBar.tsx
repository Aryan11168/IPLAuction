"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/format";

interface SmoothProgressBarProps {
  /** Authoritative server timestamp (ms) when countdown ends */
  deadlineAt: number | null;
  /** Total duration of this countdown phase in seconds */
  totalSeconds: number;
  /** Frozen remaining ms when paused */
  remainingMsOnPause?: number | null;
  paused?: boolean;
  /** Danger color when urgent (final call or <= 3s) */
  danger?: boolean;
  className?: string;
}

/**
 * 60fps requestAnimationFrame countdown bar that animates CSS transform scaleX
 * directly on the DOM node — ZERO React re-renders per frame!
 */
export function SmoothProgressBar({
  deadlineAt,
  totalSeconds,
  remainingMsOnPause = null,
  paused = false,
  danger = false,
  className,
}: SmoothProgressBarProps) {
  const barRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = barRef.current;
    if (!el) return;
    const totalMs = Math.max(1000, totalSeconds * 1000);

    if (paused) {
      const frac =
        remainingMsOnPause !== null
          ? Math.max(0, Math.min(1, remainingMsOnPause / totalMs))
          : 0;
      el.style.transform = `scaleX(${frac})`;
      el.classList.toggle("bg-amber-400", true);
      el.classList.toggle("bg-[#C6F432]", false);
      el.classList.toggle("bg-rose-500", false);
      return;
    }

    if (!deadlineAt) {
      el.style.transform = "scaleX(0)";
      return;
    }

    let rafId = 0;
    const tick = () => {
      const left = Math.max(0, deadlineAt - Date.now());
      const frac = Math.max(0, Math.min(1, left / totalMs));
      el.style.transform = `scaleX(${frac})`;
      const isUrgent = danger || left <= 3000;
      el.classList.toggle("bg-rose-500", isUrgent);
      el.classList.toggle("bg-[#C6F432]", !isUrgent);
      el.classList.toggle("bg-amber-400", false);
      if (left > 0) {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [deadlineAt, totalSeconds, remainingMsOnPause, paused, danger]);

  return (
    <div className={cn("h-1.5 bg-white/10 overflow-hidden", className)}>
      <div
        ref={barRef}
        className="h-full w-full origin-left bg-[#C6F432] will-change-transform"
        style={{ transform: "scaleX(1)" }}
      />
    </div>
  );
}
