import Image from "next/image";
import type { ReactNode } from "react";
import { BlurWords } from "@/components/motion/BlurWords";
import { Reveal } from "@/components/motion/Reveal";
import { Badge } from "@/components/ui/Badge";
import { Arc, Card } from "@/components/ui/Card";
import { Icon, type IconName } from "@/components/ui/Icon";

type Product = {
  id: string;
  icon: IconName;
  /** The disc behind the icon. */
  tone: string;
  eyebrow: string;
  title: string;
  body: string;
  facts: string[];
  /** A caveat the product carries in the app too, shown under the facts. */
  note?: string;
  /** Where its markets or data come from. */
  source: string;
  /** Grid placement: two columns from md, six from lg. */
  span: string;
  art?: ReactNode;
  /** Room kept clear of the art, where there is art. */
  artPad?: string;
};

const TONES = {
  lime: "bg-[radial-gradient(circle_at_35%_28%,#f3ffd0_0%,#c8f53c_46%,#7aa70f_100%)] text-[#10160a]",
  cobalt: "bg-[radial-gradient(circle_at_35%_28%,#c9d5ff_0%,#2f5bff_55%,#1a36b8_100%)] text-white",
  lavender: "bg-[radial-gradient(circle_at_35%_28%,#f4f0ff_0%,#b7a6ff_50%,#6d52d8_100%)] text-[#20154f]",
  mint: "bg-[radial-gradient(circle_at_35%_28%,#d6ffe9_0%,#0dd87e_52%,#06814a_100%)] text-[#03130b]",
  ink: "bg-[radial-gradient(circle_at_35%_28%,#ffffff_0%,#e4e0d6_50%,#9c988f_100%)] text-[#0b0b0d]",
  night: "bg-[radial-gradient(circle_at_35%_28%,#4a4a55_0%,#1b1b21_55%,#08080a_100%)] text-ink ring-1 ring-white/15",
} as const;

/** A coin from the brand art, lit into the card with `lighten` so its black ground disappears. */
function Coin({ src, className }: { src: string; className: string }) {
  return (
    <div aria-hidden className={`pointer-events-none absolute mix-blend-lighten ${className}`}>
      <div className="animate-float-slow motion-reduce:animate-none">
        <Image
          src={src}
          alt=""
          width={520}
          height={520}
          sizes="(min-width: 1024px) 300px, 45vw"
          className="h-auto w-full [mask-image:radial-gradient(closest-side,#000_68%,transparent)]"
        />
      </div>
    </div>
  );
}

/*
 * Every line below is something the app does today, from its own code: venues and limits from server/src/venues and
 * docs/v2, the agent's rule from the desktop sidebar and its prompt, Crew from server/src/routes/crews.ts, the pad
 * from docs/pad. Nothing here is a number the app does not show itself.
 */
const PRODUCTS: Product[] = [
  {
    id: "stocks",
    icon: "candles",
    tone: TONES.lime,
    eyebrow: "Stocks",
    title: "US stocks as tokens, at any hour",
    body: "Backed's xStocks, among them NVDAx, TSLAx, AAPLx and SPYx, bought and sold through Jupiter on Solana, day or night.",
    facts: [
      "A live Jupiter quote and the fee line before you sign.",
      "Balances follow the issuer's Token-2022 multiplier, so dividends and splits show the way Backed meant.",
      "Each stock shows its backing and the issuer's controls.",
    ],
    note: "Backed does not offer xStocks to US persons.",
    source: "Backed xStocks · Jupiter",
    span: "md:col-span-2 lg:col-span-4",
    art: <Coin src="/media/coin-nvda.webp" className="-right-10 -top-6 hidden w-[44%] max-w-[300px] sm:block" />,
    artPad: "sm:pr-[34%]",
  },
  {
    id: "perps",
    icon: "trendingUp",
    tone: TONES.cobalt,
    eyebrow: "Perps",
    title: "Perps, priced across seven venues",
    body: "Markets from Phoenix, Jupiter Perps, Pacifica, Adrena, Velocity, Bullet and Bulk, with the best entry for each one and the others a tap away.",
    facts: [
      "The best entry counts the venue's opening fee.",
      "Leverage, liquidation price and TP/SL on one ticket.",
      "Every order is signed by your own wallet.",
    ],
    source: "Seven Solana perps venues",
    span: "lg:col-span-2",
  },
  {
    id: "predict",
    icon: "target",
    tone: TONES.lavender,
    eyebrow: "Predictions",
    title: "Prediction markets from three sources",
    body: "Yes and No priced in cents, with your positions and claims in one place.",
    facts: [
      "XORR Markets: hourly and daily markets on SOL, BTC, ETH and top xStocks, on the pm-AMM, settled from the Pyth price at the end time. A devnet preview today; not live on mainnet yet.",
      "pm-AMM: every live pm-AMM market on Solana.",
      "Jupiter events: crypto, sports, politics and culture, 5 to 250 USDC per order where they are allowed.",
    ],
    source: "pm-AMM · Pyth · Jupiter",
    span: "lg:col-span-3",
  },
  {
    id: "memes",
    icon: "flame",
    tone: TONES.mint,
    eyebrow: "Memes",
    title: "Memecoins, with the safety check first",
    body: "Trending and new Solana tokens. Pump.fun tokens trade on their bonding curve; ones that have migrated route through Jupiter.",
    facts: [
      "Mint and freeze authority, top-10 holder share, LP status and RugCheck risk on every token.",
      "Quick buys of 0.1, 0.5 or 1 SOL. Sell 25, 50 or 100% in one tap.",
    ],
    note: "No score guarantees a token is safe.",
    source: "GeckoTerminal · pump.fun · Jupiter · RugCheck",
    span: "lg:col-span-3",
    art: <Coin src="/media/coin-sol.webp" className="-right-12 -top-10 hidden w-[40%] max-w-[230px] opacity-80 lg:block" />,
    artPad: "lg:pr-[26%]",
  },
  {
    id: "crew",
    icon: "users",
    tone: TONES.ink,
    eyebrow: "XORR Crew",
    title: "Calls from people you trust",
    body: "Public or invite-only rooms of up to 200 members. Owners and callers post trade calls, and everyone chats.",
    facts: [
      "Each call shows its entry and the live move since.",
      "Copy opens your own order sheet. The trade is yours, from your wallet.",
      "The leaderboard counts calls and copies, never a P&L nobody can check.",
    ],
    source: "Rooms, calls and copies",
    span: "lg:col-span-2",
  },
  {
    id: "agent",
    icon: "chat",
    tone: TONES.night,
    eyebrow: "Agent",
    title: "Ask anything. It acts only inside your limits.",
    body: "The agent reads live markets and your positions and answers in plain words. From the chat it never places a trade for you.",
    facts: [
      "To let it trade xStocks, you set its limits first: a capped on-chain approval, a daily cap and an end date.",
      "Pause it, or revoke its permission on chain from your wallet, at any time.",
    ],
    source: "Answers in chat · trades only inside your cap",
    span: "lg:col-span-2",
  },
  {
    id: "pad",
    icon: "keypad",
    tone: TONES.cobalt,
    eyebrow: "xorrpad",
    title: "XORR's hardware",
    body: "A trading pad with real keys and a screen. It pairs with the XORR phone app over Bluetooth.",
    facts: [
      "Trade signals arrive with the venue, market, side, size and fees.",
      "Accept or refuse with a key. The pad holds no wallet.",
    ],
    note: "In development. Not for sale yet.",
    source: "Bluetooth · XORR phone app",
    span: "lg:col-span-2",
  },
];

