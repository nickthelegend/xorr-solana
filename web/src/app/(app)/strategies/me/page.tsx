"use client";
/**
 * My strategies and earnings on the web (2026-11-20, v10), as the phone's `app/market/me.tsx`: your listings and how each
 * is doing live, who copies them and what they earn (after the marketplace's share, when the server sends it), what you
 * copy with a way to stop, and every fee on either side. Earnings are fees accrued and settled as the executor counts
 * them (`/me/strategy-earnings`). Settling what you owe is a USDC transfer you sign: the server builds it unsigned
 * (`prepare-settlement`), your wallet signs and sends it, and `confirm-settlement` marks the fees paid only after reading
 * the transfer back from the chain.
 */
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { Icon } from "@/components/Icon";
import { Button, Empty, Failure, InfoTip, Skeleton, cx } from "@/components/ui";
import { describe } from "@/lib/errors";
import { useAuth } from "@/lib/auth";
import { SOLANA_RPC } from "@/lib/env";
import { signedUsd, usd } from "@/lib/format";
import { load, useApi } from "@/lib/useApi";
import {
  creatorNet,
  day,
  daysLive,
  instrumentSymbol,
  priceShort,
  returnPct,
  type Earnings,
  type MySubscription,
  type StrategyView,
} from "@/lib/strategies";
import { KEYS, market, useLogos } from "@/components/strategy/api";
import { Crumbs, InstrumentMark, Page, VerdictBadge } from "@/components/strategy/parts";
import { SlidingTabs, Ticker, rise } from "@/components/strategy/motion";

type Tab = "made" | "subscribers" | "following" | "fees";

const STATUS: Record<StrategyView["status"], { label: string; cls: string }> = {
  draft: { label: "Draft", cls: "bg-white/[0.06] text-mute" },
  listed: { label: "Listed", cls: "bg-select text-ink" },
  unlisted: { label: "Unlisted", cls: "bg-white/[0.06] text-mute" },
};

const toneCls = (n: number) => (n > 0 ? "text-up" : n < 0 ? "text-down" : "text-ink-2");

