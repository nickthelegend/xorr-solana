import Image from "next/image";
import { Art } from "@/components/ui/Art";

type Venue = { logo: string | null; name: string; readOnly?: boolean };

/**
 * The venues XORR reaches, from docs/v2/VENUES.md (recheck 2026-11-13) and docs/v2/PREDICT-VENUES.md, as two rows that
 * drift in opposite directions. A venue XORR can only read is marked.
 */
const ROW_A: Venue[] = [
  { logo: "phoenix", name: "Phoenix" },
  { logo: "jupperps", name: "Jupiter Perps" },
  { logo: "pacifica", name: "Pacifica" },
  { logo: "velocity", name: "Velocity" },
  { logo: "bullet", name: "Bullet" },
  { logo: "bulk", name: "Bulk" },
  { logo: "gmtrade", name: "GMTrade" },
  { logo: "adrena", name: "Adrena", readOnly: true },
  { logo: "xstocks", name: "xStocks" },
  { logo: "backed", name: "Backed" },
];

const ROW_B: Venue[] = [
  { logo: "jupiter", name: "Jupiter" },
  { logo: null, name: "pm-AMM" },
  { logo: "triad", name: "Triad" },
  { logo: "world", name: "World", readOnly: true },
  { logo: "pumpfun", name: "Pump.fun" },
  { logo: "pumpswap", name: "PumpSwap" },
  { logo: "meteora", name: "Meteora" },
  { logo: "geckoterminal", name: "GeckoTerminal" },
  { logo: "pyth", name: "Pyth" },
  { logo: "circle", name: "USDC" },
  { logo: "solana", name: "Solana" },
];

function Chip({ v }: { v: Venue }) {
  return (
    <li className="lift flex shrink-0 items-center gap-3 rounded-full bg-panel py-2 pl-2 pr-5">
      {v.logo ? (
        <Image src={`/logos/${v.logo}.png`} alt="" width={64} height={64} className="size-10 rounded-full" />
      ) : (
        <span aria-hidden className="grid size-10 place-items-center rounded-full bg-accent text-[12px] font-bold text-accent-ink">
          pm
        </span>
      )}
      <span className="text-[15px] font-semibold text-ink">{v.name}</span>
      {v.readOnly ? <span className="rounded-full bg-raise px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-ink/55">Read-only</span> : null}
    </li>
  );
}

function Track({ venues, reverse = false, label }: { venues: Venue[]; reverse?: boolean; label: string }) {
  return (
    <div className="marquee relative overflow-hidden motion-reduce:overflow-x-auto">
      <div className={`marquee-track flex w-max gap-3 ${reverse ? "reverse" : ""} [animation-duration:60s]`}>
        <ul className="flex shrink-0 gap-3" aria-label={label}>
          {venues.map((v) => (
            <Chip key={v.name} v={v} />
          ))}
        </ul>
        <ul className="flex shrink-0 gap-3" aria-hidden>
          {venues.map((v) => (
            <Chip key={`again-${v.name}`} v={v} />
          ))}
        </ul>
      </div>
    </div>
  );
}

export function VenueWall() {
  return (
    <section id="venues" aria-labelledby="venues-title" className="scroll-mt-20 pt-24 lg:pt-32">
      <div className="mx-auto max-w-7xl px-4 text-center sm:px-6 lg:px-8" data-reveal>
        <Art src="/art/scenes/l-venues.webp" size={880} height={586} sizes="(min-width: 640px) 440px, 80vw" className="mx-auto mb-6 w-[80%] max-w-[440px]" drift="slow" />
        <h2 id="venues-title" className="text-balance text-[clamp(2rem,4.6vw,3.6rem)] font-semibold leading-[1.02] tracking-[-0.045em] text-ink">
          Plugged into Solana&apos;s best venues.
        </h2>
        <p className="mx-auto mt-4 max-w-xl text-[17px] leading-[1.6] text-ink/60">We route to them. You never leave the app.</p>
      </div>
      <div className="relative mt-12 grid gap-3">
        <div aria-hidden className="pointer-events-none absolute inset-y-0 left-0 z-10 w-16 bg-gradient-to-r from-black to-transparent sm:w-40" />
        <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 z-10 w-16 bg-gradient-to-l from-black to-transparent sm:w-40" />
        <Track venues={ROW_A} label="Perps and stock venues" />
        <Track venues={ROW_B} label="Prediction, meme and price venues" reverse />
      </div>
    </section>
  );
}
