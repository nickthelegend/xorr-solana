"use client";
/**
 * The position on its chart (2026-11-19), the phone's `src/position/PositionChart.tsx`: the real candles around the hold
 * with the entry, the live or exit price and the liquidation price drawn as lines across them, and the open and close
 * pinned where they happened.
 *
 * TradingView Lightweight Charts™, Copyright (c) 2025 TradingView, Inc. https://www.tradingview.com/ (Apache-2.0); its
 * attribution logo stays on.
 */
import { useEffect, useRef } from "react";
import { CandlestickSeries, ColorType, LineStyle, createChart, createSeriesMarkers, type IChartApi, type ISeriesApi, type SeriesMarker, type Time, type UTCTimestamp } from "lightweight-charts";
import type { OhlcRow } from "@/lib/social";
import { THEME } from "@/lib/theme";

export type ChartLines = {
  side: "long" | "short" | null;
  entry: number | null;
  exit: number | null;
  mark: number | null;
  liq: number | null;
  openedAt: number | null;
  closedAt: number | null;
  pnl: number | null;
};

function fmt(p: number) {
  const digits = p >= 1000 ? 2 : p >= 1 ? 3 : p >= 0.01 ? 5 : 9;
  return p.toLocaleString("en-US", { minimumFractionDigits: Math.min(digits, 2), maximumFractionDigits: digits });
}

export function PositionChart({ rows, p, className }: { rows: OhlcRow[]; p: ChartLines; className?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi | null>(null);
  const series = useRef<ISeriesApi<"Candlestick"> | null>(null);

  useEffect(() => {
    if (!host.current) return;
    const c = createChart(host.current, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: THEME.panel }, textColor: "rgba(255,255,255,0.5)", fontSize: 11, attributionLogo: true },
      grid: { vertLines: { color: "rgba(255,255,255,0.03)" }, horzLines: { color: "rgba(255,255,255,0.035)" } },
      rightPriceScale: { borderColor: "rgba(255,255,255,0.08)" },
      timeScale: { borderColor: "rgba(255,255,255,0.08)", timeVisible: true, secondsVisible: false },
      crosshair: {
        vertLine: { color: "rgba(255,255,255,0.25)", labelBackgroundColor: "#262626" },
        horzLine: { color: "rgba(255,255,255,0.25)", labelBackgroundColor: "#262626" },
      },
    });
    series.current = c.addSeries(CandlestickSeries, {
      upColor: THEME.up,
      downColor: THEME.down,
      borderUpColor: THEME.up,
      borderDownColor: THEME.down,
      wickUpColor: THEME.up,
      wickDownColor: THEME.down,
      priceFormat: { type: "custom", minMove: 1e-10, formatter: fmt },
    });
    chart.current = c;
    return () => {
      c.remove();
      chart.current = null;
      series.current = null;
    };
  }, []);

  useEffect(() => {
    const s = series.current;
    const c = chart.current;
    if (!s || !c) return;
    const seen = new Set<number>();
    const data = rows
      .map((r) => ({ time: Math.floor(r[0] / 1000) as UTCTimestamp, open: r[1], high: r[2], low: r[3], close: r[4] }))
      .sort((a, b) => a.time - b.time)
      .filter((d) => (seen.has(d.time) ? false : (seen.add(d.time), true)));
    s.setData(data);
    const lines = [
      p.entry != null && s.createPriceLine({ price: p.entry, color: THEME.lavender, lineWidth: 2, lineStyle: LineStyle.Solid, axisLabelVisible: true, title: "Entry" }),
      p.exit != null && s.createPriceLine({ price: p.exit, color: p.pnl != null && p.pnl < 0 ? THEME.down : THEME.up, lineWidth: 2, lineStyle: LineStyle.Solid, axisLabelVisible: true, title: "Exit" }),
      p.exit == null && p.mark != null && s.createPriceLine({ price: p.mark, color: p.pnl != null && p.pnl < 0 ? THEME.down : THEME.up, lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: "Now" }),
      p.liq != null && s.createPriceLine({ price: p.liq, color: THEME.down, lineWidth: 1, lineStyle: LineStyle.LargeDashed, axisLabelVisible: true, title: "Liq." }),
    ].filter(Boolean) as ReturnType<typeof s.createPriceLine>[];
    // The open and the close, pinned on the candle they fell in.
    const near = (t: number | null) => {
      if (t == null || !data.length) return null;
      const sec = Math.floor(t / 1000);
      let best = data[0]!;
      for (const d of data) if (Math.abs(d.time - sec) < Math.abs(best.time - sec)) best = d;
      return best.time;
    };
    const marks: SeriesMarker<Time>[] = [];
    const o = near(p.openedAt);
    if (o != null) marks.push({ time: o, position: p.side === "short" ? "aboveBar" : "belowBar", color: THEME.lavender, shape: p.side === "short" ? "arrowDown" : "arrowUp", text: "Open" });
    const x = near(p.closedAt);
    if (x != null) marks.push({ time: x, position: "aboveBar", color: THEME.ink, shape: "circle", text: "Close" });
    const m = createSeriesMarkers(s, marks.sort((a, b) => (a.time as number) - (b.time as number)));
    c.timeScale().fitContent();
    return () => {
      lines.forEach((l) => s.removePriceLine(l));
      m.detach();
    };
  }, [rows, p.entry, p.exit, p.mark, p.liq, p.openedAt, p.closedAt, p.pnl, p.side]);

  return <div ref={host} className={className} />;
}
