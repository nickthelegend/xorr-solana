"use client";
/**
 * Predict: one grid of prediction markets across every venue the server lists (`GET /predict/markets`: Jupiter, the
 * pm-AMM, Triad and World), laid out the way Polymarket lists them: an event with several outcomes is one card with its
 * likeliest outcomes, a lone Yes/No market is a card with its chance. Topic tabs come from the venues' own categories;
 * venue chips filter by venue, with each venue's count or what it needs. XORR Markets (`/predict/ours`) is a devnet
 * preview. World is read-only through XORR, so its markets point to world.xyz instead of offering a ticket.
 *
 * The listing is kept in this browser (useApi `persist`): the venues' first scan can take the server many seconds, so
 * a return visit draws the last listing at once, says how old it is, and refreshes behind it.
 */
import Link from "next/link";
import { PredictionHoldings } from "@/components/PredictionHoldings";
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { Empty, Failure, Skeleton, Ticker, cx, Mark } from "@/components/ui";
import { compactUsd, duration } from "@/lib/format";
import {
  VENUE_LABEL,
  cardFacts,
  groupCards,
  venueRows,
  xorrRows,
  type PredictCard,
  type PredictRow,
  type PredictSource,
} from "@/lib/predict";
import { usePref } from "@/lib/prefs";
import { cents } from "@/lib/prices";
import { useApi } from "@/lib/useApi";
import { useNow } from "@/lib/useNow";
import { xorr } from "@/lib/xorr";
import { VenueLogo } from "@/components/VenueLogo";

type Chip = "all" | PredictSource;
const CHIPS: Chip[] = ["all", "triad", "jupiter", "pmamm", "world", "xorr"];
type View = "trending" | "new" | "ending" | "all";
const VIEWS: { value: View; label: string }[] = [
  { value: "trending", label: "Trending" },
  { value: "new", label: "New" },
  { value: "ending", label: "Ending soon" },
  { value: "all", label: "All" },
];
const TOPIC_LABEL: Record<string, string> = { politics: "Politics", sports: "Sports", crypto: "Crypto", culture: "Culture", economics: "Economics", tech: "Tech" };
const WORLD_URL = "https://world.xyz";
const PAGE = 24;

/** A venue's own logo (XORR Markets wears the XORR mark), 2026-11-19. */
function VenueGlyph({ source, size }: { source: PredictSource; size: number }) {
  return source === "xorr" ? <Mark size={size} /> : <VenueLogo venue={source} size={size} round />;
}

function shortDate(ms: number) {
  return new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", year: new Date(ms).getFullYear() !== new Date().getFullYear() ? "numeric" : undefined });
}

function topicLabel(t: string) {
  return TOPIC_LABEL[t] ?? t.charAt(0).toUpperCase() + t.slice(1);
}

function hrefOf(r: PredictRow, side?: "yes" | "no") {
  const q = new URLSearchParams();
  if (r.source === "xorr") q.set("source", "xorr");
  if (side) q.set("side", side);
  const s = q.toString();
  return `/predict/${r.venue}/${encodeURIComponent(r.market)}${s ? `?${s}` : ""}`;
}

/** A half-ring chance gauge, as Polymarket draws a binary market's odds: the figure sits inside the ring's opening. */
function Gauge({ yes }: { yes: number | null }) {
  const p = yes == null ? null : Math.max(0, Math.min(100, yes));
  const r = 28;
  const len = Math.PI * r;
  const color = p == null ? "var(--color-faint)" : "var(--color-lavender)";
  const arc = `M6 34a${r} ${r} 0 0 1 ${2 * r} 0`;
  return (
    <div className="relative flex w-[68px] shrink-0 flex-col items-center" title={p == null ? "The venue publishes no price here" : "Chance, from the Yes price"}>
      <svg width="68" height="38" viewBox="0 0 68 38" aria-hidden>
        <path d={arc} fill="none" stroke="rgb(255 255 255 / 0.08)" strokeWidth="5" strokeLinecap="round" />
        {p != null && <path d={arc} fill="none" stroke={color} strokeWidth="5" strokeLinecap="round" strokeDasharray={`${(p / 100) * len} ${len}`} />}
      </svg>
      <span className="absolute top-[17px] text-[14px] font-semibold leading-none">
        <Ticker value={p == null ? null : Math.round(p)} format={(n) => `${n}%`} />
      </span>
      <span className="text-[10px] leading-none text-faint">chance</span>
    </div>
  );
}

