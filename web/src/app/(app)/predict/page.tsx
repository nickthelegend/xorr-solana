"use client";
/**
 * Predict: one grid of prediction markets across every venue the server lists (`GET /predict/markets`: Jupiter, the
 * pm-AMM, Triad and World), with venue chips and a venue badge on each market, plus XORR Markets (`/predict/ours`, a
 * devnet preview). A venue the server cannot serve here says so in its own words above the grid; World is read-only
 * through XORR, so its markets point to world.xyz instead of offering a ticket.
 */
import Link from "next/link";
import { useMemo, useState } from "react";
import { Icon } from "@/components/Icon";
import { OddsBar } from "@/components/OddsBar";
import { Empty, Failure, Skeleton, cx, Mark } from "@/components/ui";
import { compactUsd, duration } from "@/lib/format";
import { VENUE_LABEL, venueRows, xorrRows, type PredictRow, type PredictSource } from "@/lib/predict";
import { usePref } from "@/lib/prefs";
import { cents } from "@/lib/prices";
import { useApi } from "@/lib/useApi";
import { useNow } from "@/lib/useNow";
import { xorr } from "@/lib/xorr";
import { VenueLogo } from "@/components/VenueLogo";

type Chip = "all" | PredictSource;
const CHIPS: Chip[] = ["all", "jupiter", "pmamm", "triad", "world", "xorr"];
const VENUE_TONE: Record<PredictSource, string> = {
  jupiter: "bg-peri-tint text-peri",
  pmamm: "bg-mint/10 text-mint",
  triad: "bg-lavender/15 text-lavender",
  world: "bg-warn/10 text-warn",
  xorr: "bg-white/[0.08] text-ink-2",
};
const WORLD_URL = "https://world.xyz";

/** A venue's own logo (XORR Markets wears the XORR mark), 2026-11-19. */
function VenueGlyph({ source, size }: { source: PredictSource; size: number }) {
  return source === "xorr" ? <Mark size={size} /> : <VenueLogo venue={source} size={size} round />;
}

function VenueBadge({ source }: { source: PredictSource }) {
  return (
    <span className={cx("inline-flex h-[18px] items-center gap-1 rounded-full pl-0.5 pr-1.5 text-[10px] font-semibold", VENUE_TONE[source])}>
      <VenueGlyph source={source} size={14} />
      {VENUE_LABEL[source]}
    </span>
  );
}

function Card({ r, now }: { r: PredictRow; now: number }) {
  const href = `/predict/${r.venue}/${encodeURIComponent(r.market)}${r.source === "xorr" ? "?source=xorr" : ""}`;
  const world = r.venue === "world";
  return (
    <Link href={href} className="flex flex-col rounded-[8px] border border-line bg-panel p-3.5 transition-colors hover:border-line-strong hover:bg-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-peri">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <VenueBadge source={r.source} />
            {r.group && <p className="truncate text-[11px] text-mute">{r.group}</p>}
          </div>
          <p className="mt-1 line-clamp-2 text-[13px] font-semibold leading-snug">{r.name}</p>
        </div>
        <span className="num shrink-0 text-[22px] font-semibold leading-none" title={r.yes == null ? "The venue publishes no price here" : "Chance, from the Yes price"}>
          {r.yes == null ? "—" : `${Math.round(r.yes)}%`}
        </span>
      </div>
      <div className="mt-3">
        <OddsBar yes={r.yes} />
      </div>
      {world ? (
        <div className="mt-3 flex h-8 items-center justify-center gap-1.5 rounded-md border border-line-strong text-[12px] text-ink-2">
          Trading on World happens on world.xyz <Icon name="external" size={11} />
        </div>
      ) : (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <span className="flex h-8 items-center justify-center rounded-md bg-up/10 text-[12px] font-semibold text-up">Yes {cents(r.yes)}</span>
          <span className="flex h-8 items-center justify-center rounded-md bg-down/10 text-[12px] font-semibold text-down">No {cents(r.no)}</span>
        </div>
      )}
      <div className="mt-2.5 flex items-center gap-2 text-[11px] text-faint">
        {r.liquidity != null && <span>{compactUsd(r.liquidity)} liquidity</span>}
        {r.endsAt != null && now > 0 && <span>{r.endsAt > now ? `ends in ${duration(r.endsAt - now)}` : "ended"}</span>}
        {r.devnet && <span className="ml-auto rounded bg-warn/10 px-1.5 text-warn">Devnet preview</span>}
        {!r.devnet && !r.tradable && !world && <span className="ml-auto">Not tradable</span>}
      </div>
    </Link>
  );
}

