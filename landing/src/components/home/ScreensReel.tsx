import { Phone } from "@/components/ui/Phone";

/** Real screens from the iOS app (grokbot/runs/xorr-screens/final), each with a two-word caption. */
const SCREENS = [
  { src: "/screens/01-home.webp", label: "Home", alt: "Home: the balance, Add money and Trade, popular stocks." },
  { src: "/screens/06-agents.webp", label: "Your agents", alt: "Agents: the XORR Agent card and the strategies it copies." },
  { src: "/screens/28-goals.webp", label: "Agent goals", alt: "Agent setup: what to aim for and how much drawdown to accept." },
  { src: "/screens/02-markets.webp", label: "Markets", alt: "Markets: stocks with prices and daily moves, with Perps, Predict and Memes tabs." },
  { src: "/screens/03-asset-stock.webp", label: "A stock", alt: "A stock page with a candle chart and a Buy button." },
  { src: "/screens/04-asset-perp.webp", label: "A perp", alt: "SOL-PERP with funding, a chart, and Long and Short buttons." },
  { src: "/screens/45-predict-market.webp", label: "A prediction", alt: "A prediction market with odds and Buy Yes and Buy No." },
  { src: "/screens/05-asset-meme.webp", label: "A meme", alt: "A memecoin page with its price and a Buy button." },
  { src: "/screens/08-strategies.webp", label: "Strategies", alt: "The Strategy Market: proven-live listings with their verdicts." },
  { src: "/screens/09-strategy.webp", label: "A strategy", alt: "A strategy with its forward return, deflated Sharpe and Subscribe button." },
  { src: "/screens/11-crew.webp", label: "A crew", alt: "A crew chat with a pinned call and a Copy button." },
  { src: "/screens/31-safety.webp", label: "Safety", alt: "Safety: the permission, the allowlist and recovery." },
];

function Row({ hidden = false }: { hidden?: boolean }) {
  return (
    <ul className="flex shrink-0 gap-6 pr-6" aria-hidden={hidden || undefined}>
      {SCREENS.map((s) => (
        <li key={s.src} className="lift w-[170px] shrink-0 sm:w-[200px]">
          <Phone src={s.src} alt={hidden ? "" : s.alt} sizes="200px" tilt={false} />
          <p className="mt-3 text-center text-[13.5px] font-semibold text-ink/70">{s.label}</p>
        </li>
      ))}
    </ul>
  );
}

/** The app, screen after screen, drifting past; it stops under the pointer and holds still with reduced motion. */
export function ScreensReel() {
  return (
    <section aria-labelledby="screens-title" className="pt-24 lg:pt-32">
      <div className="mx-auto max-w-7xl px-4 text-center sm:px-6 lg:px-8" data-reveal>
        <h2 id="screens-title" className="text-balance text-[clamp(2rem,4.6vw,3.6rem)] font-semibold leading-[1.02] tracking-[-0.045em] text-ink">
          Take a look inside.
        </h2>
        <p className="mx-auto mt-4 max-w-xl text-[17px] leading-[1.6] text-ink/60">Real screens from the XORR iPhone app.</p>
      </div>
      <div className="marquee relative mt-12 overflow-hidden motion-reduce:overflow-x-auto">
        <div aria-hidden className="pointer-events-none absolute inset-y-0 left-0 z-10 w-16 bg-gradient-to-r from-black to-transparent sm:w-32" />
        <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 z-10 w-16 bg-gradient-to-l from-black to-transparent sm:w-32" />
        <div className="marquee-track flex w-max pb-4 [animation-duration:90s]">
          <Row />
          <Row hidden />
        </div>
      </div>
    </section>
  );
}
