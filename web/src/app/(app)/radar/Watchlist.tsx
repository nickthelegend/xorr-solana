"use client";
// MIT · Copyright (c) 2026 Nivesh Gajengi
/**
 * Radar's watchlist (2026-12-07): saved tokens checked against CoinGecko every five minutes while Radar is open
 * (`POST /market/radar/watch`), the alerts that fired, a browser notification for each new one, and Telegram when the
 * server has a bot (else the server's own "Setup required").
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import { Icon } from "@/components/Icon";
import { Badge, Change, Empty, Failure, Skeleton, Star, TokenAvatar, cx } from "@/components/ui";
import { age, compactUsd, pct, price } from "@/lib/format";
import { radar, type RadarWatchCheck } from "@/lib/radar";
import { takeFresh, telegramCode, toggleWatch, useWatchlist, watchItems } from "@/lib/radarWatch";
import { useApi } from "@/lib/useApi";
import { Attribution } from "./parts";

const RULE_LABEL: Record<string, string> = { volume: "Volume spike", liquidity: "Liquidity drop", ath: "New high" };

type Perm = NotificationPermission | "unsupported";
const permSubs = new Set<() => void>();
function usePermission(): [Perm, () => void] {
  const perm = useSyncExternalStore(
    (f) => {
      permSubs.add(f);
      return () => void permSubs.delete(f);
    },
    (): Perm => (typeof Notification === "undefined" ? "unsupported" : Notification.permission),
    (): Perm => "default",
  );
  const ask = () => {
    if (typeof Notification === "undefined") return;
    void Notification.requestPermission().then(() => permSubs.forEach((f) => f()));
  };
  return [perm, ask];
}

/** The five-minute check, mounted with Radar whatever the view, so alerts fire while any of it is open. */
export function useWatchCheck() {
  const w = useWatchlist();
  const mints = w.items.map((i) => i.mint).join(",");
  const q = useApi<RadarWatchCheck>(mints ? `radar:watch:${mints}` : null, () => radar.watch(watchItems(w.items)), { refreshMs: 5 * 60_000, staleMs: 4 * 60_000, retryMs: 60_000 });
  const data = q.data;
  useEffect(() => {
    if (!data) return;
    const fresh = takeFresh(data.items.flatMap((s) => s.alerts.map((a) => ({ mint: s.mint, symbol: s.symbol, rule: a.rule, text: a.text }))));
    if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
    for (const a of fresh) new Notification(`Radar · ${a.symbol}`, { body: `${a.text}\nData provided by CoinGecko`, tag: a.key, icon: "/icon.png" });
  }, [data]);
  return q;
}

function TelegramButton() {
  const w = useWatchlist();
  const t = useApi("radar:telegram", () => radar.telegram(), { staleMs: 10 * 60_000 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  if (t.data && !t.data.ready)
    return (
      <span className="inline-flex h-9 items-center gap-1.5 rounded-full bg-raise px-3 text-[12px] text-mute" title={t.data.setup ?? undefined}>
        <Icon name="telegram" size={13} /> Telegram <Badge tone="warn">Setup required</Badge>
      </span>
    );
  return (
    <>
      <button
        type="button"
        disabled={!t.data || busy || !w.items.length}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            const r = await radar.linkTelegram(telegramCode(), watchItems(w.items));
            window.open(r.url, "_blank", "noopener");
          } catch (e) {
            setError(e);
          } finally {
            setBusy(false);
          }
        }}
        className="press inline-flex h-9 items-center gap-1.5 rounded-full bg-raise px-3 text-[12px] font-semibold text-ink-2 hover:text-ink disabled:opacity-40"
      >
        <Icon name="telegram" size={13} /> {busy ? "Linking…" : "Telegram"}
      </button>
      {error != null && <Failure compact error={error} className="w-full" />}
    </>
  );
}