/** The card's face: the venue's logo standing in for the event image the venues do not publish. */
function Thumb({ source }: { source: PredictSource }) {
  return (
    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-raise">
      <VenueGlyph source={source} size={24} />
    </span>
  );
}

function Footer({ volume, endsAt, now, source, extra }: { volume: number | null; endsAt: number | null; now: number; source: PredictSource; extra?: React.ReactNode }) {
  return (
    <div className="mt-auto flex items-center gap-2 pt-3 text-[11px] text-mute">
      {volume != null && <span className="num">{compactUsd(volume)} Vol.</span>}
      {endsAt != null && now > 0 && (
        <span className="num" title={new Date(endsAt).toUTCString()}>
          {endsAt > now ? (endsAt - now < 7 * 86_400_000 ? `Ends in ${duration(endsAt - now)}` : shortDate(endsAt)) : "Ended"}
        </span>
      )}
      {extra}
      <span className="ml-auto inline-flex items-center gap-1 text-faint">
        <VenueGlyph source={source} size={12} />
        {VENUE_LABEL[source]}
      </span>
    </div>
  );
}

const CARD = "lift rise-in group relative flex h-full min-h-[184px] flex-col rounded-[14px] border border-line bg-panel p-3.5 transition-colors hover:border-line-strong hover:bg-hover";
const OVERLAY = "absolute inset-0 rounded-[14px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lavender";

function SideButtons({ r, size = "md" }: { r: PredictRow; size?: "sm" | "md" }) {
  if (r.venue === "world")
    return (
      <span className={cx("relative z-10 flex items-center justify-center gap-1 rounded-lg border border-line-strong text-ink-2", size === "md" ? "h-9 text-[12px]" : "h-7 px-2 text-[11px]")}>
        {size === "md" ? "Trade on world.xyz" : "world.xyz"} <Icon name="external" size={11} />
      </span>
    );
  const cls = size === "md" ? "h-9 text-[13px] max-sm:h-11 [@media(pointer:coarse)]:h-11" : "h-7 min-w-[44px] px-2 text-[11px] max-sm:h-11 max-sm:min-w-[52px] max-sm:text-[12px] [@media(pointer:coarse)]:h-11";
  return (
    <>
      <Link href={hrefOf(r, "yes")} className={cx("relative z-10 flex items-center justify-center rounded-lg bg-lavender/15 font-semibold text-lavender transition-colors hover:bg-lavender hover:text-black", cls)} aria-label={`Buy Yes on ${r.name} at ${cents(r.yes)}`}>
        {size === "md" ? `Buy Yes ${cents(r.yes)}` : "Yes"}
      </Link>
      <Link href={hrefOf(r, "no")} className={cx("relative z-10 flex items-center justify-center rounded-lg bg-raise font-semibold text-ink transition-colors hover:bg-select", cls)} aria-label={`Buy No on ${r.name} at ${cents(r.no)}`}>
        {size === "md" ? `Buy No ${cents(r.no)}` : "No"}
      </Link>
    </>
  );
}

function SingleCard({ r, now, i }: { r: PredictRow; now: number; i: number }) {
  return (
    <article className={CARD} style={{ ["--i" as string]: i % 24 }}>
      <Link href={hrefOf(r)} className={OVERLAY} aria-label={r.name} />
      <div className="flex items-start gap-3">
        <Thumb source={r.source} />
        <h3 className="line-clamp-3 min-w-0 flex-1 text-[14px] font-semibold leading-snug">{r.name}</h3>
        <Gauge yes={r.yes} />
      </div>
      <div className={cx("mt-3 grid gap-2", r.venue === "world" ? "grid-cols-1" : "grid-cols-2")}>
        <SideButtons r={r} />
      </div>
      <Footer
        volume={r.volume ?? r.liquidity}
        endsAt={r.endsAt}
        now={now}
        source={r.source}
        extra={r.devnet ? <span className="rounded bg-warn/10 px-1.5 text-warn">Devnet</span> : !r.tradable && r.venue !== "world" ? <span>Not tradable</span> : null}
      />
    </article>
  );
}

