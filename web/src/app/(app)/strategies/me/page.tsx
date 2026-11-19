"use client";
/**
 * My strategies and earnings on the web (2026-11-19), as the phone's `app/market/me.tsx`: what you made and how it is doing
 * live, what you earn from it, what you follow with a way to stop, and every fee on either side. Earnings are fees accrued
 * and settled as the executor counts them (`/me/strategy-earnings`); settling is a USDC transfer the subscriber signs,
 * which this page does not pretend to do for anyone.
 */
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { Icon } from "@/components/Icon";
import { Button, Empty, Failure, Skeleton, cx } from "@/components/ui";
import { describe } from "@/lib/errors";
import { signedUsd, usd } from "@/lib/format";
import { load, useApi } from "@/lib/useApi";
import {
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

type Tab = "made" | "following" | "fees";

const STATUS: Record<StrategyView["status"], { label: string; cls: string }> = {
  draft: { label: "Draft", cls: "bg-white/[0.06] text-mute" },
  listed: { label: "Listed", cls: "bg-peri-tint text-peri" },
  unlisted: { label: "Unlisted", cls: "bg-white/[0.06] text-mute" },
};

const toneCls = (n: number) => (n > 0 ? "text-up" : n < 0 ? "text-down" : "text-ink-2");

function Mine() {
  const params = useSearchParams();
  const router = useRouter();
  const raw = params.get("tab");
  const tab: Tab = raw === "following" || raw === "fees" ? raw : "made";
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
          <p className="mt-1 text-[13px] text-mute">What you made, what it earns, and what you follow.</p>
        </div>
        <Link href="/strategies/new" className="inline-flex h-11 items-center gap-1.5 rounded-full bg-btn px-5 text-[14px] font-semibold text-btn-ink hover:bg-btn-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-peri/60">
          <Icon name="plus" size={16} /> List a strategy
        </Link>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,1fr))]">
        <section aria-label="Earned as a creator" className="relative col-span-2 overflow-hidden rounded-panel bg-lavender p-5 text-btn-ink lg:col-span-1">
          <img src="/art/icons/gem.png" alt="" width={88} height={88} className="pointer-events-none absolute -right-2 -top-2 h-[88px] w-[88px] object-contain opacity-90" />
          <p className="text-[12px] font-medium opacity-70">Earned as a creator</p>
          {earnings.error && !e ? (
            <p className="mt-2 text-[13px] font-medium">{describe(earnings.error).detail}</p>
          ) : (
            <>
              <p className="num mt-1 text-[34px] font-semibold leading-none tracking-tight">{e ? usd(e.asCreator.accruedUsdc + e.asCreator.settledUsdc) : <Skeleton className="h-8 w-32 bg-black/10" />}</p>
              <p className="num mt-2 text-[12px] font-medium opacity-70">{e ? `${usd(e.asCreator.settledUsdc)} settled · ${usd(e.asCreator.accruedUsdc)} accrued` : " "}</p>
            </>
          )}
        </section>
        <Tile label="You owe" value={e ? usd(e.asSubscriber.owedUsdc) : null} sub="Fees accrued on what you follow" failed={!!earnings.error && !e} />
        <Tile label="Made" value={mine.data ? String(made.length) : null} sub={mine.data ? `${listed} listed · ${drafts} draft${drafts === 1 ? "" : "s"} · ${subscribers} subscriber${subscribers === 1 ? "" : "s"}` : "Your strategies"} failed={!!mine.error && !mine.data} />
        <Tile
          label="Following"
          value={subs.data ? String(following.length) : null}
          sub={subs.data ? (following.length ? <>Paper P&amp;L <span className={toneCls(paper)}>{signedUsd(paper)}</span></> : "Nothing yet") : "Subscriptions"}
          failed={!!subs.error && !subs.data}
        />
      </div>
      <p className="mt-2 px-1 text-[12px] leading-relaxed text-faint">
        Fees accrue as subscribers follow. Settling them is a USDC transfer the subscriber signs; nothing is sent for anyone.
      </p>

      <section className="mt-5 overflow-hidden rounded-panel bg-panel">
        <div role="tablist" aria-label="My strategies" className="scroll flex overflow-x-auto border-b border-line px-2">
          {(
            [
              ["made", "Made", mine.data ? made.length : null],
              ["following", "Following", subs.data ? following.length : null],
              ["fees", "Fees", e ? fees.length + e.asCreator.byStrategy.length : null],
            ] as const
          ).map(([v, label, n]) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={tab === v}
              onClick={() => setTab(v)}
              className={cx(
                "relative inline-flex h-12 shrink-0 items-center gap-1.5 px-4 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-peri/60",
                tab === v ? "text-ink" : "text-mute hover:text-ink",
              )}
            >
              {label}
              {n !== null && <span className="num rounded-full bg-white/[0.06] px-1.5 text-[11px] text-ink-2">{n}</span>}
              {tab === v && <span className="absolute inset-x-3 -bottom-px h-[2px] rounded bg-peri" />}
            </button>
          ))}
        </div>

        {tab === "made" ? (
          mine.error && !mine.data ? (
            <Failure error={mine.error} onRetry={mine.reload} />
          ) : !mine.data ? (
            <Rows />
          ) : made.length === 0 ? (
            <Empty
              art="strategy-market"
              title="Nothing made yet"
              detail="Describe a strategy in a sentence, backtest it and list it. Its live record starts the moment it is listed."
              action={{ label: "List a strategy", href: "/strategies/new" }}
            />
          ) : (
            <MadeList rows={made} logos={logos} earnedBy={earnedBy} />
          )
        ) : tab === "following" ? (
          subs.error && !subs.data ? (
            <Failure error={subs.error} onRetry={subs.reload} />
          ) : !subs.data ? (
            <Rows />
          ) : following.length === 0 ? (
            <Empty
              art="follow"
              title="Not following anything"
              detail="Subscribe to a listing and its signals come to you as proposals, inside the budget and limits you set."
              action={{ label: "Browse the market", href: "/strategies" }}
            />
          ) : (
            <ul>
              {following.map((s) => (
                <FollowRow key={s.id} s={s} logos={logos} />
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
              <th className="px-3 text-right font-normal">Forward return</th>
              <th className="px-3 text-right font-normal">Subscribers</th>
              <th className="px-3 text-right font-normal">Price</th>
              <th className="px-3 text-right font-normal">Earned</th>
              <th className="pl-3 pr-4">
                <span className="sr-only">Open</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((s) => {
              const st = STATUS[s.status];
              const live = s.status !== "draft" && s.forward.daysLive > 0;
              return (
                <tr key={s.id} onClick={() => router.push(`/strategies/${encodeURIComponent(s.id)}`)} className="h-[62px] cursor-pointer border-b border-line transition-colors last:border-b-0 hover:bg-hover">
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
        {rows.map((s) => {
          const st = STATUS[s.status];
          const live = s.status !== "draft" && s.forward.daysLive > 0;
          return (
            <li key={s.id} className="relative border-b border-line px-4 py-3.5 last:border-b-0">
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

function FollowRow({ s, logos }: { s: MySubscription; logos: Record<string, string | null> }) {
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
    <li className="border-b border-line px-4 py-4 last:border-b-0 sm:px-5">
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
          <p className="mt-2 text-[12px] leading-relaxed text-mute">{latest ? `Last signal, ${day(latest.at)}: ${latest.detail}` : "No signal since you subscribed."}</p>
          {error ? (
            <p role="alert" className="mt-2 text-[12px] text-down">
              {describe(error).detail}
            </p>
          ) : null}
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            {confirm ? (
              <>
                <span className="text-[12px] text-ink-2">Stop following? No more signals will come; anything already bought stays in your wallet.</span>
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
              <button type="button" onClick={() => setConfirm(true)} className="inline-flex h-11 items-center text-[12px] font-medium text-peri hover:underline sm:h-8">
                Unsubscribe
              </button>
            )}
          </div>
        </div>
      </div>
    </li>
  );
}

function Fees({ e }: { e: Earnings }) {
  const mine = e.asSubscriber.fees;
  const made = e.asCreator.byStrategy;
  if (mine.length === 0 && made.length === 0)
    return (
      <Empty
        art="empty-inbox"
        title="No fees yet"
        detail="A monthly price accrues when someone subscribes; a share of profit accrues on a closed trade above their high-water mark."
      />
    );
  return (
    <div className="divide-y divide-line">
      {made.length > 0 && (
        <div className="p-4 sm:p-5">
          <h2 className="text-[14px] font-semibold">Earned, by strategy</h2>
          <div className="scroll mt-2 overflow-x-auto">
            <table className="w-full min-w-[520px] text-[12px]">
              <thead className="text-left text-mute">
                <tr className="h-9 border-b border-line">
                  <th className="pr-3 font-normal">Strategy</th>
                  <th className="px-3 font-normal">Kind</th>
                  <th className="px-3 text-right font-normal">Subscribers</th>
                  <th className="px-3 text-right font-normal">Accrued</th>
                  <th className="pl-3 text-right font-normal">Settled</th>
                </tr>
              </thead>
              <tbody>
                {made.map((r) => (
                  <tr key={`${r.strategyId}:${r.kind}`} className="h-10 border-b border-line last:border-b-0">
                    <td className="max-w-[300px] truncate pr-3 font-medium">
                      <Link href={`/strategies/${encodeURIComponent(r.strategyId)}`} className="hover:underline">
                        {r.title}
                      </Link>
                    </td>
                    <td className="px-3 capitalize text-ink-2">{r.kind}</td>
                    <td className="num px-3 text-right">{r.subscribers}</td>
                    <td className="num px-3 text-right">{usd(r.accruedUsdc)}</td>
                    <td className="num pl-3 text-right">{usd(r.settledUsdc)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <div className="p-4 sm:p-5">
        <h2 className="text-[14px] font-semibold">Fees on what you follow</h2>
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
                      <span className={cx("inline-flex h-[18px] items-center rounded px-1.5 text-[11px] font-medium capitalize", f.status === "settled" ? "bg-peri-tint text-peri" : "bg-warn/10 text-warn")}>{f.status}</span>
                    </td>
                    <td className="num pl-3 text-right font-medium">{usd(f.usdc)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-[11px] leading-relaxed text-faint">Paying an accrued fee is a USDC transfer to the creator that you sign in your own wallet. Nothing is sent for you.</p>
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