/** Everything XORR trades and does, one card each, each with the facts behind it. */
export function Products() {
  return (
    <section id="products" className="relative scroll-mt-6 px-3 pb-20 pt-10 sm:px-8 md:pb-28 md:pt-16">
      <div className="mx-auto flex max-w-3xl flex-col items-center text-center">
        <Reveal>
          <Badge>What&apos;s inside</Badge>
        </Reveal>
        <h2 className="mt-6 text-balance font-display text-[clamp(2.1rem,4.4vw,3.75rem)] font-medium leading-[1.04] tracking-[-0.04em]">
          <BlurWords text="Every market, one wallet" />
        </h2>
        <Reveal delay={0.35}>
          <p className="mt-4 max-w-lg text-pretty text-[15px] leading-relaxed text-ink/55">
            Four kinds of market on one ticket, the people you trade with beside them, and an agent you can ask about any
            of it. All on Solana.
          </p>
        </Reveal>
      </div>

      <div className="mx-auto mt-12 grid max-w-6xl gap-4 md:mt-14 md:grid-cols-2 lg:grid-cols-6">
        {PRODUCTS.map((p, i) => (
          <ProductCard key={p.id} product={p} delay={(i % 3) * 0.08} />
        ))}
      </div>
    </section>
  );
}

function ProductCard({ product: p, delay }: { product: Product; delay: number }) {
  const pad = p.id === "pad";
  return (
    <Card delay={delay} className={`flex flex-col p-6 md:p-8 ${p.span}`}>
      <Arc className="-right-40 -top-44" />
      {p.art}
      {pad ? (
        <div aria-hidden className="relative -mx-6 -mt-6 mb-2 aspect-[4/3] overflow-hidden md:-mx-8 md:-mt-8">
          <Image
            src="/media/xorrpad.webp"
            alt=""
            fill
            sizes="(min-width: 1024px) 380px, (min-width: 768px) 50vw, 100vw"
            className="object-cover object-[50%_40%] mix-blend-lighten [mask-image:linear-gradient(180deg,#000_70%,transparent)]"
          />
        </div>
      ) : null}
      <div className={`relative flex flex-1 flex-col ${p.artPad ?? ""}`}>
        <div className="relative flex items-center gap-3">
          <span
            className={`grid size-10 shrink-0 place-items-center rounded-full shadow-[0_10px_30px_-10px_rgba(0,0,0,0.9),inset_0_1px_1px_rgba(255,255,255,0.55)] ${p.tone}`}
          >
            <Icon name={p.icon} className="size-[18px]" strokeWidth={2} />
          </span>
          <span className="text-[12px] font-medium uppercase tracking-[0.14em] text-ink/55">{p.eyebrow}</span>
        </div>
        <h3 className="relative mt-5 max-w-md text-balance font-display text-[clamp(1.35rem,2.2vw,1.75rem)] font-medium leading-[1.15] tracking-[-0.025em]">
          {p.title}
        </h3>
        <p className="relative mt-2.5 max-w-xl text-pretty text-[15px] leading-relaxed text-ink/60">{p.body}</p>
        <ul className="relative mt-5 space-y-2.5 text-[14px] leading-relaxed text-ink/75">
          {p.facts.map((f) => (
            <li key={f} className="flex gap-2.5">
              <Icon name="check" className="mt-[3px] size-4 shrink-0 text-lime/90" strokeWidth={2.2} />
              <span className="min-w-0">{f}</span>
            </li>
          ))}
        </ul>
        {p.note ? <p className="relative mt-4 text-[13px] leading-relaxed text-ink/45">{p.note}</p> : null}
        <p className="relative mt-auto pt-6 text-[12px] tracking-[0.02em] text-ink/40">{p.source}</p>
      </div>
    </Card>
  );
}
