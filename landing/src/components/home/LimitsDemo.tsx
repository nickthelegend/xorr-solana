"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";

/**
 * The limits, acted out (a demo, labelled as one, with no amounts): when the card scrolls into view the daily-cap bar
 * fills, the run-time days light up, and then the kill switch flips off. The switch is real to touch: flip it back on
 * and off. In the app the same switch signs an SPL Revoke (README.md, "Stop everything in one tap").
 */
export function LimitsDemo() {
  const ref = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(false);
  const [on, setOn] = useState(true);
  const touched = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        setInView(true);
        io.disconnect();
      },
      { threshold: 0.35 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!inView) return;
    const t = setTimeout(() => {
      if (!touched.current) setOn(false);
    }, 2400);
    return () => clearTimeout(t);
  }, [inView]);

  const flip = () => {
    touched.current = true;
    setOn((v) => !v);
  };

  return (
    <div ref={ref} className="relative overflow-hidden rounded-[32px] bg-panel p-6 sm:p-8">
      <div aria-hidden className={`absolute -right-24 -top-24 size-72 rounded-full blur-3xl transition-opacity duration-700 ${on ? "bg-accent/25 opacity-100" : "bg-accent/10 opacity-60"}`} />
      <div className="relative flex items-center justify-between gap-3">
        <span className="flex items-center gap-3">
          <span className="relative grid size-14 shrink-0" aria-hidden>
            <Image
              src="/art/scenes/agent-thinking.webp"
              alt=""
              width={560}
              height={560}
              className={`[grid-area:1/1] size-14 transition-opacity duration-500 ${on ? "opacity-100" : "opacity-0"}`}
            />
            <Image
              src="/art/scenes/agent-paused.webp"
              alt=""
              width={560}
              height={560}
              className={`[grid-area:1/1] size-14 transition-opacity duration-500 ${on ? "opacity-0" : "opacity-100"}`}
            />
          </span>
          <span className="text-[17px] font-semibold tracking-[-0.02em] text-ink">Your agent&apos;s limits</span>
        </span>
        <span className="rounded-full bg-raise px-3 py-1 text-[12px] font-semibold text-ink/60">Demo</span>
      </div>

      <div className="relative mt-6 grid gap-5">
        <div>
          <div className="flex items-baseline justify-between text-[14px]">
            <span className="font-semibold text-ink">Daily cap</span>
            <span className="text-ink/45">you pick it</span>
          </div>
          <div className="mt-2.5 h-3 overflow-hidden rounded-full bg-black/60">
            <div
              className="h-full origin-left rounded-full bg-accent transition-transform duration-[1400ms] ease-[cubic-bezier(0.16,1,0.3,1)]"
              style={{ transform: `scaleX(${inView ? 0.64 : 0})` }}
            />
          </div>
          <p className="mt-1.5 text-[12.5px] text-ink/40">Spent today, out of the cap</p>
        </div>

        <div>
          <div className="flex items-baseline justify-between text-[14px]">
            <span className="font-semibold text-ink">Runs until</span>
            <span className="text-ink/45">the day you pick</span>
          </div>
          <div className="mt-2.5 flex gap-1.5" aria-hidden>
            {Array.from({ length: 7 }).map((_, i) => (
              <span
                key={i}
                className="h-3 flex-1 rounded-full bg-accent transition-opacity duration-500"
                style={{ opacity: inView && i < 4 ? 1 : 0.14, transitionDelay: `${400 + i * 120}ms` }}
              />
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 rounded-[18px] bg-black/45 p-3 pl-3.5">
          <span className="flex items-center gap-3">
            <Image src="/art/icons/wallet.png" alt="" width={120} height={120} className="size-9" />
            <span>
              <span className="block text-[14px] font-semibold text-ink">Its own wallet</span>
              <span className="block text-[12.5px] text-ink/45">Only the USDC you put in</span>
            </span>
          </span>
        </div>

        <div className="flex items-center justify-between gap-4 rounded-[18px] bg-black/45 p-3 pl-3.5">
          <span className="flex items-center gap-3">
            <Image src="/art/icons/shield.png" alt="" width={120} height={120} className="size-9" />
            <span aria-live="polite">
              <span className="block text-[14px] font-semibold text-ink">Kill switch</span>
              <span className="block text-[12.5px] text-ink/45">{on ? "Agent on. Tap to stop it." : "Stopped. Nothing can trade."}</span>
            </span>
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={on}
            aria-label="Agent running"
            onClick={flip}
            className={`relative h-9 w-16 shrink-0 rounded-full transition-colors duration-300 ${on ? "bg-accent" : "bg-raise"}`}
          >
            <span
              aria-hidden
              className="absolute left-1 top-1 size-7 rounded-full bg-white shadow-[0_2px_8px_rgba(0,0,0,0.4)] transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]"
              style={{ transform: `translateX(${on ? 28 : 0}px)` }}
            />
          </button>
        </div>
      </div>
      <p className="relative mt-4 text-[12px] text-ink/35">A demo. Nothing is signed on this page.</p>
    </div>
  );
}