function EventCard({ c, now, i }: { c: Extract<PredictCard, { kind: "event" }>; now: number; i: number }) {
  const shown = c.outcomes.slice(0, 3);
  const more = c.size - shown.length;
  return (
    <article className={CARD} style={{ ["--i" as string]: i % 24 }}>
      <Link href={hrefOf(c.outcomes[0]!)} className={OVERLAY} aria-label={c.title} />
      <div className="flex items-start gap-3">
        <Thumb source={c.source} />
        <h3 className="line-clamp-2 min-w-0 flex-1 text-[14px] font-semibold leading-snug">{c.title}</h3>
      </div>
      <ul className="mt-2.5 space-y-1">
        {shown.map((o) => (
          <li key={o.market} className="flex items-center gap-2 text-[13px]">
            <span className="min-w-0 flex-1 truncate text-ink-2">{o.name}</span>
            <span className="w-10 text-right font-semibold">
              <Ticker value={o.yes == null ? null : Math.round(o.yes)} format={(n) => `${n}%`} className="justify-end" />
            </span>
            <SideButtons r={o} size="sm" />
          </li>
        ))}
      </ul>
      <Footer
        volume={c.volume}
        endsAt={c.endsAt}
        now={now}
        source={c.source}
        extra={more > 0 ? <span>+{more} more</span> : null}
      />
    </article>
  );
}

function CardSkeleton() {
  return (
    <div className="flex h-[184px] flex-col rounded-[14px] border border-line bg-panel p-3.5" aria-hidden>
      <div className="flex items-start gap-3">
        <Skeleton className="h-10 w-10 rounded-[10px]" />
        <div className="flex-1 space-y-1.5">
          <Skeleton className="h-3.5 w-full" />
          <Skeleton className="h-3.5 w-2/3" />
        </div>
        <Skeleton className="h-8 w-[52px]" />
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Skeleton className="h-9 rounded-lg" />
        <Skeleton className="h-9 rounded-lg" />
      </div>
      <Skeleton className="mt-auto h-3 w-1/2" />
    </div>
  );
}

