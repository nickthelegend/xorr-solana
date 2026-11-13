"use client";

import { motion, useReducedMotion, useScroll, useTransform } from "motion/react";
import { useRef, type ReactNode } from "react";
import { BlurWords } from "@/components/motion/BlurWords";
import { LoopVideo } from "@/components/motion/LoopVideo";
import { Reveal } from "@/components/motion/Reveal";
import { Icon } from "@/components/ui/Icon";
import { XorrMark } from "@/components/XorrMark";
import { AppLink } from "@/components/AppLink";
import { Nav } from "@/components/sections/Nav";

const EASE = [0.16, 1, 0.3, 1] as const;

/** Specks of light over the art, as the reference scatters them around its coins. */
const SPECKS = [
  { left: "12%", top: "20%", size: 3, delay: "0s" },
  { left: "23%", top: "58%", size: 2, delay: "1.2s" },
  { left: "38%", top: "12%", size: 2, delay: "2.1s" },
  { left: "61%", top: "16%", size: 3, delay: "0.6s" },
  { left: "74%", top: "54%", size: 2, delay: "1.8s" },
  { left: "86%", top: "26%", size: 3, delay: "2.7s" },
  { left: "93%", top: "62%", size: 2, delay: "0.9s" },
];

export function Hero() {
  const ref = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const artY = useTransform(scrollYProgress, [0, 1], ["0%", reduce ? "0%" : "20%"]);
  const artScale = useTransform(scrollYProgress, [0, 1], [1, reduce ? 1 : 1.12]);
  const copyY = useTransform(scrollYProgress, [0, 1], ["0%", reduce ? "0%" : "-35%"]);
  const copyOpacity = useTransform(scrollYProgress, [0, 0.55], [1, 0]);

  return (
    // The art is sized to its frame and the words start below its coins, so the headline never sits on them: `--art-h`
    // is the art's height, the spacer after the nav keeps the copy clear of the coins (the bottom 30% of the frame is
    // the faded road), and the section grows rather than overlap when a window is short.
    <section
      id="top"
      ref={ref}
      className="relative isolate flex min-h-[max(760px,100svh)] flex-col items-center overflow-hidden [--art-h:clamp(260px,42svh,360px)] md:[--art-h:clamp(380px,60svh,600px)]"
    >
      <div
        aria-hidden
        className="absolute inset-0 -z-10 bg-[radial-gradient(85%_60%_at_50%_-8%,rgba(47,91,255,0.5)_0%,rgba(28,52,180,0.2)_42%,transparent_72%),radial-gradient(40%_36%_at_90%_10%,rgba(183,166,255,0.13),transparent_70%)]"
      />

      {/*
        Below md the art fills the width and is cropped from the sides; from md up it keeps the film's own 16:9 at the
        art's height, centred, its edges dissolving into the page, so the coins are shown whole instead of being blown up
        under the words.
      */}
      <motion.div
        aria-hidden
        style={{ y: artY, scale: artScale }}
        className="absolute inset-x-0 top-0 h-[var(--art-h)] md:left-1/2 md:right-auto md:w-[min(100vw,calc(var(--art-h)*16/9))] md:-translate-x-1/2"
      >
        <motion.div
          initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 1.08, filter: "blur(28px)" }}
          animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
          transition={{ duration: 1.8, ease: EASE }}
          className="relative h-full w-full [mask-image:linear-gradient(180deg,#000_0%,#000_62%,transparent_99%),radial-gradient(85%_80%_at_50%_40%,#000_55%,transparent_100%)] [mask-composite:intersect] [-webkit-mask-composite:source-in] md:[mask-image:linear-gradient(180deg,#000_0%,#000_62%,transparent_99%),linear-gradient(90deg,transparent_0%,#000_12%,#000_90%,transparent_100%)]"
        >
          <div className="absolute inset-0 animate-float-slow motion-reduce:animate-none">
            {/* The ChatGPT still, animated by Gemini. Its poster is the film's own first frame, so nothing jumps when it starts. */}
            <LoopVideo
              preload="auto"
              poster="/media/hero-poster.webp"
              className="h-full w-full object-cover object-[32%_50%] md:object-center"
              sources={[
                { src: "/media/hero.webm", type: "video/webm" },
                { src: "/media/hero.mp4", type: "video/mp4" },
              ]}
            />
          </div>
        </motion.div>
      </motion.div>

      <div aria-hidden className="noise absolute inset-0" />

      {SPECKS.map((s) => (
        <span
          key={s.left}
          aria-hidden
          className="absolute animate-twinkle rounded-full bg-ink motion-reduce:animate-none"
          style={{ left: s.left, top: s.top, width: s.size, height: s.size, animationDelay: s.delay }}
        />
      ))}

      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.9, ease: EASE, delay: 0.15 }}
        className="relative z-20 flex w-full justify-center"
      >
        <Nav />
      </motion.div>

      {/* Holds the copy below the coins, which end at about 70% of the frame; the nav above is about 68px. */}
      <div aria-hidden className="h-[calc(var(--art-h)*0.66-68px)] w-full shrink-0" />

      <Chip className="left-[7%] top-[60%]" delay={1.5}>
        <Icon name="wave" className="size-4" />
      </Chip>
      <Chip className="right-[8%] top-[46%]" delay={1.7}>
        <XorrMark dot={false} className="w-4" />
      </Chip>

      <motion.div
        style={{ y: copyY, opacity: copyOpacity }}
        className="relative z-10 mt-auto flex w-full flex-col items-center px-5 pb-[max(40px,6vh)] pt-4 text-center sm:px-6"
      >
        {/* A soft dark pool under the words, so the headline reads over the coins at every window shape. */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-[88%] bg-[radial-gradient(58%_52%_at_50%_58%,rgba(4,5,8,0.72),rgba(4,5,8,0.4)_48%,transparent_78%)]"
        />
        <Reveal immediate delay={0.35} className="mb-5 flex flex-wrap items-center justify-center gap-2">
          <span className="inline-flex items-center gap-2 rounded-full border border-lime/30 bg-black/55 py-1 pl-1 pr-3.5 text-[12.5px] text-ink/90 backdrop-blur-md">
            <span className="rounded-full bg-[linear-gradient(135deg,#e6ff94,#c8f53c)] px-2 py-0.5 text-[11px] font-semibold text-[#0c1003]">Winner</span>
            Stocklana hackathon
          </span>
          <a
            href="#beta"
            className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-black/55 py-1 pl-1 pr-3.5 text-[12.5px] text-ink/90 backdrop-blur-md transition-colors duration-200 hover:border-white/25 hover:text-ink"
          >
            <span className="rounded-full bg-cobalt px-2 py-0.5 text-[11px] font-semibold text-white">Beta</span>
            Invite only, for now
          </a>
        </Reveal>
        {/* Two lines from md up, at a size that leaves the art its room; it wraps freely on a phone. */}
        <h1 className="max-w-[1100px] text-balance [text-shadow:0_2px_28px_rgba(0,0,0,0.6)] font-display text-[clamp(2.25rem,4.6vw,4.4rem)] font-medium leading-[1.04] tracking-[-0.045em] text-ink md:text-pretty">
          <BlurWords immediate delay={0.55} text={"Stocks, perps, predictions\nand memes. One Solana app."} />
        </h1>
        <Reveal immediate delay={1.1}>
          <p className="mx-auto mt-5 max-w-xl text-pretty text-[15.5px] leading-relaxed text-ink/65 md:text-[17px]">
            Trade from a wallet only you control, copy calls from your crew, and ask an agent about any market. You sign
            every trade.
          </p>
        </Reveal>
        <Reveal immediate delay={1.3} className="mt-8 flex w-full max-w-md flex-col items-stretch gap-3 sm:max-w-none sm:flex-row sm:justify-center">
          <AppLink
            missingLabel="Web app: setup required"
            className="group inline-flex h-[52px] items-center justify-center gap-2 rounded-full bg-ink px-7 text-[15px] font-medium text-[#07080a] shadow-[0_20px_50px_-20px_rgba(47,91,255,0.9)] transition-[background-color,transform] duration-150 ease-out hover:bg-white active:scale-[0.97]"
          >
            Open web app
            <Icon name="arrowUpRight" className="size-4 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" strokeWidth={2} />
          </AppLink>
          <a
            href="#beta"
            className="inline-flex h-[52px] items-center justify-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-7 text-[15px] font-medium text-ink backdrop-blur-md transition-[background-color,border-color,transform] duration-150 ease-out hover:border-white/25 hover:bg-white/[0.1] active:scale-[0.97]"
          >
            <Icon name="ticket" className="size-4" />
            Join the beta
          </a>
        </Reveal>
        <Reveal immediate delay={1.6} className="mt-3 flex items-center gap-5 text-[13px] text-ink/55">
          <a href="#watch" className="inline-flex min-h-11 items-center gap-1.5 transition-colors duration-200 hover:text-ink">
            <Icon name="play" className="size-3" strokeWidth={0} fill="currentColor" />
            Watch the film
          </a>
          <span aria-hidden className="h-3 w-px bg-white/15" />
          <a href="#faq" className="inline-flex min-h-11 items-center transition-colors duration-200 hover:text-ink">
            How the beta works
          </a>
        </Reveal>
      </motion.div>
    </section>
  );
}

/** A small glass disc floating beside the art, like the reference's contactless and logo badges. */
function Chip({ className, delay, children }: { className: string; delay: number; children: ReactNode }) {
  return (
    <motion.span
      aria-hidden
      initial={{ opacity: 0, scale: 0.6 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ delay, duration: 0.9, ease: EASE }}
      className={`absolute z-10 hidden md:block ${className}`}
    >
      <span className="grid size-11 animate-float place-items-center rounded-full border border-white/10 bg-white/[0.06] text-ink/80 shadow-[0_10px_30px_-10px_rgba(0,0,0,0.8),inset_0_1px_0_rgba(255,255,255,0.12)] backdrop-blur-md motion-reduce:animate-none">
        {children}
      </span>
    </motion.span>
  );
}
