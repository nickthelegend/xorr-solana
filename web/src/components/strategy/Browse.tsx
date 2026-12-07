"use client";
/**
 * The Strategy Market's browse pieces on the web (2026-11-22, v12): a listing as a card with its backtest's equity
 * sparkline and four KPIs beside its luck verdict, skill score and live return; the KPI filter bar whose values live in
 * the URL; and the small badges a listing wears (proof, rules). Every figure is the list route's own
 * (`GET /market/strategies`); a missing one is a dash, never a zero.
 */
import Link from "next/link";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/Icon";
import { Button, cx } from "@/components/ui";
import { shortAddress } from "@/lib/format";
import { PLAIN, daysShort, plainPct, priceShort, ratio, returnPct, sideText, type Verification } from "@/lib/strategies";
import { InstrumentMark, VerdictBadge, VerdictMedal } from "./parts";
import { rise } from "./motion";
import { BROWSE_SORTS, KPI_FIELDS, parseKpi, pfTrades, sparkPath, sparkTone, type BrowseListed, type BrowseSort, type KpiFilters, type KpiKey } from "./report";

const toneCls = (n: number | null | undefined) => (n == null || n === 0 ? "text-ink" : n > 0 ? "text-up" : "text-down");

/** A verification that the server recomputed and whose newest anchor matched on Solana. */
export function isVerified(v: Verification | "failed" | undefined): boolean {
  return !!v && v !== "failed" && v.ok && v.anchorState === "verified";
}

/** The listing's proof as one small badge: verified on Solana, chained but not anchored yet, or a mismatch. */
export function ProofBadge({ v }: { v: Verification | "failed" | undefined }) {
  if (!v) return <span className="skeleton inline-block h-[18px] w-16 rounded" />;
  if (v === "failed") return null;
  if (isVerified(v))
    return (
      <span className="inline-flex h-[18px] shrink-0 items-center gap-1 whitespace-nowrap rounded bg-select px-1.5 text-[11px] font-medium text-ink" title={v.verdict}>
        <Icon name="check" size={10} strokeWidth={2.6} /> Verified
      </span>
    );
  if (!v.chain.ok || v.anchorState === "mismatch")
    return (
      <span className="inline-flex h-[18px] shrink-0 items-center gap-1 whitespace-nowrap rounded bg-down/10 px-1.5 text-[11px] font-medium text-down" title={v.verdict}>
        <Icon name="alert" size={10} /> Mismatch
      </span>
    );
  return (
    <span className="inline-flex h-[18px] shrink-0 items-center whitespace-nowrap rounded bg-white/[0.06] px-1.5 text-[11px] font-medium text-mute" title={v.verdict}>
      {v.anchorState === "none" ? "Not anchored yet" : "Anchor unreadable"}
    </span>
  );
}

export function RulesBadge({ sealed }: { sealed: boolean }) {
  return (
    <span className="inline-flex h-[18px] shrink-0 items-center gap-1 whitespace-nowrap rounded bg-white/[0.06] px-1.5 text-[11px] font-medium text-ink-2" title={sealed ? PLAIN.sealed : "Anyone can read these rules"}>
      {sealed && <Icon name="lock" size={10} />}
      {sealed ? "Sealed" : "Open"}
    </span>
  );
}

export function SubscribeButton({ s, onSubscribe, className }: { s: BrowseListed; onSubscribe: (s: BrowseListed) => void; className?: string }) {
  if (s.author.isYou)
    return (
      <Link href="/strategies/me" className={cx("xs-press inline-flex h-8 items-center justify-center rounded-full bg-chip px-3 text-[12px] font-medium text-ink-2 hover:text-ink", className)}>
        Yours
      </Link>
    );
  return (
    <Button
      size="sm"
      className={cx("xs-press h-8 px-3.5", className)}
      onClick={(e) => {
        e.stopPropagation();
        onSubscribe(s);
      }}
      aria-label={`Copy ${s.title}`}
    >
      Copy
    </Button>
  );
}

/**
 * A backtest's equity as a small area, as wide as its box: green when it ended above where it began, red below, grey
 * when flat, with the start level dotted. Under two points it says so rather than drawing a line.
 */
export function SparkArea({ spark, className, label }: { spark: readonly number[] | null | undefined; className?: string; label: string }) {
  const id = `sa${useId().replace(/:/g, "")}`;
  const W = 300;
  const H = 64;
  const p = sparkPath(spark, W, H, 3);
  if (!p) return <span className={cx("flex items-center justify-center text-[11px] text-faint", className)}>No backtest curve</span>;
  const tone = sparkTone(spark);
  const color = tone === "up" ? "var(--color-up)" : tone === "down" ? "var(--color-down)" : "var(--color-mute)";
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={label} className={cx("block", className)}>
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity="0.26" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <line x1="0" x2={W} y1={p.base} y2={p.base} stroke="rgb(247 247 248 / 0.18)" strokeDasharray="2 3" vectorEffect="non-scaling-stroke" />
      <path d={p.area} fill={`url(#${id})`} />
      <path d={p.line} fill="none" stroke={color} strokeWidth="1.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function Kpi({ label, value, tone, title }: { label: string; value: ReactNode; tone?: string; title?: string }) {
  return (
    <div className="min-w-0" title={title}>
      <dt className="truncate text-[11px] text-mute">{label}</dt>
      <dd className={cx("num mt-0.5 truncate text-[13px] font-semibold", tone ?? "text-ink")}>{value}</dd>
    </div>
  );
}