function Mine() {
  const params = useSearchParams();
  const router = useRouter();
  const raw = params.get("tab");
  const tab: Tab = raw === "following" || raw === "fees" || raw === "subscribers" ? raw : "made";
  const mine = useApi(KEYS.mine, market.mine);
  const earnings = useApi(KEYS.earnings, market.earnings);
  const subs = useApi(KEYS.subscriptions, () => market.subscriptions("active"));
  const made = useMemo(() => mine.data?.strategies ?? [], [mine.data]);
  const following = useMemo(() => subs.data?.subscriptions ?? [], [subs.data]);
  const logos = useLogos(
    useMemo(
      () => [
        ...made.map((s) => instrumentSymbol(s.instrument.label, s.instrument.kind)),
        ...following.flatMap((s) => (s.instrument ? [instrumentSymbol(s.instrument.label, s.instrument.kind)] : [])),
      ],
      [made, following],
    ),
  );
  const earnedBy = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of earnings.data?.asCreator.byStrategy ?? []) m.set(e.strategyId, (m.get(e.strategyId) ?? 0) + e.accruedUsdc + e.settledUsdc);
    return m;
  }, [earnings.data]);
  const e = earnings.data;
  const fees = e?.asSubscriber.fees ?? [];
  const setTab = (t: Tab) => router.replace(t === "made" ? "/strategies/me" : `/strategies/me?tab=${t}`, { scroll: false });

  const listed = made.filter((s) => s.status === "listed").length;
  const drafts = made.filter((s) => s.status === "draft").length;
  const paper = following.reduce((a, s) => a + s.paperPnlUsdc, 0);
  const subscribers = made.reduce((a, s) => a + s.subscribers, 0);

  return (
    <Page>
      <Crumbs items={[{ label: "Strategy market", href: "/strategies" }, { label: "My strategies" }]} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[24px] font-semibold leading-tight tracking-tight sm:text-[28px]">My strategies</h1>
        </div>
        <Link href="/strategies/new" className="xs-press inline-flex h-11 items-center gap-1.5 rounded-full bg-btn px-5 text-[14px] font-semibold text-btn-ink hover:bg-btn-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lavender/60">
          <Icon name="plus" size={16} /> List a strategy
        </Link>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,1fr))]">
        <section aria-label="Earned as a creator" className="relative col-span-2 overflow-hidden rounded-panel bg-ink p-5 text-btn-ink lg:col-span-1">
          <img src="/art/icons/gem.png" alt="" width={88} height={88} className="xs-pop pointer-events-none absolute -right-2 -top-2 h-[88px] w-[88px] object-contain opacity-90" />
          <p className="text-[12px] font-medium opacity-70">Earned as a creator</p>
          {earnings.error && !e ? (
            <p className="mt-2 text-[13px] font-medium">{describe(earnings.error).detail}</p>
          ) : (
            <>
              <p className="num mt-1 text-[34px] font-semibold leading-none tracking-tight">{e ? <Ticker value={e.asCreator.accruedUsdc + e.asCreator.settledUsdc} format={(n) => usd(n)} /> : <Skeleton className="h-8 w-32 bg-black/10" />}</p>
              <p className="num mt-2 text-[12px] font-medium opacity-70">
                {e ? `${usd(e.asCreator.settledUsdc)} settled · ${usd(e.asCreator.accruedUsdc)} accrued` : " "}
                {e && e.marketFeePct != null ? ` · ${usd(e.asCreator.net ?? creatorNet(e.asCreator.accruedUsdc + e.asCreator.settledUsdc, e.marketFeePct))} yours after the ${e.marketFeePct}% marketplace fee` : ""}
              </p>
            </>
          )}
        </section>
        <Tile label="You owe" value={e ? usd(e.asSubscriber.owedUsdc) : null} sub="Fees accrued" failed={!!earnings.error && !e} />
        <Tile label="Made" value={mine.data ? String(made.length) : null} sub={mine.data ? `${listed} listed · ${drafts} draft${drafts === 1 ? "" : "s"} · ${subscribers} subscriber${subscribers === 1 ? "" : "s"}` : "Your strategies"} failed={!!mine.error && !mine.data} />
        <Tile
          label="Copying"
          value={subs.data ? String(following.length) : null}
          sub={subs.data ? (following.length ? <>Paper P&amp;L <span className={toneCls(paper)}>{signedUsd(paper)}</span></> : "Nothing yet") : "Subscriptions"}
          failed={!!subs.error && !subs.data}
        />
      </div>

      <section className="mt-5 overflow-hidden rounded-panel bg-panel">
        <SlidingTabs
          label="My strategies"
          idPrefix="mine"
          value={tab}
          onChange={setTab}
          items={(
            [
              ["made", "Listings", mine.data ? made.length : null],
              ["subscribers", "Subscribers", mine.data ? subscribers : null],
              ["following", "Copying", subs.data ? following.length : null],
              ["fees", "Fees and settlement", e ? fees.length : null],
            ] as const
          ).map(([v, label, n]) => ({
            value: v,
            label: (
              <>
                {label}
                {n !== null && <span className="num rounded-full bg-white/[0.06] px-1.5 text-[11px] text-ink-2">{n}</span>}
              </>
            ),
          }))}
        >
        {tab === "made" ? (
          mine.error && !mine.data ? (
            <Failure error={mine.error} onRetry={mine.reload} />
          ) : !mine.data ? (
            <Rows />
          ) : made.length === 0 ? (
            <Empty
              art="strategy-market"
              title="Nothing made yet"
              action={{ label: "List a strategy", href: "/strategies/new" }}
            />
          ) : (
            <MadeList rows={made} logos={logos} earnedBy={earnedBy} />
          )
        ) : tab === "subscribers" ? (
          (mine.error && !mine.data) || (earnings.error && !e) ? (
            <Failure error={mine.error ?? earnings.error} onRetry={() => (mine.reload(), earnings.reload())} />
          ) : !mine.data || !e ? (
            <Rows />
          ) : (
            <Earned rows={made} e={e} logos={logos} />
          )
        ) : tab === "following" ? (
          subs.error && !subs.data ? (
            <Failure error={subs.error} onRetry={subs.reload} />
          ) : !subs.data ? (
            <Rows />
          ) : following.length === 0 ? (
            <Empty
              art="follow"
              title="Not copying anything"
              action={{ label: "Browse the market", href: "/strategies" }}
            />
          ) : (
            <ul>
              {following.map((s, i) => (
                <FollowRow key={s.id} s={s} logos={logos} index={i} />
              ))}
            </ul>
          )
        ) : earnings.error && !e ? (
          <Failure error={earnings.error} onRetry={earnings.reload} />
        ) : !e ? (
          <Rows />
        ) : (
          <Fees e={e} />
        )}
        </SlidingTabs>
      </section>
    </Page>
  );
}

