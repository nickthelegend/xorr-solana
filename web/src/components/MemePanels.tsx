"use client";
/**
 * The meme terminal's data panels, each from the server route that has it and saying so:
 *   - the pool's trade tape and its busiest traders (`/memes/pools/:pool/trades`, GeckoTerminal's last 300 trades);
 *   - the largest holders (`/memes/tokens/:mint/holders`, from the chain), or the RPC's refusal in its own words;
 *   - token info and links (`/memes/tokens/:mint/info`, GeckoTerminal);
 *   - the pool's per-window buys, sells, makers and volume (the feed's own figures).
 */
import { useState } from "react";
import { compactNumber, compactUsd, pct, price, shortAddress } from "@/lib/format";
import { TIMEFRAMES, type Timeframe } from "@/lib/markets";
import type { MemePool, TokenInfo } from "@/lib/types";
import { useApi } from "@/lib/useApi";
import { xorr } from "@/lib/xorr";
import { Icon, type IconName } from "./Icon";
import { tfLabel } from "./MarketBits";
import { Age, CopyButton, Empty, Failure, InfoTip, Skeleton, cx } from "./ui";
import { THEME } from "@/lib/theme";

const LINK_ICON: Record<TokenInfo["links"][number]["kind"], IconName> = {
  website: "globe",
  x: "x",
  telegram: "telegram",
  discord: "discord",
  farcaster: "link",
};

/** The token's own links, as GeckoTerminal lists them. Nothing when it lists none. */
export function SocialLinks({ info, className }: { info: TokenInfo | undefined; className?: string }) {
  if (!info?.links.length) return null;
  return (
    <span className={cx("flex items-center gap-1.5", className)}>
      {info.links.map((l) => (
        <a key={l.url} href={l.url} target="_blank" rel="noreferrer" title={l.label} aria-label={`${l.kind}: ${l.label}`} className="text-mute transition-colors hover:text-ink">
          <Icon name={LINK_ICON[l.kind]} size={12} />
        </a>
      ))}
    </span>
  );
}