/** One listing as a card: what it trades, its badges, the backtest's curve and KPIs, its skill and live record, Copy. */
export function StrategyCard({
  s,
  i,
  logos,
  proof,
  onSubscribe,
}: {
  s: BrowseListed;
  i: number;
  logos: Record<string, string | null>;
  proof: Verification | "failed" | undefined;
  onSubscribe: (s: BrowseListed) => void;
}) {
  const bt = s.backtest;
  const m = bt?.metrics;
  const live = s.forward.daysLive > 0;
  const r = rise(i);
  return (
    <article className={cx("xs-lift relative flex min-w-0 flex-col rounded-panel bg-panel p-4 hover:bg-[#121215]", r.className)} style={r.style}>
      <div className="flex items-start gap-3">
        <InstrumentMark label={s.instrument.label} kind={s.instrument.kind} logos={logos} size={38} />
        <div className="min-w-0 flex-1">
          <Link
            href={`/strategies/${encodeURIComponent(s.id)}`}
            className="line-clamp-2 text-[14px] font-semibold leading-snug after:absolute after:inset-0 after:rounded-panel after:content-[''] focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-lavender/60"
          >
            {s.title}
          </Link>
          <p className="mt-0.5 truncate text-[11px] text-mute">
            {`${s.instrument.label} · ${s.timeframe} · ${sideText(s.side)} · `}
            <span className="num">{s.author.isYou ? "you" : s.author.wallet ? shortAddress(s.author.wallet) : "—"}</span>
            {s.author.agent ? " (agent)" : ""}
          </p>
        </div>
        {s.luck && <VerdictMedal verdict={s.luck.verdict} size={30} className="-mr-1 -mt-0.5" />}
      </div>

      <div className="mt-2.5 flex min-w-0 flex-wrap items-center gap-1.5">
        <ProofBadge v={proof} />
        <RulesBadge sealed={s.sealed} />
        <VerdictBadge verdict={s.luck?.verdict} />
      </div>

      <div className="relative mt-3 h-16">
        <SparkArea spark={bt?.spark} className="h-16 w-full" label={bt ? `Backtest equity, ${returnPct(m?.totalReturnPct)} over ${bt.range.bars} bars` : "Not backtested"} />
        {bt && <span className="pointer-events-none absolute left-0 top-0 text-[10px] font-medium uppercase tracking-[0.05em] text-faint">Backtest · {bt.range.bars} bars</span>}
      </div>

      <dl className="mt-3 grid grid-cols-4 gap-2">
        <Kpi label="Net" value={m ? returnPct(m.totalReturnPct) : "—"} tone={m ? toneCls(m.totalReturnPct) : undefined} title="Backtest net return, on 10,000 USDC" />
        <Kpi label="Max DD" value={m ? plainPct(m.maxDrawdownPct) : "—"} title="Backtest's worst fall from a high" />
        <Kpi label="Win rate" value={m ? plainPct(m.winRatePct, 0) : "—"} />
        <Kpi label="PF / Trades" value={pfTrades(bt?.profitFactor, m?.trades)} title={bt?.profitFactor === null && (m?.trades ?? 0) > 0 ? "No losing trade, so no profit factor" : "Profit factor / backtest trades"} />
      </dl>

      <div className="mt-auto pt-3">
        <div className="flex items-center justify-between gap-3 border-t border-line pt-3">
          <div className="min-w-0 text-[11px] leading-[1.5]">
            <p className="truncate">
              <span className="text-mute" title={PLAIN.deflatedSharpe}>
                Skill
              </span>{" "}
              <span className="num font-semibold text-ink">{s.luck ? ratio(s.luck.deflatedSharpe) : "—"}</span>
              <span className="text-faint"> · </span>
              <span className="text-mute" title={PLAIN.forward}>
                Live
              </span>{" "}
              <span className={cx("num font-semibold", live ? toneCls(s.forward.returnPct) : "text-ink")}>{returnPct(s.forward.returnPct)}</span>
              <span className="num text-mute"> {daysShort(s.forward.daysLive)}</span>
            </p>
            <p className="truncate text-mute">
              {priceShort(s.price)} · <span className="num">{s.subscribers}</span> copying
            </p>
          </div>
          <SubscribeButton s={s} onSubscribe={onSubscribe} className="relative z-10 shrink-0" />
        </div>
      </div>
    </article>
  );
}