function Tile({ label, value, sub, failed }: { label: string; value: string | null; sub: React.ReactNode; failed: boolean }) {
  return (
    <section aria-label={label} className="min-w-0 rounded-panel bg-panel p-5">
      <p className="text-[12px] text-mute">{label}</p>
      <p className="num mt-1 truncate text-[26px] font-semibold leading-tight tracking-tight">{value ?? (failed ? "—" : <Skeleton className="mt-1 h-7 w-16" />)}</p>
      <p className="mt-1 text-[12px] leading-snug text-mute">{failed ? "Did not load" : sub}</p>
    </section>
  );
}

function MadeList({ rows, logos, earnedBy }: { rows: StrategyView[]; logos: Record<string, string | null>; earnedBy: Map<string, number> }) {
  const router = useRouter();
  return (
    <>
      <div className="scroll hidden overflow-x-auto md:block">
        <table className="w-full min-w-[860px] text-[12px]">
          <thead className="text-left text-mute">
            <tr className="h-10 border-b border-line">
              <th className="pl-4 pr-3 font-normal">Strategy</th>
              <th className="px-3 font-normal">Status</th>
              <th className="px-3 text-right font-normal">Live return</th>
              <th className="px-3 text-right font-normal">Subscribers</th>
              <th className="px-3 text-right font-normal">Price</th>
              <th className="px-3 text-right font-normal">Earned</th>
              <th className="pl-3 pr-4">
                <span className="sr-only">Open</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((s, i) => {
              const st = STATUS[s.status];
              const live = s.status !== "draft" && s.forward.daysLive > 0;
              return (
                <tr
                  key={s.id}
                  onClick={() => router.push(`/strategies/${encodeURIComponent(s.id)}`)}
                  className={cx("h-[62px] cursor-pointer border-b border-line transition-colors last:border-b-0 hover:bg-hover", rise(i).className)}
                  style={rise(i).style}
                >
                  <td className="max-w-[380px] pl-4 pr-3">
                    <div className="flex items-center gap-3">
                      <InstrumentMark label={s.instrument.label} kind={s.instrument.kind} logos={logos} size={34} />
                      <div className="min-w-0">
                        <Link href={`/strategies/${encodeURIComponent(s.id)}`} onClick={(e) => e.stopPropagation()} className="block truncate text-[13px] font-semibold hover:underline">
                          {s.title}
                        </Link>
                        <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-mute">
                          <VerdictBadge verdict={s.luck?.verdict} />
                          <span className="truncate">{`${s.instrument.label} · ${s.timeframe} · ${s.sealed ? "sealed" : "open"} rules`}</span>
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-3">
                    <span className={cx("inline-flex h-[18px] items-center rounded px-1.5 text-[11px] font-medium", st.cls)}>{st.label}</span>
                    <div className="mt-0.5 text-[11px] text-mute">{s.status === "draft" ? (s.backtestCurrent ? "Backtested" : "Not backtested") : daysLive(s.forward.daysLive)}</div>
                  </td>
                  <td className={cx("num px-3 text-right text-[13px] font-semibold", live ? toneCls(s.forward.returnPct) : "text-mute")}>{live ? returnPct(s.forward.returnPct) : "—"}</td>
                  <td className="num px-3 text-right">{s.subscribers}</td>
                  <td className="whitespace-nowrap px-3 text-right text-ink-2">{priceShort(s.price)}</td>
                  <td className="num px-3 text-right">{usd(earnedBy.get(s.id) ?? 0)}</td>
                  <td className="pl-3 pr-4 text-right">
                    <Icon name="chevronRight" size={14} className="inline text-faint" />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <ul className="md:hidden">
        {rows.map((s, i) => {
          const st = STATUS[s.status];
          const live = s.status !== "draft" && s.forward.daysLive > 0;
          return (
            <li key={s.id} className={cx("relative border-b border-line px-4 py-3.5 last:border-b-0", rise(i).className)} style={rise(i).style}>
              <div className="flex items-start gap-3">
                <InstrumentMark label={s.instrument.label} kind={s.instrument.kind} logos={logos} size={40} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-3">
                    <Link href={`/strategies/${encodeURIComponent(s.id)}`} className="line-clamp-2 text-[14px] font-semibold leading-snug after:absolute after:inset-0 after:content-['']">
                      {s.title}
                    </Link>
                    <span className={cx("num shrink-0 text-[14px] font-semibold", live ? toneCls(s.forward.returnPct) : "text-mute")}>{live ? returnPct(s.forward.returnPct) : "—"}</span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[12px] text-mute">
                    <span className={cx("inline-flex h-[18px] items-center rounded px-1.5 text-[11px] font-medium", st.cls)}>{st.label}</span>
                    <VerdictBadge verdict={s.luck?.verdict} />
                    <span>{s.status === "draft" ? (s.backtestCurrent ? "Backtested" : "Not backtested") : daysLive(s.forward.daysLive)}</span>
                  </div>
                  <p className="num mt-1 text-[12px] text-mute">
                    {s.subscribers} subscriber{s.subscribers === 1 ? "" : "s"} · {priceShort(s.price)} · earned {usd(earnedBy.get(s.id) ?? 0)}
                  </p>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function FollowRow({ s, logos, index }: { s: MySubscription; logos: Record<string, string | null>; index: number }) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const latest = s.deliveries[0];

  async function stop() {
    setBusy(true);
    setError(null);
    try {
      await market.unsubscribe(s.strategyId, s.agentId);
      await load(KEYS.subscriptions, () => market.subscriptions("active"));
      void load(KEYS.earnings, market.earnings);
      void load(KEYS.detail(s.strategyId), () => market.get(s.strategyId));
    } catch (e) {
      setError(e);
      setBusy(false);
      setConfirm(false);
    }
  }

  return (
    <li className={cx("border-b border-line px-4 py-4 last:border-b-0 sm:px-5", rise(index).className)} style={rise(index).style}>
      <div className="flex items-start gap-3">
        {s.instrument ? <InstrumentMark label={s.instrument.label} kind={s.instrument.kind} logos={logos} size={40} /> : <span className="h-10 w-10 shrink-0 rounded-full bg-raise" />}
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <Link href={`/strategies/${encodeURIComponent(s.strategyId)}`} className="line-clamp-2 text-[14px] font-semibold leading-snug hover:underline">
              {s.strategyTitle ?? "A strategy"}
            </Link>
            <div className="shrink-0 text-right">
              <p className={cx("num text-[14px] font-semibold", toneCls(s.paperPnlUsdc))}>{signedUsd(s.paperPnlUsdc)}</p>
              <p className="text-[11px] text-mute">paper P&amp;L</p>
            </div>
          </div>
          <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 text-[12px] sm:grid-cols-4">
            <div>
              <dt className="text-mute">Budget</dt>
              <dd className="num mt-0.5 font-medium">{usd(s.budgetUsdc)}</dd>
            </div>
            <div>
              <dt className="text-mute">Signals</dt>
              <dd className="mt-0.5 font-medium">{s.autoExecute ? "Run in your limits" : "Ask first"}{s.agentId ? " · by your agent" : ""}</dd>
            </div>
            <div>
              <dt className="text-mute">Fees</dt>
              <dd className="num mt-0.5 font-medium">
                {usd(s.fees.owedUsdc)} owed · {usd(s.fees.settledUsdc)} paid
              </dd>
            </div>
            <div>
              <dt className="text-mute">Since</dt>
              <dd className="num mt-0.5 font-medium">
                {day(s.startedAt)} · {priceShort(s.price)}
              </dd>
            </div>
          </dl>
          <p className="mt-2 text-[12px] leading-relaxed text-mute">{latest ? `Last signal, ${day(latest.at)}: ${latest.detail}` : "No signal yet"}</p>
          {error ? (
            <p role="alert" className="mt-2 text-[12px] text-down">
              {describe(error).detail}
            </p>
          ) : null}
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            {confirm ? (
              <>
                <span className="text-[12px] text-ink-2">Stop following? What you hold stays yours.</span>
                <div className="flex gap-2">
                  <Button kind="grey" className="h-11 px-4 sm:h-9" onClick={() => setConfirm(false)} disabled={busy}>
                    Keep it
                  </Button>
                  <Button kind="danger" className="h-11 px-4 sm:h-9" onClick={() => void stop()} disabled={busy}>
                    {busy ? "Stopping…" : "Stop following"}
                  </Button>
                </div>
              </>
            ) : (
              <button type="button" onClick={() => setConfirm(true)} className="inline-flex h-11 items-center text-[12px] font-medium text-ink hover:underline sm:h-8">
                Unsubscribe
              </button>
            )}
          </div>
        </div>
      </div>
    </li>
  );
}

/** Who copies each listing and what it earned: subscribers, fees accrued and settled, and the creator's net after the marketplace fee. */
function Earned({ rows, e, logos }: { rows: StrategyView[]; e: Earnings; logos: Record<string, string | null> }) {
  const by = new Map<string, { accrued: number; settled: number; net: number | null }>();
  for (const r of e.asCreator.byStrategy) {
    const x = by.get(r.strategyId) ?? { accrued: 0, settled: 0, net: null };
    by.set(r.strategyId, { accrued: x.accrued + r.accruedUsdc, settled: x.settled + r.settledUsdc, net: r.net == null ? x.net : (x.net ?? 0) + r.net });
  }
  const shown = rows.filter((r) => r.status !== "draft" || by.has(r.id));
  const pct = e.marketFeePct ?? rows.find((r) => r.marketFeePct != null)?.marketFeePct ?? null;
  if (shown.length === 0) return <Empty art="follow" title="Nothing listed yet" action={{ label: "Sell a strategy", href: "/strategies/new" }} />;
  return (
    <div className="scroll overflow-x-auto">
      <table className="w-full min-w-[760px] text-[12px]">
        <thead className="text-left text-mute">
          <tr className="h-10 border-b border-line">
            <th className="pl-4 pr-3 font-normal">Listing</th>
            <th className="px-3 text-right font-normal">Copying</th>
            <th className="px-3 text-right font-normal">Price</th>
            <th className="px-3 text-right font-normal">Accrued</th>
            <th className="px-3 text-right font-normal">Settled</th>
            <th className="pl-3 pr-4 text-right font-normal">{pct != null ? `You keep (after ${pct}%)` : "Earned"}</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((s) => {
            const x = by.get(s.id) ?? { accrued: 0, settled: 0, net: null };
            return (
              <tr key={s.id} className="h-[58px] border-b border-line last:border-b-0">
                <td className="max-w-[340px] pl-4 pr-3">
                  <Link href={`/strategies/${encodeURIComponent(s.id)}?tab=subscribers`} className="flex items-center gap-3 hover:underline">
                    <InstrumentMark label={s.instrument.label} kind={s.instrument.kind} logos={logos} size={30} />
                    <span className="truncate text-[13px] font-semibold">{s.title}</span>
                  </Link>
                </td>
                <td className="num px-3 text-right text-[13px] font-semibold">{s.subscribers}</td>
                <td className="whitespace-nowrap px-3 text-right text-ink-2">{priceShort(s.price)}</td>
                <td className="num px-3 text-right">{usd(x.accrued)}</td>
                <td className="num px-3 text-right">{usd(x.settled)}</td>
                <td className="num pl-3 pr-4 text-right font-semibold">{usd(x.net ?? creatorNet(x.accrued + x.settled, pct))}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="px-4 py-3 text-[11px] text-faint">Who copies a listing stays private; only the count is shown.</p>
    </div>
  );
}

/**
 * Pay what you owe one creator: the server builds the USDC transfer unsigned, your wallet signs it, it is sent to the
 * cluster, and the server marks those fees settled only after reading the transfer back. A session that cannot sign
 * says why instead.
 */
function SettleButton({ feeIds, usdc, onDone, blocked }: { feeIds: string[]; usdc: number; onDone: () => void; blocked?: string | null }) {
  const auth = useAuth();
  const [stage, setStage] = useState<"idle" | "preparing" | "signing" | "sending" | "confirming" | "done">("idle");
  const [error, setError] = useState<unknown>(null);
  const [sig, setSig] = useState<string | null>(null);
  async function settle() {
    setError(null);
    try {
      setStage("preparing");
      const plan = await market.prepareSettlement(feeIds);
      setStage("signing");
      const signed = await auth.signPrepared(plan.prepared.transaction);
      setStage("sending");
      if (!SOLANA_RPC) throw new Error("Setup required: NEXT_PUBLIC_SOLANA_RPC");
      const { Connection } = await import("@solana/web3.js");
      const conn = new Connection(SOLANA_RPC, "confirmed");
      const raw = Uint8Array.from(atob(signed), (c) => c.charCodeAt(0));
      const signature = await conn.sendRawTransaction(raw);
      await conn.confirmTransaction({ signature, blockhash: plan.prepared.blockhash, lastValidBlockHeight: plan.prepared.lastValidBlockHeight }, "confirmed");
      setStage("confirming");
      await market.confirmSettlement(feeIds, signature);
      setSig(signature);
      setStage("done");
      onDone();
    } catch (e) {
      setError(e);
      setStage("idle");
    }
  }
  const busy = stage !== "idle" && stage !== "done";
  return (
    <div className="flex flex-col items-end gap-1">
      {stage === "done" ? (
        <span className="inline-flex h-8 items-center gap-1 text-[12px] font-medium text-up">
          <Icon name="check" size={13} /> Settled {sig ? `· ${sig.slice(0, 6)}…` : ""}
        </span>
      ) : (
        <Button size="sm" className="h-8 px-3.5" disabled={busy || !!auth.cannotSign || !!blocked} onClick={() => void settle()} title={blocked ?? auth.cannotSign ?? undefined}>
          {stage === "preparing" ? "Building…" : stage === "signing" ? "Sign in your wallet…" : stage === "sending" ? "Sending…" : stage === "confirming" ? "Checking the chain…" : `Settle ${usd(usdc)}`}
        </Button>
      )}
      {blocked && stage === "idle" ? (
        <span className="max-w-[260px] text-right text-[11px] leading-snug text-warn">{blocked}</span>
      ) : auth.cannotSign && stage === "idle" ? (
        <span className="max-w-[260px] text-right text-[11px] leading-snug text-faint">{auth.cannotSign}</span>
      ) : null}
      {error ? <span className="max-w-[320px] text-right text-[11px] leading-snug text-down">{describe(error).detail}</span> : null}
    </div>
  );
}

function Fees({ e }: { e: Earnings }) {
  const mine = e.asSubscriber.fees;
  const owed = new Map<string, { title: string; ids: string[]; usdc: number; marketFee: number | null }>();
  for (const f of mine) {
    if (f.status !== "accrued") continue;
    const g = owed.get(f.strategyId) ?? { title: f.title, ids: [], usdc: 0, marketFee: null };
    g.ids.push(f.id);
    g.usdc = Math.round((g.usdc + f.usdc) * 1e6) / 1e6;
    if (f.marketFee != null) g.marketFee = Math.round(((g.marketFee ?? 0) + f.marketFee) * 1e6) / 1e6;
    owed.set(f.strategyId, g);
  }
  // A settlement that owes the marketplace a share needs the server's treasury address.
  const treasuryMissing = e.treasuryConfigured === false ? "Setup required: XORR_TREASURY_ADDRESS" : null;
  if (mine.length === 0)
    return (
      <Empty
        art="empty-inbox"
        title="No fees yet"
      />
    );
  return (
    <div className="divide-y divide-line">
      {owed.size > 0 && (
        <div className="p-4 sm:p-5">
          <h2 className="flex items-center gap-1 text-[14px] font-semibold">
            To settle
            <InfoTip label="How settling works" align="left">
              One USDC transfer per creator, signed in your wallet. The fees are marked paid only after the transfer is read back from the chain.
            </InfoTip>
          </h2>
          <ul className="mt-2">
            {[...owed.entries()].map(([id, g]) => (
              <li key={id} className="flex min-h-[60px] items-center justify-between gap-4 border-b border-line py-2 last:border-b-0">
                <div className="min-w-0">
                  <Link href={`/strategies/${encodeURIComponent(id)}`} className="block truncate text-[13px] font-semibold hover:underline">
                    {g.title}
                  </Link>
                  <p className="num mt-0.5 text-[12px] text-mute">
                    {g.ids.length} fee{g.ids.length === 1 ? "" : "s"} accrued · {usd(g.usdc)}
                    {g.marketFee != null && g.marketFee > 0 ? ` · ${usd(g.usdc - g.marketFee)} to the creator, ${usd(g.marketFee)} marketplace fee` : ""}
                  </p>
                </div>
                <SettleButton feeIds={g.ids} usdc={g.usdc} blocked={g.marketFee != null && g.marketFee > 0 ? treasuryMissing : null} onDone={() => void load(KEYS.earnings, market.earnings)} />
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="p-4 sm:p-5">
        <h2 className="text-[14px] font-semibold">Every fee on what you copy</h2>
        {mine.length === 0 ? (
          <p className="mt-2 text-[12px] text-mute">None accrued.</p>
        ) : (
          <div className="scroll mt-2 overflow-x-auto">
            <table className="w-full min-w-[560px] text-[12px]">
              <thead className="text-left text-mute">
                <tr className="h-9 border-b border-line">
                  <th className="pr-3 font-normal">Strategy</th>
                  <th className="px-3 font-normal">Kind</th>
                  <th className="px-3 font-normal">Period</th>
                  <th className="px-3 font-normal">Accrued</th>
                  <th className="px-3 font-normal">Status</th>
                  <th className="pl-3 text-right font-normal">Amount</th>
                </tr>
              </thead>
              <tbody>
                {mine.map((f) => (
                  <tr key={f.id} className="h-10 border-b border-line last:border-b-0">
                    <td className="max-w-[260px] truncate pr-3 font-medium">
                      <Link href={`/strategies/${encodeURIComponent(f.strategyId)}`} className="hover:underline">
                        {f.title}
                      </Link>
                    </td>
                    <td className="px-3 capitalize text-ink-2">{f.kind}</td>
                    <td className="px-3 text-ink-2">{f.period.replace(/^month:/, "Month ")}</td>
                    <td className="num px-3 text-ink-2">{day(f.at)}</td>
                    <td className="px-3">
                      <span className={cx("inline-flex h-[18px] items-center rounded px-1.5 text-[11px] font-medium capitalize", f.status === "settled" ? "bg-select text-ink" : "bg-warn/10 text-warn")}>{f.status}</span>
                    </td>
                    <td className="num pl-3 text-right font-medium">{usd(f.usdc)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function Rows() {
  return (
    <div className="p-4" aria-busy="true">
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex items-center gap-3 border-b border-line py-3 last:border-b-0">
          <Skeleton className="h-9 w-9 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3.5 w-1/3" />
            <Skeleton className="h-3 w-1/2" />
          </div>
          <Skeleton className="h-4 w-14" />
        </div>
      ))}
    </div>
  );
}

export default function MyStrategiesPage() {
  return (
    <Suspense>
      <Mine />
    </Suspense>
  );
}
