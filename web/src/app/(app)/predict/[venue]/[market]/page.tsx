"use client";
/**
 * One prediction market and its Yes/No ticket. Prices are cents (Jupiter's micro-USD converted as `lib/prices.ts`
 * does). An order is prepared on the executor with the venue's eligibility accepted on this device, signed in the
 * wallet, and sent, as every other order. The venue's compliance notice (`/predict/:venue/compliance`) is shown first.
 */
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Icon } from "@/components/Icon";
import { Button, Empty, Failure, Skeleton, cx } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { describe } from "@/lib/errors";
import { execute, type Outcome } from "@/lib/execute";
import { compactUsd, shortAddress } from "@/lib/format";
import { cents, jupiterCents } from "@/lib/prices";
import { useApi } from "@/lib/useApi";
import { VENUE_LABEL } from "@/lib/predict";
import { xorr } from "@/lib/xorr";
import { OddsBar } from "@/components/OddsBar";
import { VenueLogo } from "@/components/VenueLogo";

function Detail() {
  const params = useParams<{ venue: string; market: string }>();
  const source = useSearchParams().get("source");
  const venue = (["jupiter", "pmamm", "triad", "world"] as const).find((v) => v === params.venue) ?? "pmamm";
  const market = decodeURIComponent(params.market);
  const auth = useAuth();
  const m = useApi(`predict:market:${venue}:${market}`, async () => {
    if (venue === "jupiter") {
      const r = await xorr.jupiterMarket(market);
      return { name: r.title ?? r.question ?? market, yes: jupiterCents(r.pricing?.buyYesPriceUsd), no: jupiterCents(r.pricing?.buyNoPriceUsd), tradable: r.tradable === true, status: r.status, liquidity: null as number | null };
    }
    if (venue === "triad") {
      const r = await xorr.triadMarket(market);
      const liq = Number(r.yesLiquidityUsdc ?? NaN) + Number(r.noLiquidityUsdc ?? NaN);
      return { name: r.question, yes: r.yesCents, no: r.noCents, tradable: r.tradable, status: r.resolved ? "resolved" : "open", liquidity: Number.isFinite(liq) ? liq : null };
    }
    if (venue === "world") {
      const r = await xorr.worldMarket(market);
      return { name: r.title, yes: r.yesCents, no: r.noCents, tradable: false, status: "read-only", liquidity: r.lockedCash != null ? Number(r.lockedCash) : null };
    }
    const r = await xorr.pmammMarket(market);
    return { name: r.name, yes: r.yesCents, no: r.noCents, tradable: r.tradable, status: r.resolved ? "resolved" : "open", liquidity: r.effectiveLiquidityUsdc };
  }, { refreshMs: 30_000 });
  const [accepted, setAccepted] = useState(false);
  const compliance = useApi(`predict:compliance:${venue}:${accepted}`, () => xorr.compliance(venue, accepted));
  const [side, setSide] = useState<"yes" | "no">("yes");
  const [amount, setAmount] = useState("5");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const devnetPreview = source === "xorr";

  async function place() {
    setBusy(true);
    setProblem(null);
    setOutcome(null);
    try {
      const p = await xorr.prepare({ kind: "predict", venue, market, action: side, amount, slippageBps: 100 }, accepted);
      setOutcome(await execute(p, auth));
    } catch (e) {
      setProblem(describe(e).detail);
    } finally {
      setBusy(false);
    }
  }

  const price = side === "yes" ? m.data?.yes : m.data?.no;
  const shares = price && Number(amount) > 0 ? Number(amount) / (price / 100) : null;
  const blocked = auth.cannotSign ?? (devnetPreview ? "XORR Markets are a devnet preview here and cannot be traded with mainnet funds." : !accepted ? "Accept the venue's eligibility terms first." : null);

  return (
    <div className="mx-auto grid grid-cols-1 w-full max-w-[1200px] gap-3 px-3 py-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:px-5">
      <section className="rounded-[8px] border border-line bg-panel p-5">
        <Link href="/predict" className="mb-3 inline-flex items-center gap-1 text-[12px] text-mute hover:text-ink">
          <Icon name="chevronLeft" size={12} /> Predict
        </Link>
        {m.error && !m.data ? (
          <Failure error={m.error} onRetry={m.reload} />
        ) : !m.data ? (
          <div className="space-y-3">
            <Skeleton className="h-6 w-3/4" />
            <Skeleton className="h-24" />
          </div>
        ) : (
          <>
            <p className="flex items-center gap-1.5 text-[11px] uppercase tracking-wide text-mute">
              {devnetPreview ? null : <VenueLogo venue={venue} size={14} round />}
              {devnetPreview ? "XORR Markets" : VENUE_LABEL[venue]}
            </p>
            <h1 className="mt-1 text-[22px] font-semibold leading-tight">{m.data.name}</h1>
            <div className="mt-5 flex items-end gap-4">
              <div>
                <div className="num text-[40px] font-semibold leading-none">{m.data.yes == null ? "—" : `${Math.round(m.data.yes)}%`}</div>
                <div className="mt-1 text-[12px] text-mute">chance, from the Yes price</div>
              </div>
            </div>
            <div className="mt-4">
              <OddsBar yes={m.data.yes} />
            </div>
            <dl className="mt-5 grid grid-cols-2 gap-2 text-[12px] sm:grid-cols-4">
              {[
                ["Yes", cents(m.data.yes)],
                ["No", cents(m.data.no)],
                ["Status", m.data.status ?? "—"],
                ["Liquidity", m.data.liquidity == null ? "—" : compactUsd(m.data.liquidity)],
              ].map(([k, v]) => (
                <div key={k} className="rounded-md bg-white/[0.03] p-2.5">
                  <dt className="text-mute">{k}</dt>
                  <dd className="num mt-0.5 font-medium capitalize">{v}</dd>
                </div>
              ))}
            </dl>
          </>
        )}
      </section>
      {venue === "world" ? (
        <aside className="space-y-3 rounded-[8px] border border-line bg-panel p-4 text-[12px]">
          <p className="text-[13px] font-semibold">Trading on World happens on world.xyz</p>
          <p className="leading-relaxed text-mute">
            XORR lists World&apos;s markets read-only. A World fill needs World&apos;s own co-signer and World publishes no public order
            API, so XORR cannot build an order you could sign.
          </p>
          <a
            href="https://world.xyz"
            target="_blank"
            rel="noreferrer"
            className="flex h-10 items-center justify-center gap-1.5 rounded-full bg-btn text-[13px] font-semibold text-btn-ink hover:bg-btn-hover"
          >
            Open world.xyz <Icon name="external" size={13} />
          </a>
        </aside>
      ) : (
      <aside className="space-y-3 rounded-[8px] border border-line bg-panel p-3">
        <div className="grid grid-cols-2 gap-1.5">
          {(["yes", "no"] as const).map((s) => (
            <button key={s} type="button" onClick={() => setSide(s)} className={cx("h-10 rounded-md text-[13px] font-semibold", side === s ? (s === "yes" ? "bg-up text-black" : "bg-down text-white") : "border border-line-strong text-ink-2")}>
              {s === "yes" ? "Yes" : "No"} {cents(s === "yes" ? m.data?.yes : m.data?.no)}
            </button>
          ))}
        </div>
        <label className="flex h-10 items-center gap-2 rounded-md border border-line-strong bg-white/[0.03] px-3">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-mute">Amount</span>
          <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} className="num min-w-0 flex-1 bg-transparent text-right text-[14px] outline-none" />
          <span className="text-[12px] text-ink-2">USDC</span>
        </label>
        <p className="text-[12px] text-mute">{shares ? `About ${shares.toFixed(2)} shares; each pays $1 if ${side === "yes" ? "Yes" : "No"} wins.` : "Enter an amount."}</p>
        <div className="rounded-md border border-line bg-white/[0.02] p-2.5 text-[11px] leading-relaxed text-mute">
          {compliance.error ? (
            <Failure error={compliance.error} compact />
          ) : (
            <>
              <p>{compliance.data?.text ?? "Loading the venue's terms…"}</p>
              {compliance.data && !compliance.data.allowed && accepted && <p className="mt-1 text-warn">The server could not verify your region for this venue.</p>}
            </>
          )}
          <label className="mt-2 flex items-center gap-2 text-ink-2">
            <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} className="accent-peri" />
            I accept these eligibility terms
          </label>
        </div>
        <Button size="lg" className="w-full" disabled={busy || !!blocked || !m.data || !(Number(amount) > 0)} onClick={() => void place()}>
          {busy ? "Working…" : `Buy ${side === "yes" ? "Yes" : "No"}`}
        </Button>
        <p className="text-center text-[11px] text-faint">{blocked ?? "You sign the order in your wallet."}</p>
        {problem && <div className="rounded-md border border-down/30 bg-down/5 px-3 py-2 text-[12px] text-down">{problem}</div>}
        {outcome && (
          <div className="rounded-md border border-up/30 bg-up/5 px-3 py-2 text-[12px] text-up">
            {outcome.kind === "landed" ? `Confirmed ${shortAddress(outcome.signature, 6)}` : `${outcome.status}: ${outcome.message}`}
          </div>
        )}
      </aside>
      )}
      {!m.data && !m.loading && !m.error && <Empty art="search" title="Market not found" />}
    </div>
  );
}

export default function PredictMarketPage() {
  return (
    <Suspense>
      <Detail />
    </Suspense>
  );
}
