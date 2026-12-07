"use client";
// MIT · Copyright (c) 2026 Nivesh Gajengi
/**
 * Radar (2026-12-05): Solana long-tail tokens moving now, scored from CoinGecko, with the agent's pitch for each and a
 * live Jupiter quote. Left, the ranked scan (`GET /market/radar`); right (a sheet on a phone), the chosen token
 * (`GET /market/radar/:mint`): CoinGecko's 7-day hourly prices, why it ranks where it does, its risk flags, the venues
 * and Solana pools it trades in, and the quote. Taking the trade opens XORR's own ticket for the mint with the pitch
 * filled in, signed by the person's wallet. Ask Radar is the agent answering with the same tools, calls shown.
 *
 * Every figure is CoinGecko's or Jupiter's, attributed where it shows. A failed read says so in the source's words.
 */
import Link from "next/link";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Icon } from "@/components/Icon";
import { Badge, Change, Empty, Failure, Skeleton, Sparkline, Star, Tabs, TokenAvatar, cx } from "@/components/ui";
import { compactNumber, compactUsd, pct, price, shortAddress } from "@/lib/format";
import { marketHref } from "@/lib/markets";
import { VERDICT_LABEL, VERDICT_TONE, pitchInSol, radar, thin, type RadarAnswer, type RadarDetail, type RadarSimulation, type RadarRow, type RadarScan } from "@/lib/radar";
import { useApi } from "@/lib/useApi";
import { useNow } from "@/lib/useNow";
import { toggleWatch, useWatchlist } from "@/lib/radarWatch";
import { Attribution, ScoreDial } from "./parts";
import { TrackRecordView } from "./TrackRecord";
import { WatchlistView, useWatchCheck } from "./Watchlist";

const SIZES = [10, 25, 100] as const;
const PROMPTS = ["What's the best long-tail Solana trade right now for $25?", "Which tokens should I avoid today, and why?", "Tell me about the top token on Radar."];

function Row({ r, rank, active, onPick }: { r: RadarRow; rank: number; active: boolean; onPick: () => void }) {
  return (
    <button
      type="button"
      onClick={onPick}
      aria-pressed={active}
      className={cx("flex w-full items-start gap-3 border-b border-line px-3 py-3 text-left transition-colors hover:bg-hover", active && "bg-select")}
    >
      <span className="num w-5 shrink-0 pt-3 text-right text-[11px] text-faint">{rank}</span>
      <TokenAvatar src={r.imageUrl} name={r.symbol} size={40} />
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-[14px] font-semibold">{r.symbol}</span>
          <span className="min-w-0 truncate text-[12px] text-mute">{r.name}</span>
          {r.trendingRank != null && (
            <Badge tone="ink" className="shrink-0">
              <Icon name="flame" size={9} /> #{r.trendingRank}
            </Badge>
          )}
        </span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px]">
          <span className="num text-ink-2">{price(r.priceUsd)}</span>
          <Change value={r.change1hPct}>{pct(r.change1hPct, 1)} 1h</Change>
          <Change value={r.change24hPct}>{pct(r.change24hPct, 1)} 24h</Change>
          <span className="num text-faint">L {compactUsd(r.liquidityUsd)}</span>
        </span>
        <span className="mt-1 block truncate text-[12px] text-ink-2">{r.reasons.length ? r.reasons.slice(0, 2).join(" · ") : r.pitch.line}</span>
        {r.flags.length > 0 && (
          <span className="mt-1 flex flex-wrap gap-1">
            {r.flags.slice(0, 2).map((f) => (
              <Badge key={f.code} tone={f.severe ? "down" : "warn"}>
                <Icon name="alert" size={9} /> {f.text}
              </Badge>
            ))}
          </span>
        )}
      </span>
      <span className="flex shrink-0 flex-col items-center gap-1">
        <ScoreDial score={r.score} verdict={r.verdict} />
        <Badge tone={VERDICT_TONE[r.verdict]}>{VERDICT_LABEL[r.verdict]}</Badge>
      </span>
    </button>
  );
}

function ListSkeleton() {
  return (
    <div aria-label="Scanning CoinGecko">
      {Array.from({ length: 7 }, (_, i) => (
        <div key={i} className="flex gap-3 border-b border-line px-3 py-3">
          <Skeleton className="h-10 w-10" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3.5 w-36" />
            <Skeleton className="h-3 w-52" />
            <Skeleton className="h-3 w-44" />
          </div>
          <Skeleton className="h-10 w-10 rounded-full" />
        </div>
      ))}
    </div>
  );
}

