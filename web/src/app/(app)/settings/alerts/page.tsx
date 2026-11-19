"use client";
/**
 * Price alerts, `/settings/alerts` (2026-11-19): the alerts the server watches for you (`server/src/routes/alerts.ts`).
 * Add one (a market, above or below, a price), pause or resume it, or delete it. The server checks that something can
 * price the market before it keeps the alert, and says so when nothing can; a fired alert lands in the inbox.
 */
import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { Empty, Failure, cx } from "@/components/ui";
import { social } from "@/components/social/api";
import { BackButton, Page, Pill, RowsSkeleton, rise } from "@/components/social/parts";
import { describe } from "@/lib/errors";
import { price as fmtPrice } from "@/lib/format";
import { alertSymbol, chatTime, priceAlertBody, priceAlertProblem, type AlertRow, type PriceAlertDraft } from "@/lib/social";
import { load, useApi } from "@/lib/useApi";
import { useNow } from "@/lib/useNow";
import { xorr } from "@/lib/xorr";

const KEY = "social:alerts";

function NewAlert() {
  const [d, setD] = useState<PriceAlertDraft>({ symbol: "SOL", direction: "above", level: "" });
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  const sym = alertSymbol(d.symbol);
  const live = useApi(sym.length >= 2 ? `price:${sym}` : null, () => xorr.price(sym), { staleMs: 30_000 });
  const check = priceAlertProblem(d);

  async function add() {
    if (check || busy) return;
    setBusy(true);
    setProblem(null);
    setAdded(null);
    try {
      const row = await social.createAlert(priceAlertBody(d));
      setAdded(row.name);
      setD((x) => ({ ...x, level: "" }));
      void load(KEY, social.alerts);
    } catch (e) {
      setProblem(describe(e).detail);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="sx-fade rounded-panel bg-panel p-4 sm:p-5"
      onSubmit={(e) => {
        e.preventDefault();
        void add();
      }}
    >
      <div className="flex items-center gap-3">
        <img src="/art/icons/bell.png" alt="" width={32} height={32} className="h-8 w-8 object-contain" />
        <div>
          <h2 className="text-[15px] font-semibold">New price alert</h2>
          <p className="text-[12px] text-mute">We tell you when it crosses.</p>
        </div>
      </div>
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto] sm:items-end">
        <label className="block">
          <span className="mb-1.5 block text-[12px] text-mute">Market</span>
          <input
            value={d.symbol}
            onChange={(e) => setD((x) => ({ ...x, symbol: e.target.value }))}
            placeholder="SOL"
            autoCapitalize="characters"
            spellCheck={false}
            className="h-11 w-full rounded-[12px] border border-line-strong bg-bg px-3 text-[14px] uppercase outline-none focus:border-lavender"
          />
        </label>
        <div role="radiogroup" aria-label="Direction" className="flex h-11 rounded-[12px] bg-raise p-1">
          {(["above", "below"] as const).map((dir) => (
            <button
              key={dir}
              type="button"
              role="radio"
              aria-checked={d.direction === dir}
              onClick={() => setD((x) => ({ ...x, direction: dir }))}
              className={cx("sx-press h-full rounded-[9px] px-3.5 text-[13px] font-medium capitalize", d.direction === dir ? "bg-white/[0.09] text-ink" : "text-mute hover:text-ink")}
            >
              {dir}
            </button>
          ))}
        </div>
        <label className="block">
          <span className="mb-1.5 block text-[12px] text-mute">Price in USD</span>
          <div className="flex h-11 items-center rounded-[12px] border border-line-strong bg-bg focus-within:border-lavender">
            <span className="pl-3 text-[14px] text-mute">$</span>
            <input
              value={d.level}
              inputMode="decimal"
              onChange={(e) => setD((x) => ({ ...x, level: e.target.value.replace(/[^0-9.]/g, "") }))}
              placeholder={live.data?.price != null ? String(Math.round(live.data.price * 100) / 100) : "0.00"}
              className="num h-full min-w-0 flex-1 bg-transparent pl-1 pr-3 text-[14px] outline-none placeholder:text-faint"
            />
          </div>
        </label>
        <Pill type="submit" disabled={!!check || busy} className="sm:min-w-[120px]">
          {busy ? "Adding…" : "Add alert"}
        </Pill>
      </div>
      <p className="mt-3 text-[12px]" aria-live="polite">
        {problem ? (
          <span className="text-down">{problem}</span>
        ) : added ? (
          <span className="inline-flex items-center gap-1.5 text-ink-2">
            <Icon name="check" size={13} className="text-ink" /> Added: {added}
          </span>
        ) : live.data?.price != null ? (
          <span className="text-mute">
            {sym} is <span className="num text-ink-2">{fmtPrice(live.data.price)}</span> now.
          </span>
        ) : live.error ? (
          <span className="text-mute">No live price for {sym}. The server will say if it can’t watch it.</span>
        ) : (
          <span className="text-faint">{check === "Enter a price above zero" ? "Pick a level to watch." : check ?? ""}</span>
        )}
      </p>
    </form>
  );
}

