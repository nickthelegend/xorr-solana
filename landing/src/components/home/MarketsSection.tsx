"use client";

import Image from "next/image";
import { useId, useRef, useState, type KeyboardEvent } from "react";
import { Art } from "@/components/ui/Art";
import { Phone } from "@/components/ui/Phone";
import { SectionHead } from "@/components/ui/SectionHead";

/** The four kinds of market, as docs/v2/XORR-V2.md, VENUES.md and PREDICT-VENUES.md describe them. */
const KINDS = [
  {
    id: "stocks",
    tab: "Stocks",
    title: "US stocks, around the clock",
    body: "Tokenized stocks from xStocks, bought through Jupiter. Balances follow each token's Scaled UI multiplier, so dividends and splits show the way the issuer meant. Off hours, a buy waits if the pool drifts from Pyth's Nasdaq feed by more than 1.2% in extended hours or 1.5% overnight.",
    points: ["24/7 on Solana", "Backing and issuer controls on every stock", "Price impact and minimum received before you confirm"],
    screen: "/screens/03-asset-stock.webp",
    alt: "A stock's page in the XORR app with its live price, a candle chart, key stats and a big Buy button.",
    art: "/art/scenes/onb-markets.webp",
    logos: ["xstocks", "jupiter", "pyth"],
  },
  {
    id: "perps",
    tab: "Perps",
    title: "Every live Solana perps venue, one ticket",
    body: "Phoenix, Jupiter Perps, Pacifica, Velocity, Bullet, Bulk and GMTrade, merged market by market with the best venue first by price, fee and depth, and the others a tap away. A leverage slider, the liquidation line, and take-profit and stop-loss under details.",
    points: ["Best venue first, alternatives a tap away", "Liquidation price before you sign", "Long and Short, signed by your wallet"],
    screen: "/screens/04-asset-perp.webp",
    alt: "SOL-PERP in the XORR app: mark price, funding per hour, a candle chart, max leverage, and Long and Short buttons.",
    art: "/art/scenes/stop-loss.webp",
    logos: ["phoenix", "jupperps", "pacifica", "velocity", "bullet", "bulk", "gmtrade"],
  },
  {
    id: "predict",
    tab: "Predictions",
    title: "Predictions, priced in cents",
    body: "A Yes price is the crowd's odds, and a winning share pays $1. XORR Markets run on the pm-AMM; Jupiter Prediction brings Polymarket and Kalshi events; Triad trades in full and World is read-only. Each venue's own region rules are shown and applied.",
    points: ["Crypto, sports, politics and culture", "Positions and claims in one place", "Region notices from each venue"],
    screen: "/screens/45-predict-market.webp",
    alt: "A prediction market in the XORR app with each outcome's odds, a price chart, and Buy Yes and Buy No buttons.",
    art: "/art/scenes/win.webp",
    logos: ["jupiter", "triad", "world"],
  },
  {
    id: "memes",
    tab: "Memes",
    title: "Memes, with a safety badge on every row",
    body: "Trending and new pools from GeckoTerminal, quick-buy chips you can edit, and one-tap sells of 25, 50 or 100%. The badge reads mint and freeze authority, the top-10 holders' share and LP status from the chain, plus RugCheck.",
    points: ["Jupiter for anything routable", "Pump.fun bonding curves before migration", "Sell 25, 50 or 100% in one tap"],
    screen: "/screens/05-asset-meme.webp",
    alt: "A memecoin's page in the XORR app with its price, market stats and a Buy button.",
    art: "/art/scenes/search.webp",
    logos: ["jupiter", "pumpfun", "geckoterminal"],
  },
] as const;

const LOGO_NAME: Record<string, string> = {
  xstocks: "xStocks",
  jupiter: "Jupiter",
  pyth: "Pyth",
  phoenix: "Phoenix",
  jupperps: "Jupiter Perps",
  pacifica: "Pacifica",
  velocity: "Velocity",
  bullet: "Bullet",
  bulk: "Bulk",
  gmtrade: "GMTrade",
  triad: "Triad",
  world: "World",
  pumpfun: "Pump.fun",
  geckoterminal: "GeckoTerminal",
};

