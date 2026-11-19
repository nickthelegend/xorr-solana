"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";

type Phase = "running" | "signing" | "stopped";

/**
 * A demo of the one-tap stop, clearly labelled as one: nothing is signed or sent from this page. In the app the same
 * tap signs an SPL Revoke on every account that names the bot (README.md, "Stop everything in one tap").
 */
export function KillSwitchDemo() {
  const [phase, setPhase] = useState<Phase>("running");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const stop = () => {
    setPhase("signing");
    timer.current = setTimeout(() => setPhase("stopped"), 900);
  };

  const running = phase === "running";
  return (
    <div className="relative overflow-hidden rounded-[32px] bg-panel p-6 sm:p-8">
      <div aria-hidden className={`absolute -right-20 -top-20 size-64 rounded-full blur-3xl transition-colors duration-700 ${running ? "bg-accent/20" : "bg-white/[0.04]"}`} />
      <div className="relative flex items-start justify-between gap-4">
        <div>
          <p className="text-[13px] font-semibold uppercase tracking-[0.14em] text-ink/45">Try the stop</p>
          <p className="mt-1 text-[12.5px] text-ink/40">A demo. Nothing is signed from this page.</p>
        </div>
        <span
          className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-[13px] font-semibold ${
            running ? "bg-accent/15 text-accent" : "bg-raise text-ink/70"
          }`}
          aria-live="polite"
        >
          <span aria-hidden className={`size-2 rounded-full ${running ? "animate-pulse-dot bg-accent" : "bg-ink/40"}`} />
          {phase === "running" ? "Agent running" : phase === "signing" ? "Signing Revoke…" : "Stopped"}
        </span>
      </div>

      <div className="relative mt-6 flex flex-col items-center text-center">
        <Image
          src="/art/scenes/kill-switch.webp"
          alt=""
          width={720}
          height={720}
          sizes="200px"
          className={`w-[180px] transition-[filter,opacity] duration-700 ${running ? "" : "opacity-60 grayscale-[0.6]"}`}
        />
        {phase !== "stopped" ? (
          <button
            type="button"
            onClick={stop}
            disabled={phase === "signing"}
            className="mt-4 inline-flex h-14 w-full max-w-[280px] items-center justify-center gap-2 rounded-full bg-accent text-[16px] font-semibold text-accent-ink transition-[background-color,transform] duration-150 hover:bg-accent-hover active:scale-[0.97] disabled:opacity-80"
          >
            {phase === "signing" ? (
              <span aria-hidden className="size-4 animate-spin rounded-full border-2 border-accent-ink/30 border-t-accent-ink" />
            ) : (
              <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" aria-hidden>
                <path d="M12 3v9" />
                <path d="M6.4 6.6a8 8 0 1 0 11.2 0" />
              </svg>
            )}
            {phase === "signing" ? "Signing" : "Stop everything"}
          </button>
        ) : (
          <div className="mt-4 w-full max-w-[320px]">
            <p className="text-[17px] font-semibold text-ink">Nothing can trade.</p>
            <p className="mt-1 text-[13.5px] leading-relaxed text-ink/55">
              In the app this tap signs an SPL Revoke on every account that names the bot, agent wallets and stop-losses
              included, and it works with XORR&apos;s servers down.
            </p>
            <button
              type="button"
              onClick={() => setPhase("running")}
              className="mt-4 inline-flex h-11 items-center justify-center rounded-full bg-raise px-5 text-[14px] font-semibold text-ink transition-colors hover:bg-raise-hover"
            >
              Resume the demo
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