function AlertLine({ a, i }: { a: AlertRow; i: number }) {
  const now = useNow();
  const [busy, setBusy] = useState<"toggle" | "delete" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const on = a.enabled !== false;

  async function run(what: "toggle" | "delete") {
    setBusy(what);
    setProblem(null);
    try {
      if (what === "toggle") await social.setAlert(a.id, !on);
      else await social.deleteAlert(a.id);
      void load(KEY, social.alerts);
    } catch (e) {
      setProblem(describe(e).detail);
    } finally {
      setBusy(null);
      setConfirm(false);
    }
  }

  const enter = rise(i);
  return (
    <li style={enter.style} className={cx("px-4 py-3", enter.className)}>
      <div className="flex flex-wrap items-center gap-3">
        <span className={cx("flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-raise", !on && "opacity-50")}>
          <img src="/art/icons/bell.png" alt="" width={24} height={24} className="h-6 w-6 object-contain" />
        </span>
        <span className="min-w-0 flex-1 basis-[180px]">
          <span className={cx("block truncate text-[14px] font-semibold", !on && "text-mute")}>{a.name}</span>
          <span className="block truncate text-[12px] text-mute">
            {!on
              ? "Paused"
              : a.lastFiredAt
                ? `Went off ${chatTime(a.lastFiredAt, now || undefined)}${/^\d+[mh]$/.test(chatTime(a.lastFiredAt, now || undefined)) ? " ago" : ""}${a.fireCount && a.fireCount > 1 ? ` · ${a.fireCount} times` : ""}${a.armed === false ? " · waits to reset" : ""}`
                : "Watching"}
          </span>
        </span>
        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            role="switch"
            aria-checked={on}
            aria-label={on ? `Pause ${a.name}` : `Resume ${a.name}`}
            disabled={!!busy}
            onClick={() => void run("toggle")}
            className={cx("sx-press relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-50", on ? "bg-btn" : "bg-raise")}
          >
            <span className={cx("absolute top-1 h-5 w-5 rounded-full transition-transform duration-200 motion-reduce:transition-none", on ? "left-1 translate-x-5 bg-btn-ink" : "left-1 bg-mute")} />
          </button>
          {confirm ? (
            <>
              <Pill kind="danger" className="h-9 px-3 sm:h-9" disabled={!!busy} onClick={() => void run("delete")}>
                {busy === "delete" ? "Deleting…" : "Delete"}
              </Pill>
              <Pill kind="ghost" className="h-9 px-3 sm:h-9" onClick={() => setConfirm(false)}>
                Keep
              </Pill>
            </>
          ) : (
            <button type="button" aria-label={`Delete ${a.name}`} onClick={() => setConfirm(true)} className="sx-press inline-flex h-11 w-11 items-center justify-center rounded-full text-mute hover:bg-white/5 hover:text-ink sm:h-9 sm:w-9">
              <Icon name="close" size={15} />
            </button>
          )}
        </div>
      </div>
      {problem && <p className="mt-2 text-right text-[12px] text-down">{problem}</p>}
    </li>
  );
}

export default function AlertsPage() {
  const alerts = useApi(KEY, social.alerts, { refreshMs: 60_000 });
  const price = (alerts.data ?? []).filter((a) => a.kind === "price" || a.kind == null);
  const other = (alerts.data ?? []).filter((a) => a.kind && a.kind !== "price");
  return (
    <Page width={820}>
      <div className="flex min-h-[52px] items-center gap-2">
        <BackButton fallback="/settings" />
        <div>
          <h1 className="text-[20px] font-semibold tracking-[-0.015em]">Price alerts</h1>
          <p className="text-[12px] text-mute">Fired alerts land in your inbox.</p>
        </div>
      </div>
      <div className="mt-2 space-y-4">
        <NewAlert />
        <section className="overflow-hidden rounded-panel bg-panel">
          <div className="flex items-center justify-between px-4 pb-1 pt-4">
            <h2 className="text-[14px] font-semibold">Your alerts</h2>
            <Link href="/inbox?tab=notifications" className="text-[12px] font-medium text-ink hover:underline">
              See what fired
            </Link>
          </div>
          {alerts.error && !alerts.data ? (
            <Failure error={alerts.error} onRetry={alerts.reload} />
          ) : !alerts.data ? (
            <RowsSkeleton rows={3} />
          ) : price.length + other.length === 0 ? (
            <Empty art="alerts-empty" title="No alerts yet" detail="Add one above. We’ll ping your inbox when it fires." />
          ) : (
            <ul className="divide-y divide-line">
              {[...price, ...other].map((a, i) => (
                <AlertLine key={a.id} a={a} i={i} />
              ))}
            </ul>
          )}
        </section>
      </div>
    </Page>
  );
}