export function WatchlistView({ check, current, onPick }: { check: ReturnType<typeof useWatchCheck>; current: string | null; onPick: (mint: string) => void }) {
  const w = useWatchlist();
  const [perm, askPerm] = usePermission();
  const live = new Map((check.data?.items ?? []).map((s) => [s.mint, s]));
  return (
    <section>
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-3">
        <button
          type="button"
          onClick={askPerm}
          disabled={perm !== "default"}
          className={cx("press inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold", perm === "granted" ? "bg-raise text-up" : "bg-btn text-btn-ink disabled:bg-raise disabled:text-mute")}
        >
          <Icon name="bell" size={13} /> {perm === "granted" ? "Browser alerts on" : perm === "denied" ? "Browser alerts blocked" : perm === "unsupported" ? "No browser alerts here" : "Browser alerts"}
        </button>
        <TelegramButton />
        <span className="ml-auto text-[11px] text-faint">{w.items.length}/20</span>
      </div>

      {!w.items.length ? (
        <Empty icon="star" title="No saved tokens" detail="Star one on Radar." />
      ) : (
        w.items.map((it) => {
          const s = live.get(it.mint);
          const liqMove = s?.liquidityUsd != null && it.liquidityAtSave ? (s.liquidityUsd / it.liquidityAtSave - 1) * 100 : null;
          return (
            <div key={it.mint} className={cx("flex items-start gap-3 border-b border-line px-3 py-3", it.mint === current && "bg-select")}>
              <button type="button" onClick={() => onPick(it.mint)} className="flex min-w-0 flex-1 items-start gap-3 text-left">
                <TokenAvatar src={s?.imageUrl ?? it.imageUrl} name={it.symbol} size={40} />
                <span className="min-w-0 flex-1">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span className="truncate text-[14px] font-semibold">{it.symbol}</span>
                    <span className="min-w-0 truncate text-[12px] text-mute">{it.name}</span>
                  </span>
                  {s ? (
                    <>
                      <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px]">
                        <span className="num text-ink-2">{price(s.priceUsd)}</span>
                        <Change value={s.change1hPct}>{pct(s.change1hPct, 1)} 1h</Change>
                        <Change value={s.change24hPct}>{pct(s.change24hPct, 1)} 24h</Change>
                      </span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-faint">
                        <span className="num">
                          L {compactUsd(s.liquidityUsd)}
                          {liqMove != null && <Change value={liqMove}> {pct(liqMove, 0)}</Change>}
                        </span>
                        <span className="num">V 1h {compactUsd(s.volumeH1Usd)}</span>
                        <span className="num">ATH {price(s.athUsd)} ({pct(s.athChangePct, 0)})</span>
                      </span>
                      {s.alerts.length > 0 && (
                        <span className="mt-1 flex flex-wrap gap-1">
                          {s.alerts.map((a) => (
                            <Badge key={a.rule} tone={a.rule === "liquidity" ? "down" : a.rule === "ath" ? "up" : "warn"}>
                              <Icon name="bell" size={9} /> {RULE_LABEL[a.rule]}
                            </Badge>
                          ))}
                        </span>
                      )}
                    </>
                  ) : check.error ? null : (
                    <Skeleton className="mt-1.5 h-3 w-48" />
                  )}
                </span>
              </button>
              <Star on onToggle={() => toggleWatch({ ...it, liquidityUsd: it.liquidityAtSave })} label={it.symbol} className="mt-2" />
            </div>
          );
        })
      )}
      {check.error != null && w.items.length > 0 && <Failure error={check.error} onRetry={check.reload} compact className="m-3" />}

      {w.feed.length > 0 && (
        <div className="border-b border-line px-3 py-3">
          <h3 className="flex items-center gap-1.5 text-[12px] font-semibold">
            <Icon name="bell" size={12} className="text-lavender" /> Alerts
          </h3>
          <ul className="mt-1.5 space-y-1">
            {w.feed.slice(0, 10).map((a) => (
              <li key={`${a.key}${a.at}`} className="flex items-start justify-between gap-3 text-[12px] text-ink-2">
                <span className="min-w-0">{a.text}</span>
                <span className="num shrink-0 text-faint">{age(a.at)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="px-3 py-3">
        <Attribution source={check.data?.source} at={check.data?.at} />
      </div>
    </section>
  );
}
