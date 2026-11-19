"use client";

import { useEffect, useRef } from "react";

const fmt = (n: number) => n.toLocaleString("en-US");

/**
 * A live number that counts up the first time it arrives and ticks to each new value after. Only the text changes;
 * with reduced motion it shows the value at once.
 */
export function CountUp({ value, className }: { value: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const start = shown.current;
    const end = value;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || start === end) {
      el.textContent = fmt(end);
      shown.current = end;
      return;
    }
    const duration = start === 0 ? 1400 : 700;
    const t0 = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / duration);
      const eased = 1 - Math.pow(1 - k, 3);
      el.textContent = fmt(Math.round(start + (end - start) * eased));
      if (k < 1) raf = requestAnimationFrame(step);
      else shown.current = end;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);

  return (
    <span ref={ref} className={className} aria-label={fmt(value)}>
      0
    </span>
  );
}
