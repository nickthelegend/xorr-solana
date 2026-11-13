"use client";

import Image from "next/image";
import { motion, useReducedMotion, useScroll, useTransform } from "motion/react";
import { useRef } from "react";
import { AppLink } from "@/components/AppLink";
import { BlurWords } from "@/components/motion/BlurWords";
import { Reveal } from "@/components/motion/Reveal";
import { Badge } from "@/components/ui/Badge";
import { Icon } from "@/components/ui/Icon";
import { Waitlist } from "@/components/waitlist/Waitlist";
import { XorrMark } from "@/components/XorrMark";

/*
 * The two honest ways in, matching the app's gate (app/beta.tsx, src/beta/BetaGuard.tsx): with a code, sign in to the
 * web app and enter it when asked, or at /beta; without one, join this site's waitlist (src/app/api/waitlist).
 * The launch batch of 321 codes is server/scripts/beta-codes.ts's `--count 321 --label "launch 321"`.
 */
const WITH_CODE = [
  { title: "Open the web app", body: "On a desktop or a phone, in any modern browser." },
  { title: "Sign in", body: "With email, Google, X, GitHub or a Solana wallet." },
  { title: "Enter your code", body: "The app asks for it right after sign-in. Codes look like ABCDE-FGHJK." },
];

/** The closing ask: one card for people with a code, one for people without. Coins drift in from the edges. */
export function JoinBeta() {
  const ref = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end end"] });
  const leftY = useTransform(scrollYProgress, [0, 1], [reduce ? 0 : 180, 0]);
  const leftRotate = useTransform(scrollYProgress, [0, 1], [reduce ? 0 : -24, 0]);
  const rightY = useTransform(scrollYProgress, [0, 1], [reduce ? 0 : 260, 0]);
  const rightRotate = useTransform(scrollYProgress, [0, 1], [reduce ? 0 : 30, 0]);

  return (
    <section id="beta" ref={ref} className="relative scroll-mt-6 overflow-hidden px-4 pb-8 pt-28 sm:px-8 md:pt-36">
      <motion.div
        aria-hidden
        style={{ y: leftY, rotate: leftRotate }}
        // `lighten` drops the art's near-black ground into the sheet, so no rectangle shows around the coin.
        className="pointer-events-none absolute -left-[7%] top-[6%] hidden w-[min(24vw,320px)] mix-blend-lighten md:block"
      >
        <div className="animate-float-slow motion-reduce:animate-none">
          <Image
            src="/media/coin-x.webp"
            alt=""
            width={720}
            height={720}
            sizes="24vw"
            className="h-auto w-full [mask-image:radial-gradient(closest-side,#000_70%,transparent)]"
          />
        </div>
      </motion.div>
      <motion.div
        aria-hidden
        style={{ y: rightY, rotate: rightRotate }}
        className="pointer-events-none absolute -right-[5%] top-[2%] hidden w-[min(18vw,240px)] mix-blend-lighten md:block"
      >
        <div className="animate-float motion-reduce:animate-none">
          <Image
            src="/media/coin-cobalt.webp"
            alt=""
            width={520}
            height={520}
            sizes="18vw"
            className="h-auto w-full [mask-image:radial-gradient(closest-side,#000_70%,transparent)]"
          />
        </div>
      </motion.div>

      <div className="relative z-10 mx-auto flex max-w-3xl flex-col items-center text-center">
        <Reveal>
          <div className="grid size-[72px] place-items-center rounded-[22px] bg-[linear-gradient(150deg,#e6ff94_0%,#c8f53c_42%,#0dd87e_100%)] shadow-[0_24px_60px_-12px_rgba(13,216,126,0.5),inset_0_1px_0_rgba(255,255,255,0.65),inset_0_-4px_12px_rgba(0,60,30,0.25)]">
            <XorrMark dot={false} className="w-10 text-[#06110b]" title="XORR" />
          </div>
        </Reveal>
        <Reveal delay={0.1} className="mt-8">
          <Badge icon="ticket">Closed beta</Badge>
        </Reveal>
        <h2 className="mt-6 text-balance font-display text-[clamp(2.25rem,4.8vw,4rem)] font-medium leading-[1.04] tracking-[-0.04em]">
          <BlurWords text="Join the beta" />
        </h2>
        <Reveal delay={0.35}>
          <p className="mt-4 max-w-lg text-pretty text-[15px] leading-relaxed text-ink/60">
            XORR opens with a first batch of 321 invite codes, and every member gets a few more to share. Two ways in:
          </p>
        </Reveal>
      </div>

      <div className="relative z-10 mx-auto mt-12 grid max-w-5xl gap-4 lg:grid-cols-2">
        <Reveal className="flex flex-col rounded-[28px] border border-white/10 bg-[linear-gradient(160deg,rgba(22,26,44,0.92),rgba(8,9,14,0.92))] p-6 shadow-[0_30px_80px_-40px_rgba(47,91,255,0.8),inset_0_1px_0_rgba(255,255,255,0.08)] backdrop-blur-xl sm:p-8">
          <p className="text-[12px] font-medium uppercase tracking-[0.14em] text-lime">I have an invite code</p>
          <h3 className="mt-3 font-display text-[clamp(1.4rem,2.4vw,1.8rem)] font-medium leading-[1.15] tracking-[-0.025em]">
            Sign in and enter it
          </h3>
          <ol className="mt-6 space-y-4">
            {WITH_CODE.map((step, i) => (
              <li key={step.title} className="flex gap-4">
                <span className="grid size-8 shrink-0 place-items-center rounded-full border border-white/15 bg-white/[0.06] font-display text-[13px] tabular-nums text-ink">
                  {i + 1}
                </span>
                <span className="min-w-0 pt-1">
                  <span className="block text-[15px] font-medium text-ink">{step.title}</span>
                  <span className="mt-0.5 block text-[14px] leading-relaxed text-ink/55">{step.body}</span>
                </span>
              </li>
            ))}
          </ol>
          <div className="mt-auto flex flex-col gap-2 pt-8">
            <AppLink
              missingLabel="Web app: setup required"
              className="group inline-flex h-[52px] w-full items-center justify-center gap-2 rounded-full bg-ink px-6 text-[15px] font-medium text-[#07080a] transition-[background-color,transform] duration-150 ease-out hover:bg-white active:scale-[0.97]"
            >
              Open web app
              <Icon name="arrowUpRight" className="size-4 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" strokeWidth={2} />
            </AppLink>
            <AppLink
              path="/beta"
              hideWhenMissing
              className="inline-flex min-h-11 items-center justify-center gap-1.5 text-[13.5px] text-ink/60 transition-colors duration-200 hover:text-ink"
            >
              Already signed in? Go to the code screen
              <Icon name="arrowUpRight" className="size-3.5" />
            </AppLink>
          </div>
        </Reveal>

        <Reveal delay={0.1} className="flex flex-col rounded-[28px] border border-white/10 bg-white/[0.035] p-6 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-xl sm:p-8">
          <p className="text-[12px] font-medium uppercase tracking-[0.14em] text-ink/55">No code yet</p>
          <h3 className="mt-3 font-display text-[clamp(1.4rem,2.4vw,1.8rem)] font-medium leading-[1.15] tracking-[-0.025em]">
            Join the waitlist
          </h3>
          <p className="mt-3 text-pretty text-[14.5px] leading-relaxed text-ink/60">
            Codes come from people already inside: each member has a few on the app&apos;s Invite friends screen, so a
            friend in the beta is the quickest way in. Leave your email and you hold a place in line.
          </p>
          <div className="mt-auto flex justify-center pt-8">
            <Waitlist />
          </div>
        </Reveal>
      </div>
    </section>
  );
}
