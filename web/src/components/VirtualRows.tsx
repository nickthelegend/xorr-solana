"use client";
/**
 * A scroll container that mounts only the rows in view (plus a few either side), for fixed-height rows. Scrolling
 * re-renders this container only when the first visible row changes; the rows themselves are the caller's, and are
 * expected to be memoised so a poll that changes nothing draws nothing.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";

export function VirtualRows<T>({
  items,
  rowHeight,
  render,
  className,
  overscan = 6,
  label,
}: {
  items: readonly T[];
  rowHeight: number;
  render: (item: T, index: number) => ReactNode;
  className?: string;
  overscan?: number;
  label?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ first: 0, count: 16 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const first = Math.floor(el.scrollTop / rowHeight);
      const count = Math.ceil(el.clientHeight / rowHeight) + 1;
      setView((v) => (v.first === first && v.count === count ? v : { first, count }));
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    measure();
    el.addEventListener("scroll", onScroll, { passive: true });
    const ro = new ResizeObserver(onScroll);
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", onScroll);
      ro.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, [rowHeight]);
  const start = Math.max(0, view.first - overscan);
  const end = Math.min(items.length, view.first + view.count + overscan);
  return (
    <div ref={ref} className={className} role="rowgroup" aria-label={label}>
      <div style={{ height: items.length * rowHeight, position: "relative" }}>
        <div style={{ transform: `translateY(${start * rowHeight}px)` }}>
          {items.slice(start, end).map((item, i) => render(item, start + i))}
        </div>
      </div>
    </div>
  );
}