function Rows({ head, children, min = 560 }: { head: string[]; children: React.ReactNode; min?: number }) {
  return (
    <table className="w-full text-[12px]" style={{ minWidth: min }}>
      <thead className="sticky top-0 bg-panel text-left text-mute">
        <tr className="h-8 border-b border-line">
          {head.map((h, i) => (
            <th key={h} className={cx("px-3 font-normal", i === head.length - 1 && "text-right")}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  );
}

function Loading() {
  return (
    <div className="space-y-2 p-3">
      <Skeleton className="h-6" />
      <Skeleton className="h-6" />
      <Skeleton className="h-6" />
    </div>
  );
}

export function PoolTape({ pool, symbol }: { pool: string | null; symbol: string }) {
  const t = useApi(pool ? `trades:${pool}` : null, () => xorr.memeTrades(pool!), { refreshMs: 30_000, staleMs: 25_000, retryMs: 10_000 });
  if (!pool) return <Empty icon="history" title="No pool for this token" />;
  if (t.error && !t.data) return <Failure error={t.error} onRetry={t.reload} retrying={t.retryAt != null} />;
  if (!t.data) return <Loading />;
  if (t.data.trades.length === 0) return <Empty icon="history" title="No trades in 24h" />;
  return (
    <>
      <Rows head={["Age", "Type", "Price", `Amount ${symbol}`, "Total USD", "Trader"]}>
        {t.data.trades.map((x) => (
          <tr key={`${x.tx}:${x.trader}:${x.side}`} className="h-8 border-b border-line hover:bg-hover">
            <td className="px-3 text-mute">
              <Age at={x.at} />
            </td>
            <td className={cx("px-3 font-medium capitalize", x.side === "buy" ? "text-up" : "text-down")}>{x.side}</td>
            <td className="num px-3">{price(x.priceUsd)}</td>
            <td className="num px-3">{compactNumber(x.tokenAmount)}</td>
            <td className={cx("num px-3", x.side === "buy" ? "text-up" : "text-down")}>{compactUsd(x.usd)}</td>
            <td className="px-3 text-right">
              <a href={`https://solscan.io/tx/${x.tx}`} target="_blank" rel="noreferrer" className="num text-mute hover:text-ink" title={`Trader ${x.trader}`}>
                {shortAddress(x.trader)}
              </a>
            </td>
          </tr>
        ))}
      </Rows>
      <p className="px-3 py-2 text-[11px] text-faint">
        GeckoTerminal&apos;s latest {t.data.trades.length} of {t.data.window.trades} trades in the last day; refreshes every 30s.
      </p>
    </>
  );
}

export function TopTraders({ pool }: { pool: string | null }) {
  const t = useApi(pool ? `trades:${pool}` : null, () => xorr.memeTrades(pool!), { refreshMs: 30_000, staleMs: 25_000, retryMs: 10_000 });
  if (!pool) return <Empty icon="users" title="No pool for this token" />;
  if (t.error && !t.data) return <Failure error={t.error} onRetry={t.reload} retrying={t.retryAt != null} />;
  if (!t.data) return <Loading />;
  if (t.data.topTraders.length === 0) return <Empty icon="users" title="No traders in 24h" />;
  return (
    <>
      <Rows head={["Trader", "Buys", "Bought", "Sells", "Sold", "Net"]}>
        {t.data.topTraders.map((x) => (
          <tr key={x.trader} className="h-8 border-b border-line hover:bg-hover">
            <td className="px-3">
              <span className="flex items-center gap-1.5">
                <a href={`https://solscan.io/account/${x.trader}`} target="_blank" rel="noreferrer" className="num hover:underline">
                  {shortAddress(x.trader, 5)}
                </a>
                <CopyButton value={x.trader} label="Copy trader address" />
              </span>
            </td>
            <td className="num px-3 text-up">{x.buys}</td>
            <td className="num px-3 text-up">{compactUsd(x.boughtUsd)}</td>
            <td className="num px-3 text-down">{x.sells}</td>
            <td className="num px-3 text-down">{compactUsd(x.soldUsd)}</td>
            <td className={cx("num px-3 text-right", x.netUsd > 0 ? "text-up" : x.netUsd < 0 ? "text-down" : "text-mute")}>
              {x.netUsd >= 0 ? "+" : "−"}
              {compactUsd(Math.abs(x.netUsd))}
            </td>
          </tr>
        ))}
      </Rows>
      <p className="px-3 py-2 text-[11px] text-faint">
        Ranked by USD traded within GeckoTerminal&apos;s last {t.data.window.trades} trades
        {t.data.window.from ? (
          <>
            {" "}
            (since <Age at={t.data.window.from} /> ago)
          </>
        ) : null}
        , not all-time. Net is sold minus bought.
      </p>
    </>
  );
}

export function Holders({ mint, info }: { mint: string; info: TokenInfo | undefined }) {
  const h = useApi(`holders:${mint}`, () => xorr.memeHolders(mint), { staleMs: 120_000, retryMs: 10_000 });
  return (
    <div>
      {info?.holders && <Distribution h={info.holders} className="border-b border-line p-3" />}
      {h.error && !h.data ? (
        <Failure error={h.error} compact onRetry={h.reload} className="m-3" />
      ) : !h.data ? (
        <Loading />
      ) : (
        <>
          <Rows head={["#", "Owner", "Token account", "Amount", "Share"]} min={520}>
            {h.data.holders.map((x, i) => (
              <tr key={x.account} className="h-8 border-b border-line hover:bg-hover">
                <td className="num px-3 text-mute">{i + 1}</td>
                <td className="px-3">
                  {x.owner ? (
                    <a href={`https://solscan.io/account/${x.owner}`} target="_blank" rel="noreferrer" className="num hover:underline">
                      {shortAddress(x.owner, 5)}
                    </a>
                  ) : (
                    <span className="text-faint">—</span>
                  )}
                </td>
                <td className="num px-3 text-mute">{shortAddress(x.account, 4)}</td>
                <td className="num px-3">{compactNumber(x.amount)}</td>
                <td className="num px-3 text-right">{x.pct == null ? "—" : `${x.pct.toFixed(2)}%`}</td>
              </tr>
            ))}
          </Rows>
          <p className="flex items-center gap-1 px-3 py-2 text-[11px] text-faint">
            Top 20 accounts, on-chain
            <InfoTip label="About holders" align="left">The 20 largest token accounts, read from the chain. A pool&apos;s own vault is among them.</InfoTip>
          </p>
        </>
      )}
    </div>
  );
}

function Distribution({ h, className }: { h: NonNullable<TokenInfo["holders"]>; className?: string }) {
  const parts = [
    { label: "Top 10", v: h.top10Pct, c: THEME.ink },
    { label: "11-20", v: h.next10Pct, c: THEME.second },
    { label: "21-40", v: h.next20Pct, c: "#0dd87e" },
    { label: "Rest", v: h.restPct, c: "rgba(255,255,255,0.18)" },
  ];
  if (parts.every((p) => p.v == null)) return null;
  return (
    <div className={className}>
      <div className="mb-1.5 flex items-center justify-between text-[11px]">
        <span className="text-mute">Holder spread{h.count != null ? ` · ${compactNumber(h.count)} holders` : ""}</span>
        {h.updatedAt && (
          <span className="text-faint">
            GeckoTerminal, <Age at={h.updatedAt} /> ago
          </span>
        )}
      </div>
      <div className="flex h-2 overflow-hidden rounded-full bg-white/[0.05]">
        {parts.map((p) => (p.v ? <span key={p.label} style={{ width: `${p.v}%`, background: p.c }} title={`${p.label}: ${p.v.toFixed(1)}%`} /> : null))}
      </div>
      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px]">
        {parts.map((p) => (
          <span key={p.label} className="flex items-center gap-1">
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: p.c }} />
            <span className="text-mute">{p.label}</span>
            <span className="num">{p.v == null ? "—" : `${p.v.toFixed(1)}%`}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

/** The pool's buys, sells, makers and volume for a window, from the feed; nothing for a pool the feed does not carry. */
export function WindowBar({ pool }: { pool: MemePool | undefined }) {
  const [tf, setTf] = useState<Timeframe>("m5");
  const w = pool?.windows?.[tf];
  if (!pool?.windows) return null;
  const cells = [
    { label: `${tfLabel(tf)} Vol`, value: compactUsd(w?.volumeUsd ?? null), cls: "" },
    { label: "Buys", value: compactNumber(w?.buys ?? null), cls: "text-up" },
    { label: "Sells", value: compactNumber(w?.sells ?? null), cls: "text-down" },
    { label: "Change", value: w?.changePct == null ? "—" : pct(w.changePct), cls: w?.changePct == null ? "" : w.changePct >= 0 ? "text-up" : "text-down" },
  ];
  const total = (w?.buys ?? 0) + (w?.sells ?? 0);
  return (
    <div className="border-b border-line">
      <div className="flex items-center justify-between px-3 pt-2">
        <span className="text-[11px] text-mute">Pool activity</span>
        <div className="flex gap-0.5" role="radiogroup" aria-label="Activity window">
          {TIMEFRAMES.map((t) => (
            <button
              key={t.value}
              type="button"
              role="radio"
              aria-checked={tf === t.value}
              onClick={() => setTf(t.value)}
              className={cx("h-5 rounded px-1.5 text-[11px]", tf === t.value ? "bg-select text-ink" : "text-mute hover:text-ink")}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-4 gap-1 px-3 py-2">
        {cells.map((c) => (
          <div key={c.label} className="min-w-0">
            <div className="truncate text-[10px] text-faint">{c.label}</div>
            <div className={cx("num truncate text-[12px] font-medium", c.cls)}>{c.value}</div>
          </div>
        ))}
      </div>
      {total > 0 && (
        <div className="mx-3 mb-2 flex h-1 overflow-hidden rounded-full" title={`${w?.buys} buys, ${w?.sells} sells`}>
          <span className="bg-up" style={{ width: `${((w?.buys ?? 0) / total) * 100}%` }} />
          <span className="flex-1 bg-down" />
        </div>
      )}
      <p className="px-3 pb-2 text-[10px] text-faint">
        Makers {compactNumber(w?.buyers ?? null)} buying / {compactNumber(w?.sellers ?? null)} selling · GeckoTerminal
      </p>
    </div>
  );
}

function Fact({ label, value, tone, title }: { label: string; value: React.ReactNode; tone?: "up" | "down" | "warn"; title?: string }) {
  return (
    <div className="min-w-0 rounded-md bg-white/[0.03] px-2 py-1.5" title={title}>
      <dt className="truncate text-[10px] text-mute">{label}</dt>
      <dd className={cx("num mt-0.5 truncate text-[12px]", tone === "up" ? "text-up" : tone === "down" ? "text-down" : tone === "warn" ? "text-warn" : "")}>{value}</dd>
    </div>
  );
}

export function TokenInfoPanel({
  info,
  error,
  reload,
  safety,
}: {
  info: TokenInfo | undefined;
  error: unknown;
  reload: () => void;
  safety: { badge: string; score: number; incomplete: boolean } | null | undefined;
}) {
  return (
    <section className="border-t border-line p-3 text-[12px]" aria-label="Token info">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="font-semibold">Token info</h3>
        <button type="button" onClick={reload} className="text-mute hover:text-ink" aria-label="Refresh token info" title="Refresh">
          <Icon name="refresh" size={12} />
        </button>
      </div>
      {error && !info ? (
        <Failure error={error} compact onRetry={reload} />
      ) : !info ? (
        <div className="grid grid-cols-3 gap-1.5">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-10" />
          ))}
        </div>
      ) : (
        <>
          <dl className="grid grid-cols-3 gap-1.5">
            <Fact
              label="Holders (GT)"
              value={compactNumber(info.holders?.count ?? null)}
              title={info.holders?.updatedAt ? `GeckoTerminal's count, updated ${new Date(info.holders.updatedAt).toUTCString()}` : "GeckoTerminal's count"}
            />
            <Fact label="Top 10" value={info.holders?.top10Pct == null ? "—" : `${info.holders.top10Pct.toFixed(1)}%`} tone={(info.holders?.top10Pct ?? 0) > 50 ? "warn" : undefined} />
            <Fact
              label="Dev holds"
              value={info.developer.holdingPct == null ? "—" : `${info.developer.holdingPct.toFixed(2)}%`}
              tone={(info.developer.holdingPct ?? 0) > 10 ? "warn" : undefined}
              title={info.developer.address ?? undefined}
            />
            <Fact label="Mint auth." value={info.mintAuthority == null ? "—" : info.mintAuthority === "revoked" ? "Revoked" : "Active"} tone={info.mintAuthority === "active" ? "down" : info.mintAuthority === "revoked" ? "up" : undefined} />
            <Fact label="Freeze auth." value={info.freezeAuthority == null ? "—" : info.freezeAuthority === "revoked" ? "Revoked" : "Active"} tone={info.freezeAuthority === "active" ? "down" : info.freezeAuthority === "revoked" ? "up" : undefined} />
            <Fact label="Honeypot" value={info.honeypot === "unknown" ? "Unknown" : info.honeypot === "yes" ? "Yes" : "No"} tone={info.honeypot === "yes" ? "down" : info.honeypot === "no" ? "up" : undefined} />
            <Fact label="GT score" value={info.score == null ? "—" : info.score.toFixed(0)} title="GeckoTerminal's own trust score, 0-100" />
            <Fact
              label="Launchpad"
              value={info.launchpad ? (info.launchpad.completed ? "Graduated" : info.launchpad.graduationPct != null ? `${info.launchpad.graduationPct.toFixed(0)}%` : "On curve") : "—"}
              tone={info.launchpad?.completed ? "up" : undefined}
            />
            <Fact
              label="XORR safety"
              value={safety ? `${safety.score}/100${safety.incomplete ? "*" : ""}` : "—"}
              tone={safety ? (safety.score >= 70 ? "up" : safety.score >= 40 ? "warn" : "down") : undefined}
              title={safety ? `${safety.badge}${safety.incomplete ? "; some on-chain checks could not be read" : ""}` : undefined}
            />
          </dl>
          {info.holders && <Distribution h={info.holders} className="mt-3" />}
          {info.categories.length > 0 && (
            <div className="mt-2.5 flex flex-wrap gap-1">
              {info.categories.map((c) => (
                <span key={c} className="rounded bg-white/[0.05] px-1.5 py-0.5 text-[10px] text-ink-2">
                  {c}
                </span>
              ))}
            </div>
          )}
          {info.description && <p className="mt-2.5 line-clamp-3 text-[11px] leading-relaxed text-mute">{info.description}</p>}
          {info.links.length > 0 && (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {info.links.map((l) => (
                <a key={l.url} href={l.url} target="_blank" rel="noreferrer" className="inline-flex h-6 items-center gap-1 rounded-md border border-line-strong px-2 text-[11px] text-ink-2 hover:bg-white/5 hover:text-ink">
                  <Icon name={LINK_ICON[l.kind]} size={11} /> {l.label}
                </a>
              ))}
            </div>
          )}
          <p className="mt-2.5 text-[10px] text-faint">
            GeckoTerminal · <Age at={info.observedAt} /> ago
          </p>
        </>
      )}
    </section>
  );
}
