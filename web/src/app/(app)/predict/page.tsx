"use client";
/**
 * Predict: a grid of prediction markets from XORR Markets (`/predict/ours`), the pm-AMM (`/predict/pmamm/markets`) and
 * Jupiter (`/predict/jupiter/events`). A source the server cannot serve here says so in its own words: Jupiter needs a
 * verified caller region, XORR Markets need the keeper key; both answer "Setup required" and are shown that way.
 */
import Link from "next/link";
import { useMemo, useState } from "react";
import { OddsBar } from "@/components/OddsBar";
import { Button, Empty, Failure, Skeleton, Tabs, cx } from "@/components/ui";
import { compactUsd, duration } from "@/lib/format";
import { jupiterRows, pmammRows, xorrRows, type PredictRow, type PredictSource } from "@/lib/predict";
import { cents } from "@/lib/prices";
import { usePref } from "@/lib/prefs";
import { useApi } from "@/lib/useApi";
import { useNow } from "@/lib/useNow";
import { xorr } from "@/lib/xorr";

const CATEGORIES = ["crypto", "sports", "politics", "culture"] as const;
const SOURCES: { value: PredictSource; label: string }[] = [
  { value: "jupiter", label: "Jupiter" },
  { value: "pmamm", label: "pm-AMM" },
  { value: "xorr", label: "XORR Markets" },
];

function Card({ r, now }: { r: PredictRow; now: number }) {
  const href = `/predict/${r.venue}/${encodeURIComponent(r.market)}${r.source === "xorr" ? "?source=xorr" : ""}`;
  return (
    <Link href={href} className="flex flex-col rounded-[8px] border border-line bg-panel p-3.5 transition-colors hover:border-line-strong hover:bg-hover">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {r.group && <p className="truncate text-[11px] text-mute">{r.group}</p>}
          <p className="mt-0.5 line-clamp-2 text-[13px] font-semibold leading-snug">{r.name}</p>
        </div>
        <span className="num shrink-0 text-[22px] font-semibold leading-none">{r.yes == null ? "—" : `${Math.round(r.yes)}%`}</span>
      </div>
      <div className="mt-3">
        <OddsBar yes={r.yes} />
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <span className="flex h-8 items-center justify-center rounded-md bg-up/10 text-[12px] font-semibold text-up">Yes {cents(r.yes)}</span>
        <span className="flex h-8 items-center justify-center rounded-md bg-down/10 text-[12px] font-semibold text-down">No {cents(r.no)}</span>
      </div>
      <div className="mt-2.5 flex items-center gap-2 text-[11px] text-faint">
        <span>{r.source === "xorr" ? "XORR Markets" : r.source === "pmamm" ? "pm-AMM" : "Jupiter"}</span>
        {r.liquidity != null && <span>· {compactUsd(r.liquidity)} liquidity</span>}
        {r.endsAt != null && now > 0 && <span>· {r.endsAt > now ? `ends in ${duration(r.endsAt - now)}` : "ended"}</span>}
        {r.devnet && <span className="ml-auto rounded bg-warn/10 px-1.5 text-warn">Devnet preview</span>}
        {!r.devnet && !r.tradable && <span className="ml-auto">Not tradable</span>}
      </div>
    </Link>
  );
}

export default function PredictPage() {
  const [source, setSource] = usePref<PredictSource>("predict:source", "jupiter", ["jupiter", "pmamm", "xorr"]);
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>("crypto");
  const [q, setQ] = useState("");
  const jup = useApi(source === "jupiter" ? `predict:jupiter:${category}` : null, () => xorr.jupiterEvents(category, false), { refreshMs: 60_000 });
  const pm = useApi(source === "pmamm" ? "predict:pmamm" : null, xorr.pmammMarkets, { refreshMs: 60_000 });
  const ours = useApi(source === "xorr" ? "predict:ours" : null, xorr.ours, { refreshMs: 60_000 });
  const now = useNow();
  const state = source === "jupiter" ? jup : source === "pmamm" ? pm : ours;
  const rows = useMemo(() => {
    const all =
      source === "jupiter" ? jupiterRows(jup.data?.data ?? []) : source === "pmamm" ? pmammRows(pm.data?.markets ?? []) : xorrRows(ours.data?.markets ?? []);
    const s = q.trim().toLowerCase();
    return s ? all.filter((r) => `${r.name} ${r.group ?? ""}`.toLowerCase().includes(s)) : all;
  }, [source, jup.data, pm.data, ours.data, q]);

  return (
    <div className="mx-auto w-full max-w-[1300px] px-3 py-4 lg:px-5">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h1 className="mr-2 text-[18px] font-semibold">Predict</h1>
        <Tabs value={source} onChange={setSource} items={SOURCES} />
        {source === "jupiter" && (
          <Tabs kind="pill" className="ml-1" value={category} onChange={setCategory} items={CATEGORIES.map((c) => ({ value: c, label: c[0]!.toUpperCase() + c.slice(1) }))} />
        )}
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search markets"
          className="ml-auto h-8 w-full rounded-md border border-line-strong bg-transparent px-3 text-[12px] outline-none placeholder:text-faint focus:border-peri sm:w-56"
        />
      </div>
      {source === "xorr" && ours.data?.oracleNotice && <p className="mb-3 text-[12px] text-mute">{ours.data.oracleNotice}</p>}
      {state.error && !state.data ? (
        <div className="rounded-[8px] border border-line bg-panel pb-6">
          <Failure error={state.error} onRetry={state.reload} />
          <div className="flex flex-wrap items-center justify-center gap-2">
            <span className="text-[12px] text-mute">Try another source:</span>
            {SOURCES.filter((x) => x.value !== source).map((x) => (
              <Button key={x.value} kind="outline" size="sm" onClick={() => setSource(x.value)}>
                {x.label}
              </Button>
            ))}
          </div>
        </div>
      ) : state.loading && !state.data ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-[150px]" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-[8px] border border-line bg-panel">
          <Empty icon="target" title={q ? "No market matches" : source === "pmamm" ? "No pm-AMM markets are listed right now" : "No markets in this category right now"} />
        </div>
      ) : (
        <div className={cx("grid gap-3 sm:grid-cols-2 xl:grid-cols-3")}>
          {rows.map((r) => (
            <Card key={`${r.source}:${r.market}`} r={r} now={now} />
          ))}
        </div>
      )}
    </div>
  );
}