/** A KPI field: filled, its label inside, its unit after; it applies a moment after typing stops, or on Enter. */
function KpiField({ field, value, onCommit }: { field: (typeof KPI_FIELDS)[number]; value: number | undefined; onCommit: (key: KpiKey, v: number | undefined) => void }) {
  const [text, setText] = useState(value === undefined ? "" : String(value));
  const [seen, setSeen] = useState(value);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const id = useId();
  // The URL changed from elsewhere (Clear, back): show its value unless the text already says it.
  if (seen !== value) {
    setSeen(value);
    const p = parseKpi(field.key, text);
    if (!p.ok || p.value !== value) {
      setText(value === undefined ? "" : String(value));
      setError(null);
    }
  }
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  const commit = (t: string, now = false) => {
    if (timer.current) clearTimeout(timer.current);
    const p = parseKpi(field.key, t);
    if (!p.ok) {
      setError(p.reason);
      return;
    }
    setError(null);
    if (p.value === value) return;
    if (now) onCommit(field.key, p.value);
    else timer.current = setTimeout(() => onCommit(field.key, p.value), 450);
  };
  return (
    <span className="flex flex-col">
      <label
        htmlFor={id}
        className={cx(
          "flex h-9 cursor-text items-center gap-1.5 rounded-full pl-3.5 pr-3 text-[12px] transition-colors focus-within:ring-2",
          error ? "bg-down/10 ring-1 ring-down/50 focus-within:ring-down/60" : value !== undefined ? "bg-select focus-within:ring-lavender/50" : "bg-chip hover:bg-[#28282d] focus-within:ring-lavender/50",
        )}
      >
        <span className={cx("whitespace-nowrap", value !== undefined ? "text-ink" : "text-mute")}>{field.label}</span>
        <input
          id={id}
          value={text}
          inputMode="decimal"
          autoComplete="off"
          placeholder="Any"
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-e` : undefined}
          onChange={(e) => {
            const t = e.target.value.replace(/[^0-9.\-−]/g, "");
            setText(t);
            commit(t);
          }}
          onBlur={() => commit(text, true)}
          onKeyDown={(e) => e.key === "Enter" && commit(text, true)}
          style={{ width: field.width }}
          className="num min-w-0 bg-transparent text-right font-medium text-ink outline-none placeholder:font-normal placeholder:text-faint"
        />
        {field.unit && <span className="text-faint">{field.unit}</span>}
      </label>
      {error && (
        <span id={`${id}-e`} role="alert" className="sr-only">
          {error}
        </span>
      )}
    </span>
  );
}

function Select<T extends string>({ label, value, onChange, items, title, className }: { label: string; value: T; onChange: (v: T) => void; items: readonly { value: T; label: string }[]; title?: string; className?: string }) {
  return (
    <label className={cx("relative min-w-0", className)}>
      <span className="sr-only">{label}</span>
      <select
        aria-label={label}
        value={value}
        title={title}
        onChange={(e) => onChange(e.target.value as T)}
        className="h-9 w-full cursor-pointer appearance-none rounded-full bg-chip pl-4 pr-9 text-[12px] font-medium text-ink outline-none hover:bg-[#28282d] focus:ring-2 focus:ring-lavender/50"
      >
        {items.map((s) => (
          <option key={s.value} value={s.value}>
            {s.label}
          </option>
        ))}
      </select>
      <Icon name="chevronDown" size={14} className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-mute" />
    </label>
  );
}

export type RulesView = "any" | "sealed" | "open";

/** The KPI filter bar: floors and ceilings on the backtest, sealed or open rules, the sort, and Clear. */
export function KpiBar({
  kpi,
  rules,
  sort,
  onKpi,
  onRules,
  onSort,
  onClear,
}: {
  kpi: KpiFilters;
  rules: RulesView;
  sort: BrowseSort;
  onKpi: (key: KpiKey, v: number | undefined) => void;
  onRules: (v: RulesView) => void;
  onSort: (v: BrowseSort) => void;
  /** Present when anything narrows the view. */
  onClear?: () => void;
}) {
  return (
    <div role="group" aria-label="Filter by backtest figures" className="flex flex-wrap items-center gap-2">
      <span className="hidden items-center gap-1.5 pr-1 text-[12px] text-mute xl:flex">
        <Icon name="filter" size={13} /> Backtest
      </span>
      {KPI_FIELDS.map((f) => (
        <KpiField key={f.key} field={f} value={kpi[f.key]} onCommit={onKpi} />
      ))}
      <Select
        label="Rules"
        value={rules}
        onChange={onRules}
        items={[
          { value: "any", label: "Sealed or open" },
          { value: "sealed", label: "Sealed rules" },
          { value: "open", label: "Open rules" },
        ]}
        className="w-[146px]"
      />
      <span className="flex flex-1 items-center justify-end gap-2">
        {onClear && (
          <button
            type="button"
            onClick={onClear}
            className="xs-press inline-flex h-9 shrink-0 items-center gap-1 rounded-full px-3 text-[12px] font-medium text-ink-2 hover:bg-chip hover:text-ink"
          >
            <Icon name="close" size={12} /> Clear
          </button>
        )}
        <Select label="Sort by" value={sort} onChange={onSort} items={BROWSE_SORTS} className="w-[196px]" />
      </span>
    </div>
  );
}