function Fact({ label, value, tone }: { label: string; value: string; tone?: "up" | "down" }) {
  return (
    <div className="min-w-0 rounded-md bg-raise px-2.5 py-2">
      <p className="text-[10px] uppercase tracking-wide text-faint">{label}</p>
      <p className={cx("num mt-0.5 truncate text-[13px] font-semibold", tone === "up" ? "text-up" : tone === "down" ? "text-down" : "text-ink")}>{value}</p>
    </div>
  );
}

function SimResult({ s, symbol }: { s: RadarSimulation; symbol: string }) {
  return (
    <div className="mt-3 rounded-md bg-bg p-2.5 text-[12px]">
      <p className="flex items-center justify-between gap-2 font-semibold">
        <span className={cx("inline-flex items-center gap-1.5", s.ok ? "text-up" : "text-down")}>
          <Icon name={s.ok ? "check" : "alert"} size={12} /> {s.ok ? "Executes on mainnet" : "Would fail on mainnet"}
        </span>
        <span className="num text-[11px] font-normal text-faint">slot {s.slot.toLocaleString("en-US")}</span>
      </p>
      {s.error && <p className="mt-1 break-all text-[11px] text-down">{s.error}</p>}
      <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[11px]">
        <dt className="text-faint">Trade</dt>
        <dd className="num min-w-0 truncate">${s.inUsdc} USDC → {symbol} · {s.route.join(" → ") || "—"}</dd>
        <dt className="text-faint">Compute</dt>
        <dd className="num">{s.unitsConsumed != null ? `${s.unitsConsumed.toLocaleString("en-US")} CU` : "—"}</dd>
        <dt className="text-faint">Programs</dt>
        <dd className="min-w-0 truncate">{s.programs.map((n) => (n.length >= 32 ? shortAddress(n) : n)).join(", ")}</dd>
        <dt className="text-faint">As</dt>
        <dd className="min-w-0 truncate">
          <a href={`https://solscan.io/account/${s.wallet}`} target="_blank" rel="noreferrer" className="num text-ink-2 hover:text-ink">
            {shortAddress(s.wallet)}
          </a>{" "}
          <span className="text-faint">public wallet</span>
        </dd>
        <dt className="text-faint">Tx sha256</dt>
        <dd className="num min-w-0 truncate text-faint">{s.txSha256}</dd>
      </dl>
    </div>
  );
}

function ShareButton({ r }: { r: RadarRow }) {
  const [copied, setCopied] = useState(false);
  const share = async () => {
    const url = `${window.location.origin}/radar/card/${r.mint}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: `${r.symbol} on XORR Radar`, text: r.pitch.line, url });
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
      }
    }
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2_000);
  };
  return (
    <button type="button" onClick={() => void share()} className="hit inline-flex h-8 items-center gap-1 rounded-full px-2 text-[12px] font-semibold text-mute hover:text-ink" aria-label={`Share ${r.symbol}'s Radar card`}>
      <Icon name={copied ? "check" : "share"} size={14} />
      {copied && <span>Copied</span>}
    </button>
  );
}