/** 05: every market in one app, as the app's own segmented control. Tabs follow the WAI-ARIA tabs pattern. */
export function MarketsSection() {
  const [active, setActive] = useState(0);
  const base = useId();
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const kind = KINDS[active];

  const onKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step && e.key !== "Home" && e.key !== "End") return;
    e.preventDefault();
    const next = e.key === "Home" ? 0 : e.key === "End" ? KINDS.length - 1 : (active + step + KINDS.length) % KINDS.length;
    setActive(next);
    tabs.current[next]?.focus();
  };

  return (
    <section id="markets" aria-labelledby="markets-title" className="mx-auto max-w-7xl scroll-mt-20 px-4 pt-28 sm:px-6 lg:px-8 lg:pt-40">
      <SectionHead index="05" label="Every market" id="markets-title" align="center" title={<>Stocks, perps, predictions and memes. One app.</>}>
        The same wallet, the same order sheet and the same agent across all four. The fee line is on every order before you
        confirm.
      </SectionHead>

      <div role="tablist" aria-label="Kinds of market" className="mx-auto mt-10 flex w-fit max-w-full gap-1 overflow-x-auto rounded-full bg-panel p-1.5">
        {KINDS.map((k, i) => (
          <button
            key={k.id}
            ref={(el) => {
              tabs.current[i] = el;
            }}
            role="tab"
            type="button"
            id={`${base}-tab-${k.id}`}
            aria-selected={i === active}
            aria-controls={`${base}-panel`}
            tabIndex={i === active ? 0 : -1}
            onClick={() => setActive(i)}
            onKeyDown={onKey}
            className={`h-11 shrink-0 rounded-full px-4 text-[14.5px] font-semibold transition-colors duration-200 sm:px-6 ${
              i === active ? "bg-accent text-accent-ink" : "text-ink/60 hover:text-ink"
            }`}
          >
            {k.tab}
          </button>
        ))}
      </div>

      <div
        role="tabpanel"
        id={`${base}-panel`}
        aria-labelledby={`${base}-tab-${kind.id}`}
        className="mt-8 grid items-center gap-8 overflow-hidden rounded-[40px] bg-panel p-6 sm:p-10 lg:grid-cols-[1fr_1fr] lg:p-14"
      >
        <div key={kind.id} className="animate-rise">
          <h3 className="text-balance text-[clamp(1.7rem,3.2vw,2.6rem)] font-semibold leading-[1.05] tracking-[-0.045em] text-ink">{kind.title}</h3>
          <p className="mt-4 text-pretty text-[16px] leading-[1.65] text-ink/62">{kind.body}</p>
          <ul className="mt-6 grid gap-2">
            {kind.points.map((p) => (
              <li key={p} className="flex items-center gap-3 text-[15px] text-ink/80">
                <svg viewBox="0 0 24 24" className="size-5 shrink-0 text-accent" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="m5 12.5 4.5 4.5L19 7.5" />
                </svg>
                {p}
              </li>
            ))}
          </ul>
          <ul className="mt-8 flex flex-wrap gap-2" aria-label={`${kind.tab} venues`}>
            {kind.logos.map((l) => (
              <li key={l} className="inline-flex h-10 items-center gap-2 rounded-full bg-black/45 py-1 pl-1 pr-3.5 text-[13.5px] font-medium text-ink/80">
                <Image src={`/logos/${l}.png`} alt="" width={64} height={64} className="size-8 rounded-full" />
                {LOGO_NAME[l]}
              </li>
            ))}
          </ul>
        </div>
        <div className="relative flex min-h-[440px] justify-end sm:min-h-[520px] lg:pr-[6%]">
          <div aria-hidden className="absolute left-1/2 top-1/2 size-72 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent/20 blur-[90px]" />
          {/* Every kind's art and screen are stacked and cross-faded, so a tab shows its phone already loaded. */}
          <div className="absolute bottom-[6%] left-0 z-20 grid w-[42%] max-w-[240px]">
            {KINDS.map((k, i) => (
              <div key={k.id} aria-hidden className={`[grid-area:1/1] transition-opacity duration-500 ${i === active ? "opacity-100" : "opacity-0"}`}>
                <Art src={k.art} size={720} sizes="240px" drift="slow" />
              </div>
            ))}
          </div>
          <div className="relative z-10 grid w-[56%] max-w-[270px]">
            {KINDS.map((k, i) => (
              <div
                key={k.id}
                aria-hidden={i !== active}
                className={`[grid-area:1/1] transition-[opacity,transform] duration-500 ease-out ${i === active ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-3 opacity-0"}`}
              >
                <Phone src={k.screen} alt={k.alt} sizes="(min-width: 1024px) 270px, 56vw" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