export default function PredictPage() {
  const [chip, setChip] = usePref<Chip>("predict:venue", "all", CHIPS);
  const [q, setQ] = useState("");
  const all = useApi("predict:markets", () => xorr.predictMarkets(40), { refreshMs: 60_000 });
  const ours = useApi(chip === "xorr" || chip === "all" ? "predict:ours" : null, xorr.ours, { refreshMs: 120_000 });
  const now = useNow();

  const rows = useMemo(() => {
    const venues = venueRows(all.data?.data ?? []);
    const mine = xorrRows(ours.data?.markets ?? []);
    const list = chip === "all" ? [...venues, ...mine] : chip === "xorr" ? mine : venues.filter((r) => r.source === chip);
    const s = q.trim().toLowerCase();
    return s ? list.filter((r) => `${r.name} ${r.group ?? ""} ${VENUE_LABEL[r.source]}`.toLowerCase().includes(s)) : list;
  }, [all.data, ours.data, chip, q]);

  const status = all.data?.venues ?? [];
  const count = (c: Chip) =>
    c === "all"
      ? (all.data?.data.length ?? 0) + (ours.data?.markets.length ?? 0)
      : c === "xorr"
        ? ours.data?.markets.length
        : status.find((v) => v.venue === c)?.count;
  const blocked = status.filter((v) => v.status === "blocked" && (chip === "all" || chip === v.venue));
  const loading = chip === "xorr" ? ours.loading && !ours.data : all.loading && !all.data;
  const error = chip === "xorr" ? (ours.data ? null : ours.error) : all.data ? null : all.error;

  return (
    <div className="mx-auto w-full max-w-[1300px] px-3 py-4 lg:px-5">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h1 className="mr-2 text-[18px] font-semibold">Predict</h1>
        <div role="radiogroup" aria-label="Venue" className="scroll flex max-w-full items-center gap-1 overflow-x-auto">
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
                  "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md px-3 text-[13px] font-medium transition-colors",
                  chip === c ? "bg-white/[0.07] text-ink" : "text-mute hover:text-ink",
                )}
              >
                {c === "all" ? null : <VenueGlyph source={c} size={16} />}
                {c === "all" ? "All venues" : VENUE_LABEL[c]}
                {v?.status === "blocked" ? (
                  <span className="h-1.5 w-1.5 rounded-full bg-warn" aria-label="needs setup" />
                ) : n != null ? (
                  <span className="num text-[11px] text-faint">{n}</span>
                ) : null}
              </button>
            );
          })}
        </div>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Search markets"
          placeholder="Search markets"
          className="ml-auto h-8 w-full rounded-md border border-line-strong bg-transparent px-3 text-[12px] outline-none placeholder:text-faint focus:border-peri sm:w-56"
        />
      </div>
      {blocked.length > 0 && (
        <div className="mb-3 space-y-1">
          {blocked.map((v) => (
            <p key={v.venue} className="flex items-start gap-2 rounded-md border border-warn/25 bg-warn/5 px-3 py-2 text-[12px]">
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
          World&apos;s markets are listed here read-only: its fills need World&apos;s own co-signer, so trading happens on{" "}
          <a href={WORLD_URL} target="_blank" rel="noreferrer" className="text-peri hover:underline">
            world.xyz
          </a>
          .
        </p>
      )}
      {chip === "xorr" && ours.data?.oracleNotice && <p className="mb-3 text-[12px] text-mute">{ours.data.oracleNotice}</p>}
      {error ? (
        <div className="rounded-[8px] border border-line bg-panel">
          <Failure error={error} onRetry={chip === "xorr" ? ours.reload : all.reload} />
        </div>
      ) : loading ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-[150px]" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-[8px] border border-line bg-panel">
          <Empty
            icon="target"
            art="search"
            title={q ? "No market matches" : chip === "all" ? "No venue lists a market right now" : `${VENUE_LABEL[chip]} lists no markets right now`}
            action={chip !== "all" ? { label: "Show all venues", onClick: () => setChip("all") } : undefined}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((r) => (
            <Card key={`${r.source}:${r.market}`} r={r} now={now} />
          ))}
        </div>
      )}
    </div>
  );
}