function Detail({ mint, sizeUsd, fallback, onClose }: { mint: string; sizeUsd: number; fallback?: RadarRow; onClose?: () => void }) {
  const [partial, setPartial] = useState(false);
  const q = useApi<RadarDetail>(`radar:${mint}:${sizeUsd}`, () => radar.token(mint, sizeUsd), { staleMs: 60_000, retryMs: 15_000, refreshMs: partial ? 30_000 : undefined });
  const d = q.data;
  if (d && Boolean(d.notes?.length) !== partial) setPartial(Boolean(d.notes?.length));
  const simKey = `${mint}:${sizeUsd}`;
  const [simState, setSim] = useState<{ key: string; busy: boolean; result?: RadarSimulation; error?: unknown }>({ key: "", busy: false });
  const sim = simState.key === simKey ? simState : { busy: false, result: undefined, error: undefined };
  const dryRun = async () => {
    setSim({ key: simKey, busy: true });
    try {
      setSim({ key: simKey, busy: false, result: await radar.simulate(mint, sizeUsd) });
    } catch (error) {
      setSim({ key: simKey, busy: false, error });
    }
  };
  const r = d?.row ?? fallback;
  const watchlist = useWatchlist();
  const watched = Boolean(r && watchlist.items.some((i) => i.mint === r.mint));
  if (!r) return q.error ? <Failure error={q.error} onRetry={q.reload} /> : <Skeleton className="m-4 h-64" />;
  const sol = d ? pitchInSol(r.pitch.sizeUsd, d.solUsd) : null;
  const quote = d?.quote;
  const points = d ? thin(d.chart) : null;
  const flowTotal = (r.buyersH1 ?? 0) + (r.sellersH1 ?? 0);
  return (
    <div className="flex flex-col gap-4 p-4">
      <div className="flex items-start gap-3">
        <TokenAvatar src={r.imageUrl} name={r.symbol} size={48} />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2">
            <span className="text-[18px] font-semibold">{r.symbol}</span>
            <Badge tone={VERDICT_TONE[r.verdict]}>{VERDICT_LABEL[r.verdict]}</Badge>
          </p>
          <p className="truncate text-[12px] text-mute">
            {r.name} · {shortAddress(r.mint, 4)}
            {r.marketCapRank != null && ` · rank ${r.marketCapRank} on CoinGecko`}
          </p>
        </div>
        <ScoreDial score={r.score} verdict={r.verdict} size={52} />
        <span className="flex flex-col items-center gap-1">
          <Star on={watched} onToggle={() => toggleWatch(r)} label={r.symbol} className="h-8 w-8" />
          <ShareButton r={r} />
        </span>
        {onClose && (
          <button type="button" onClick={onClose} className="hit -mr-1 text-mute hover:text-ink" aria-label="Close">
            <Icon name="close" size={18} />
          </button>
        )}
      </div>

      <div className="rounded-lg border border-line-strong bg-raise/60 p-3">
        <p className="flex items-center gap-1.5 text-[11px] uppercase tracking-wide text-lavender">
          <Icon name="robot" size={12} /> The agent says
        </p>
        <p className="mt-1.5 text-[15px] leading-snug text-ink">{r.pitch.line}</p>
      </div>

      <div>
        <div className="flex items-baseline justify-between">
          <p className="num text-[22px] font-semibold">{price(r.priceUsd)}</p>
          <p className="text-[12px]">
            <Change value={r.change7dPct}>{pct(r.change7dPct, 1)}</Change> <span className="text-faint">7 days</span>
          </p>
        </div>
        <div className="mt-2">
          {points && points.length > 1 ? (
            <Sparkline points={points} width={560} height={120} className="h-auto w-full" title={`${r.symbol} hourly price, 7 days, CoinGecko`} />
          ) : d ? (
            <p className="flex h-[120px] items-center justify-center gap-2 rounded-md bg-raise px-4 text-center text-[12px] text-mute">
              <span className="live-dot h-1.5 w-1.5 shrink-0 rounded-full bg-warn" />
              {d.notes[0] ?? "CoinGecko sent no price history"}
            </p>
          ) : q.error ? (
            <Failure error={q.error} onRetry={q.reload} compact retrying={q.retryAt != null} />
          ) : (
            <Skeleton className="h-[120px] w-full" />
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <Fact label="Market cap" value={compactUsd(r.marketCapUsd)} />
        <Fact label="FDV" value={compactUsd(r.fdvUsd)} />
        <Fact label="24h volume" value={compactUsd(r.volume24hUsd)} />
        <Fact label="Pool liquidity" value={compactUsd(r.liquidityUsd)} />
        <Fact label="24h" value={pct(r.change24hPct, 1)} tone={(r.change24hPct ?? 0) >= 0 ? "up" : "down"} />
        <Fact label="Buyers / sellers 1h" value={flowTotal ? `${r.buyersH1} / ${r.sellersH1}` : "—"} />
      </div>

      <section>
        <h3 className="text-[12px] font-semibold text-ink">Why it ranks here</h3>
        {r.reasons.length ? (
          <ul className="mt-1.5 space-y-1">
            {r.reasons.map((x) => (
              <li key={x} className="flex items-start gap-2 text-[13px] text-ink-2">
                <Icon name="check" size={12} className="mt-1 shrink-0 text-up" /> {x}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-[12px] text-mute">No signal fired: nothing in CoinGecko&apos;s figures is pushing it today.</p>
        )}
        {r.flags.length > 0 && (
          <ul className="mt-2 space-y-1">
            {r.flags.map((f) => (
              <li key={f.code} className={cx("flex items-start gap-2 text-[13px]", f.severe ? "text-down" : "text-warn")}>
                <Icon name="alert" size={12} className="mt-1 shrink-0" /> {f.text}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-lg bg-raise p-3">
        <p className="flex items-center justify-between text-[12px] font-semibold">
          <span>Jupiter quote · Solana mainnet</span>
          {quote && !("error" in quote) && quote.contextSlot != null && <span className="num text-[11px] font-normal text-faint">slot {quote.contextSlot.toLocaleString("en-US")}</span>}
        </p>
        {!quote ? (
          <Skeleton className="mt-2 h-10 w-full" />
        ) : "error" in quote ? (
          <p className="mt-1.5 text-[12px] text-warn">{quote.error}</p>
        ) : (
          <div className="mt-1.5 text-[13px]">
            <p className="num">
              ${quote.inUsdc} USDC → <span className="font-semibold">{quote.outUi != null ? compactNumber(quote.outUi) : quote.outAmount}</span> {r.symbol}
            </p>
            <p className="mt-0.5 text-[11px] text-mute">
              impact {quote.priceImpactPct != null ? `${quote.priceImpactPct.toFixed(3)}%` : "—"} · route {quote.route.join(" → ") || "—"} · 1% slippage cap · a read, nothing signed
            </p>
          </div>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Link
            href={`${marketHref("memes", r.mint)}${sol ? `?buy=${sol}` : ""}#ticket`}
            className={cx(
              "press inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-[13px] font-semibold hover:brightness-110",
              r.verdict === "take" ? "bg-up text-black" : "bg-btn text-btn-ink",
            )}
          >
            <Icon name="bolt" size={12} /> {r.verdict === "take" ? `Take it: buy $${r.pitch.sizeUsd}` : `Open the ticket`}
          </Link>
          <button
            type="button"
            onClick={dryRun}
            disabled={sim.busy || !quote || "error" in quote}
            className="press inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold text-ink-2 hover:text-ink disabled:opacity-40"
          >
            <Icon name="pulse" size={12} /> {sim.busy ? "Simulating…" : "Dry-run on mainnet"}
          </button>
          <span className="w-full text-[11px] text-faint">{sol ? `${sol} SOL on XORR's ticket · you sign` : "You set the size and sign on the ticket"}</span>
        </div>
        {sim.error != null && <Failure compact error={sim.error} className="mt-3" />}
        {sim.result && <SimResult s={sim.result} symbol={r.symbol} />}
      </section>

      {d && d.venues.length > 0 && (
        <section>
          <h3 className="text-[12px] font-semibold">Where it trades · CoinGecko tickers</h3>
          <div className="mt-1.5 divide-y divide-line rounded-md border border-line">
            {d.venues.slice(0, 6).map((v) => (
              <div key={`${v.market}${v.pair}`} className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-[12px]">
                <span className="min-w-0 truncate">
                  {v.market} <span className="text-faint">{v.pair}</span>
                </span>
                <span className="num shrink-0 text-ink-2">
                  {compactUsd(v.volumeUsd)}
                  {v.trust && <span className={cx("ml-2 inline-block h-1.5 w-1.5 rounded-full", v.trust === "green" ? "bg-up" : v.trust === "yellow" ? "bg-warn" : "bg-down")} title={`CoinGecko trust score: ${v.trust}`} />}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {d && d.pools.length > 0 && (
        <section>
          <h3 className="text-[12px] font-semibold">Solana pools · CoinGecko onchain</h3>
          <div className="mt-1.5 divide-y divide-line rounded-md border border-line">
            {d.pools.map((p) => (
              <a key={p.address} href={`https://www.geckoterminal.com/solana/pools/${p.address}`} target="_blank" rel="noreferrer" className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-[12px] hover:bg-hover">
                <span className="min-w-0 truncate">
                  {p.name} <span className="text-faint">{p.dex}</span>
                </span>
                <span className="num shrink-0 text-ink-2">
                  L {compactUsd(p.liquidityUsd)} · <span className="text-up">{p.h24.buys ?? "—"}</span>/<span className="text-down">{p.h24.sells ?? "—"}</span> 24h
                </span>
              </a>
            ))}
          </div>
        </section>
      )}

      {d?.about.description && <p className="text-[12px] leading-relaxed text-mute">{d.about.description}</p>}
      <Attribution source={d?.source} at={d?.at} />
    </div>
  );
}

function AskRadar({ sizeUsd }: { sizeUsd: number }) {
  const [log, setLog] = useState<{ q: string; a?: RadarAnswer; error?: unknown }[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [log]);
  async function send(q: string) {
    const question = q.trim();
    if (!question || busy) return;
    setText("");
    setBusy(true);
    const history = log.flatMap((x) => (x.a ? [{ role: "user" as const, text: x.q }, { role: "assistant" as const, text: `${x.a.toolCalls.map((t) => `[tool ${t.name}: ${t.summary}]`).join("\n")}\n${x.a.answer}`.trim().slice(0, 2000) }] : []));
    setLog((l) => [...l, { q: question }]);
    try {
      const a = await radar.ask(question.includes("$") ? question : `${question} (trade size $${sizeUsd})`, history);
      setLog((l) => l.map((x, i) => (i === l.length - 1 ? { ...x, a } : x)));
    } catch (error) {
      setLog((l) => l.map((x, i) => (i === l.length - 1 ? { ...x, error } : x)));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="flex flex-col border-b border-line">
      <div className="flex items-center gap-2 px-3 pt-3">
        <Icon name="robot" size={14} className="text-lavender" />
        <h2 className="text-[13px] font-semibold">Ask Radar</h2>
      </div>
      <div className="max-h-[360px] space-y-3 overflow-y-auto px-3 py-3">
        {log.length === 0 && (
          <div className="flex flex-wrap gap-1.5">
            {PROMPTS.map((p) => (
              <button key={p} type="button" onClick={() => send(p)} className="rounded-full border border-line-strong px-3 py-1.5 text-left text-[12px] text-ink-2 hover:bg-hover hover:text-ink">
                {p}
              </button>
            ))}
          </div>
        )}
        {log.map((x, i) => (
          <div key={i} className="space-y-1.5">
            <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-raise px-3 py-2 text-[13px]">{x.q}</p>
            {!x.a && !x.error && (
              <p className="flex items-center gap-2 text-[12px] text-mute">
                <span className="live-dot h-1.5 w-1.5 rounded-full bg-lavender" /> Calling Radar…
              </p>
            )}
            {x.a?.toolCalls.map((t, j) => (
              <p key={j} className={cx("flex items-start gap-1.5 rounded-md bg-white/[0.03] px-2 py-1 font-mono text-[11px]", t.ok ? "text-ink-2" : "text-warn")}>
                <Icon name="layers" size={11} className="mt-0.5 shrink-0" />
                <span className="min-w-0 break-words">
                  {t.name}({Object.entries(t.input).map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join(", ")}) → {t.summary}
                </span>
              </p>
            ))}
            {x.a && <p className="whitespace-pre-line text-[13px] leading-relaxed text-ink">{x.a.answer}</p>}
            {x.error != null && <Failure error={x.error} compact />}
          </div>
        ))}
        <div ref={end} />
      </div>
      <form
        className="flex gap-2 border-t border-line p-3"
        onSubmit={(e) => {
          e.preventDefault();
          void send(text);
        }}
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={500}
          placeholder="Ask about any Solana token…"
          aria-label="Ask Radar"
          className="h-10 min-w-0 flex-1 rounded-full bg-raise px-4 text-[13px] text-ink outline-none placeholder:text-faint focus-visible:outline focus-visible:outline-2 focus-visible:outline-lavender"
        />
        <button type="submit" disabled={busy || !text.trim()} className="press inline-flex h-10 items-center gap-1 rounded-full bg-btn px-4 text-[13px] font-semibold text-btn-ink disabled:opacity-40" aria-label="Send">
          <Icon name="send" size={13} />
        </button>
      </form>
    </section>
  );
}

type View = "scan" | "watch" | "record";

export default function RadarPage() {
  return (
    <Suspense>
      <Radar />
    </Suspense>
  );
}

function Radar() {
  const params = useSearchParams();
  const [view, setView] = useState<View>(() => (params.get("view") === "watch" ? "watch" : params.get("view") === "record" ? "record" : "scan"));
  const watchlist = useWatchlist();
  const check = useWatchCheck();
  const now = useNow();
  const fresh = watchlist.feed.some((a) => now - Date.parse(a.at) < 3_600_000);
  const [sizeUsd, setSizeUsd] = useState<number>(25);
  const [picked, setPicked] = useState<string | null>(() => params.get("t"));
  const [sheet, setSheet] = useState(false);
  const s = useApi<RadarScan>(`radar:scan:${sizeUsd}`, () => radar.scan(sizeUsd), { refreshMs: 120_000, staleMs: 60_000, retryMs: 15_000, persist: 10 * 60_000 });
  const rows = useMemo(() => s.data?.rows ?? [], [s.data]);
  const current = picked ?? rows[0]?.mint ?? null;
  const currentRow = rows.find((r) => r.mint === current);
  const takes = rows.filter((r) => r.verdict === "take").length;
  const pick = (mint: string) => {
    setPicked(mint);
    setSheet(true);
  };

  return (
    <div className="mx-auto w-full max-w-[1280px] px-4 pb-24 pt-4 sm:px-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 text-[22px] font-semibold">
            <Icon name="target" size={20} className="text-lavender" /> Radar
          </h1>
        </div>
        <div className="flex items-center gap-1 rounded-full bg-raise p-1" role="group" aria-label="Trade size">
          {SIZES.map((n) => (
            <button key={n} type="button" onClick={() => setSizeUsd(n)} aria-pressed={sizeUsd === n} className={cx("num h-8 rounded-full px-3 text-[12px] font-semibold", sizeUsd === n ? "bg-btn text-btn-ink" : "text-ink-2 hover:text-ink")}>
              ${n}
            </button>
          ))}
        </div>
      </header>

      {s.data && (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-mute">
          <span>
            <span className="num font-semibold text-ink">{s.data.counts.trending}</span> trending on CoinGecko · <span className="num font-semibold text-ink">{s.data.counts.trendingOnSolana}</span> native to Solana
          </span>
          <span>
            <span className="num font-semibold text-ink">{s.data.counts.categoryCoins}</span> Solana coins read · <span className="num font-semibold text-ink">{s.data.counts.withPools}</span> with pool data
          </span>
          <span>
            <span className={cx("num font-semibold", takes ? "text-up" : "text-ink")}>{takes}</span> {takes === 1 ? "trade" : "trades"} worth taking
          </span>
        </div>
      )}

      <Tabs
        value={view}
        onChange={setView}
        kind="underline"
        className="mt-3 border-b border-line"
        items={[
          { value: "scan", label: "Scan" },
          {
            value: "watch",
            label: (
              <span className="inline-flex items-center gap-1.5">
                Watchlist
                {watchlist.items.length > 0 && <span className="num rounded-full bg-raise px-1.5 text-[11px] text-ink-2">{watchlist.items.length}</span>}
                {fresh && <span className="h-1.5 w-1.5 rounded-full bg-up" aria-label="New alert" />}
              </span>
            ),
          },
          { value: "record", label: "Track record" },
        ]}
      />

      <div className="mt-4 grid gap-px overflow-hidden rounded-panel bg-line lg:grid-cols-[minmax(0,1fr)_minmax(0,460px)]">
        <section className="min-w-0 bg-panel">
          {view === "watch" ? (
            <WatchlistView check={check} current={current} onPick={pick} />
          ) : view === "record" ? (
            <TrackRecordView onPick={pick} />
          ) : (
            <>
          <AskRadar sizeUsd={sizeUsd} />
          {s.data ? (
            rows.length ? (
              rows.map((r, i) => (
                <Row
                  key={r.mint}
                  r={r}
                  rank={i + 1}
                  active={r.mint === current}
                  onPick={() => pick(r.mint)}
                />
              ))
            ) : (
              <Empty icon="target" title="Nothing on the radar" detail="CoinGecko returned no Solana long-tail tokens with trading today." />
            )
          ) : s.error ? (
            <Failure error={s.error} onRetry={s.reload} retrying={s.retryAt != null} />
          ) : (
            <ListSkeleton />
          )}
          <div className="px-3 py-3">
            <Attribution source={s.data?.source} at={s.data?.at} />
          </div>
            </>
          )}
        </section>

        <aside className="hidden min-w-0 bg-panel lg:block">
          <div className="sticky top-0 max-h-[calc(100vh-80px)] overflow-y-auto">{current ? <Detail key={`${current}${sizeUsd}`} mint={current} sizeUsd={sizeUsd} fallback={currentRow} /> : !s.error && <Skeleton className="m-4 h-64" />}</div>
        </aside>
      </div>

      {sheet && current && (
        <div className="fixed inset-0 z-50 flex items-end bg-black/60 lg:hidden" role="dialog" aria-modal="true" aria-label={`${currentRow?.symbol ?? "Token"} on Radar`} onClick={() => setSheet(false)}>
          <div className="max-h-[88vh] w-full overflow-y-auto rounded-t-2xl bg-panel" onClick={(e) => e.stopPropagation()}>
            <Detail key={`${current}${sizeUsd}m`} mint={current} sizeUsd={sizeUsd} fallback={currentRow} onClose={() => setSheet(false)} />
          </div>
        </div>
      )}
    </div>
  );
}
