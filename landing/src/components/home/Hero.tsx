import Image from "next/image";
import { Art } from "@/components/ui/Art";
import { ButtonLink, OpenXorr } from "@/components/ui/Button";
import { Phone } from "@/components/ui/Phone";
import { WordsIn } from "@/components/motion/WordsIn";

/** A glass tag floating by the phone: an icon from the art set and a short true line. */
function Tag({ icon, title, body, className, delay = 0 }: { icon: string; title: string; body: string; className: string; delay?: number }) {
  return (
    <div
      className={`absolute z-20 hidden animate-float items-center gap-3 rounded-[20px] bg-[#16141c]/85 py-2.5 pl-2.5 pr-4 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.9),inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-xl lg:flex ${className}`}
      style={{ animationDelay: `${delay}s` }}
    >
      <Image src={icon} alt="" width={120} height={120} className="size-10" />
      <span className="text-left">
        <span className="block text-[14px] font-semibold text-ink">{title}</span>
        <span className="block text-[12.5px] text-ink/55">{body}</span>
      </span>
    </div>
  );
}

export function Hero() {
  return (
    <section aria-labelledby="hero-title" className="relative isolate overflow-hidden">
      <div
        aria-hidden
        className="absolute inset-0 -z-10 bg-[radial-gradient(60%_45%_at_50%_0%,rgba(171,159,242,0.30),rgba(125,111,217,0.10)_45%,transparent_75%),radial-gradient(40%_30%_at_50%_78%,rgba(171,159,242,0.16),transparent_70%)]"
      />
      <div aria-hidden className="noise absolute inset-0 -z-10" />

      <div className="mx-auto flex max-w-7xl flex-col items-center px-4 pt-10 text-center sm:px-6 sm:pt-14 lg:px-8 lg:pt-16">
        <div className="flex animate-rise flex-wrap items-center justify-center gap-2">
          <p className="inline-flex items-center gap-2.5 rounded-full bg-raise py-1.5 pl-1.5 pr-4 text-[13.5px] font-medium text-ink/80">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-accent px-2.5 py-0.5 text-[12px] font-semibold text-accent-ink">
              <Image src="/logos/solana.png" alt="" width={32} height={32} className="size-3.5 rounded-full" />
              Solana
            </span>
            Closed beta on web and iPhone
          </p>
          <p className="inline-flex items-center gap-2 rounded-full bg-raise py-1.5 pl-2 pr-4 text-[13.5px] font-medium text-ink/80">
            <Image src="/art/icons/medal-gold.png" alt="" width={120} height={120} className="size-5" />
            Stocklana hackathon winner
          </p>
        </div>

        <h1
          id="hero-title"
          className="mt-7 max-w-5xl text-balance text-[clamp(2.9rem,8vw,7rem)] font-semibold leading-[0.96] tracking-[-0.055em] text-ink"
        >
          <span className="block">
            <WordsIn text="Your agent trades." start={80} />
          </span>
          <span className="block text-accent">
            <WordsIn text="You set limits." start={320} />
          </span>
        </h1>

        <p className="mt-6 max-w-xl animate-rise text-pretty text-[18px] leading-[1.55] text-ink/65 [animation-delay:500ms] md:text-[21px]">
          An AI agent for stocks, perps, predictions and memes on Solana. Stop it anytime.
        </p>

        <div className="mt-9 flex w-full max-w-sm animate-rise flex-col gap-3 [animation-delay:620ms] sm:max-w-none sm:flex-row sm:justify-center">
          <OpenXorr size="lg" />
          <ButtonLink href="#ios-beta" tone="ghost" size="lg">
            <svg viewBox="0 0 24 24" className="size-[18px]" fill="currentColor" aria-hidden>
              <path d="M16.37 12.7c.03 3.02 2.65 4.03 2.68 4.04-.02.07-.42 1.43-1.38 2.84-.83 1.22-1.7 2.43-3.06 2.46-1.34.02-1.77-.8-3.3-.8-1.53 0-2.01.77-3.28.82-1.31.05-2.31-1.32-3.15-2.53-1.71-2.48-3.02-7.01-1.26-10.07.87-1.52 2.43-2.48 4.13-2.5 1.29-.03 2.5.86 3.29.86.79 0 2.27-1.07 3.82-.91.65.03 2.48.26 3.65 1.98-.09.06-2.18 1.27-2.14 3.81ZM13.9 4.25c.7-.85 1.17-2.02 1.04-3.19-1 .04-2.22.67-2.94 1.51-.65.75-1.22 1.94-1.06 3.09 1.12.09 2.26-.57 2.96-1.41Z" />
            </svg>
            Get the iOS beta
          </ButtonLink>
        </div>
        <p className="mt-5 animate-rise text-[13.5px] text-ink/45 [animation-delay:700ms]">Your wallet. Your keys. Always.</p>
      </div>

      {/* The stage: the real Agents screen, the mascot at its desk on one side and at the stop button on the other. */}
      <div className="relative mx-auto mt-12 h-[520px] max-w-6xl sm:h-[600px] lg:mt-14 lg:h-[640px]">
        <div aria-hidden className="absolute left-1/2 top-[18%] h-[60%] w-[70%] -translate-x-1/2 rounded-full bg-accent/25 blur-[110px]" />

        <Art
          src="/art/scenes/l-hero.webp"
          size={1100}
          height={733}
          eager
          sizes="(min-width: 1024px) 460px, 56vw"
          className="absolute -left-[22%] top-[34%] w-[62%] sm:-left-[2%] sm:top-[28%] sm:w-[44%] lg:-left-[1%] lg:top-[20%] lg:w-[40%]"
          drift="slow"
          delay={0.4}
        />
        <Art
          src="/art/scenes/l-limits.webp"
          size={720}
          sizes="(min-width: 1024px) 340px, 40vw"
          className="absolute -right-[12%] top-[40%] w-[46%] sm:right-[3%] sm:top-[30%] sm:w-[32%] lg:right-[6%] lg:top-[22%] lg:w-[28%]"
          drift="slow"
          delay={1.1}
        />

        <Phone
          src="/screens/06-agents.webp"
          alt="The XORR app's Agents tab: the XORR Agent card with Chat and Limits, the strategies it is copying, and strategies to copy."
          eager
          sizes="(min-width: 1024px) 300px, 240px"
          className="absolute left-1/2 top-0 z-10 w-[230px] -translate-x-1/2 sm:w-[270px] lg:w-[300px]"
        />

        <Tag icon="/art/icons/gauge.png" title="Daily cap" body="You set it" className="left-[14%] top-[6%]" delay={0.2} />
        <Tag icon="/art/icons/shield.png" title="Kill switch" body="One tap stops it" className="right-[12%] top-[8%]" delay={0.9} />
        <Tag icon="/art/icons/document.png" title="Says why" body="Every trade explained" className="bottom-[22%] left-[6%]" delay={1.6} />
        <Tag icon="/art/icons/verdict-robust.png" title="Receipts" body="Stamped on Solana" className="bottom-[16%] right-[6%]" delay={2.2} />

      </div>
      <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 z-30 h-48 bg-gradient-to-b from-transparent to-black" />
    </section>
  );
}