export default function PredictPage() {
  const [chip, setChip] = usePref<Chip>("predict:venue", "all", CHIPS);
  const [view, setView] = usePref<View>("predict:view", "trending", VIEWS.map((v) => v.value));
  const [topic, setTopic] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const all = useApi("predict:markets", () => xorr.predictMarkets(40), { refreshMs: 60_000, persist: 30 * 60_000 });
  const ours = useApi(chip === "xorr" || chip === "all" ? "predict:ours" : null, xorr.ours, { refreshMs: 120_000 });
  const now = useNow();

  const rows = useMemo(() => {
    const venues = venueRows(all.data?.data ?? []);
    const mine = xorrRows(ours.data?.markets ?? []);
    return chip === "all" ? [...venues, ...mine] : chip === "xorr" ? mine : venues.filter((r) => r.source === chip);
  }, [all.data, ours.data, chip]);

  const cards = useMemo(() => groupCards(rows), [rows]);
  // "Ending soon" needs the clock; the minute keeps the grid from re-sorting every tick.
  const minute = Math.floor(now / 60_000);
  const topics = useMemo(() => {
    const n = new Map<string, number>();
    for (const c of cards) {
      const t = cardFacts(c).category;
      if (t) n.set(t, (n.get(t) ?? 0) + 1);
    }
    return [...n.entries()].sort((a, b) => b[1] - a[1]);
  }, [cards]);

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    const list = cards
      .map((c) => ({ c, f: cardFacts(c) }))
      .filter(({ f }) => (!topic || f.category === topic) && (!s || `${f.text} ${VENUE_LABEL[f.source]}`.toLowerCase().includes(s)));
    const t = minute * 60_000;
    if (view === "trending") list.sort((a, b) => Number(b.f.trending) - Number(a.f.trending) || (b.f.volume ?? -1) - (a.f.volume ?? -1));
    else if (view === "new") list.sort((a, b) => (b.f.startsAt ?? -1) - (a.f.startsAt ?? -1));
    else if (view === "ending")
      return list.filter(({ f }) => f.endsAt != null && f.endsAt > t).sort((a, b) => a.f.endsAt! - b.f.endsAt!).map(({ c }) => c);
    return list.map(({ c }) => c);
  }, [cards, q, topic, view, minute]);

  // Reset the page length when the filter changes, so a new view starts at the top.
  const filterKey = `${chip}|${view}|${topic}|${q}`;
  const [seenKey, setSeenKey] = useState(filterKey);
  if (seenKey !== filterKey) {
    setSeenKey(filterKey);
    setLimit(PAGE);
  }
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el || limit >= shown.length) return;
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && setLimit((l) => l + PAGE), { rootMargin: "600px" });
    io.observe(el);
    return () => io.disconnect();
  }, [limit, shown.length]);

  const status = all.data?.venues ?? [];
  const count = (c: Chip) =>
    c === "all"
      ? (all.data ? all.data.data.length + (ours.data?.markets.length ?? 0) : undefined)
      : c === "xorr"
        ? ours.data?.markets.length
        : status.find((v) => v.venue === c)?.count;
  const blocked = status.filter((v) => v.status === "blocked" && (chip === "all" || chip === v.venue));
  const loading = chip === "xorr" ? ours.loading && !ours.data && !ours.error : all.loading && !all.data;
  const error = chip === "xorr" ? (ours.data ? null : ours.error) : all.data ? null : all.error;

  return (
    <div className="mx-auto w-full max-w-[1400px] px-3 py-4 lg:px-5">
      <div className="mb-1 flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="text-[20px] font-semibold tracking-tight">Predict</h1>
        <Link className="inline-flex min-h-11 items-center text-sm text-mute" href="/predict/stats">Market activity</Link>
        <label className="relative ml-auto w-full sm:w-64">
          <Icon name="search" size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Search prediction markets"
            placeholder="Search markets"
            className="h-9 w-full rounded-full border border-line-strong bg-transparent pl-8 pr-3 text-[13px] outline-none placeholder:text-faint focus:border-lavender max-sm:h-11 max-sm:text-[15px]"
          />
        </label>
      </div>

      {/* Topics, as Polymarket's top bar: the views first, then each category the venues tag. */}
      <nav aria-label="Topics" className="scroll -mx-3 mb-2 flex items-center gap-1 overflow-x-auto border-b border-line px-3">
        {VIEWS.map((v) => (
          <TopicTab key={v.value} on={!topic && view === v.value} onClick={() => (setTopic(null), setView(v.value))}>
            {v.value === "trending" && <Icon name="pulse" size={13} />}
            {v.label}
          </TopicTab>
        ))}
        {topics.length > 0 && <span className="mx-1 h-4 w-px shrink-0 bg-line-strong" aria-hidden />}
        {topics.map(([t, n]) => (
          <TopicTab key={t} on={topic === t} onClick={() => setTopic(topic === t ? null : t)}>
            {topicLabel(t)} <span className="num text-[11px] text-faint">{n}</span>
          </TopicTab>
        ))}
      </nav>

      <div role="radiogroup" aria-label="Venue" className="scroll -mx-3 mb-3 flex items-center gap-1.5 overflow-x-auto px-3 py-1">
        {CHIPS.map((c) => {
          const v = status.find((x) => x.venue === c);
          const n = count(c);
          return (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={chip === c}
              onClick={() => setChip(c)}
              title={v?.status === "blocked" ? v.error : undefined}
              className={cx(
                "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[12px] font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-lavender [@media(pointer:coarse)]:h-11",
                chip === c ? "border-white/25 bg-select text-ink" : "border-line-strong text-ink-2 hover:bg-white/5 hover:text-ink",
              )}
            >
              {c === "all" ? null : <VenueGlyph source={c} size={15} />}
              {c === "all" ? "All venues" : VENUE_LABEL[c]}
              {v?.status === "blocked" || (c === "xorr" && ours.error && !ours.data) ? (
                <span className="h-1.5 w-1.5 rounded-full bg-warn" aria-label="needs setup" />
              ) : n != null ? (
                <span className="num text-[11px] text-faint">{n}</span>
              ) : null}
            </button>
          );
        })}
      </div>

      {blocked.length > 0 && (
        <div className="mb-3 space-y-1">
          {blocked.map((v) => (
            <p key={v.venue} className="flex items-start gap-2 rounded-lg border border-warn/25 bg-warn/5 px-3 py-2 text-[12px]">
              <Icon name="lock" size={13} className="mt-px shrink-0 text-warn" />
              <span>
                <b className="font-semibold text-warn">{VENUE_LABEL[v.venue]}:</b> <span className="text-ink-2">{v.error ?? "unavailable right now"}</span>
              </span>
            </p>
          ))}
        </div>
      )}
      {chip === "world" && (
        <p className="mb-3 text-[12px] text-mute">
          World markets are view-only here. Trade them on{" "}
          <a href={WORLD_URL} target="_blank" rel="noreferrer" className="text-ink hover:underline">
            world.xyz
          </a>
          .
        </p>
      )}
      {chip === "xorr" && ours.data?.oracleNotice && <p className="mb-3 text-[12px] text-mute">{ours.data.oracleNotice}</p>}

      {error ? (
        <div className="rounded-[14px] border border-line bg-panel">
          <Failure error={error} onRetry={chip === "xorr" ? ours.reload : all.reload} />
        </div>
      ) : loading ? (
        <>
          <p className="mb-2 flex items-center gap-2 text-[12px] text-mute" role="status">
            <span className="live-dot h-1.5 w-1.5 rounded-full bg-mute" /> Reading markets…
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <CardSkeleton key={i} />
            ))}
          </div>
        </>
      ) : shown.length === 0 && chip !== "all" && blocked.length ? (
        <button type="button" className="h-11 rounded-full bg-raise px-4 text-[13px] text-ink" onClick={() => setChip("all")}>
          Show all venues
        </button>
      ) : shown.length === 0 ? (
        <div className="rounded-[14px] border border-line bg-panel">
          <Empty
            icon="target"
            art="cat-predict"
            title={
              q
                ? "No market matches"
                : view === "ending" && !topic
                  ? "Nothing listed has an end date ahead"
                  : chip === "all"
                    ? "No venue lists a market here right now"
                    : `${VENUE_LABEL[chip]} lists no markets here right now`
            }
            action={
              q || topic || view !== "trending"
                ? { label: "Clear filters", onClick: () => (setQ(""), setTopic(null), setView("trending")) }
                : chip !== "all"
                  ? { label: "Show all venues", onClick: () => setChip("all") }
                  : undefined
            }
          />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {shown.slice(0, limit).map((c, i) => (c.kind === "single" ? <SingleCard key={c.key} r={c.row} now={now} i={i} /> : <EventCard key={c.key} c={c} now={now} i={i} />))}
          </div>
          {limit < shown.length && (
            <div ref={sentinel} className="mt-4 flex justify-center">
              <button type="button" onClick={() => setLimit((l) => l + PAGE)} className="h-9 rounded-full border border-line-strong px-4 text-[13px] text-ink-2 hover:bg-white/5 hover:text-ink max-sm:h-11 max-sm:px-5">
                Show more ({shown.length - limit})
              </button>
            </div>
          )}
        </>
      )}
      {all.data && (
        <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-faint">
          <span className="flex items-center gap-1.5">
            <span className={cx("h-1.5 w-1.5 rounded-full", all.loading ? "live-dot bg-mute" : "bg-lavender")} />
            {all.loading ? "Refreshing" : "Live"}
          </span>
          {all.updatedAt > 0 && now > 0 && <span>Prices read {duration(now - all.updatedAt)} ago</span>}
          <span>
            {shown.length} {shown.length === 1 ? "card" : "cards"} from {rows.length} markets
          </span>
        </p>
      )}
      {(chip === "xorr" || chip === "pmamm" || chip === "jupiter") &&
        <PredictionHoldings venue={chip === "jupiter" ? "jupiter" : "pmamm"} devnet={chip === "xorr"} accepted={false} />}
    </div>
  );
}

function TopicTab({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cx(
        "relative inline-flex h-10 shrink-0 items-center gap-1.5 px-2.5 text-[13px] font-medium transition-colors [@media(pointer:coarse)]:h-11 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-lavender",
        on ? "text-ink" : "text-mute hover:text-ink",
      )}
    >
      {children}
      {on && <span className="absolute inset-x-2 -bottom-px h-[2px] rounded bg-ink" />}
    </button>
  );
}
