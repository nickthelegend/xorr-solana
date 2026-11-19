"use client";
/**
 * The market terminal's candle chart.
 *
 * Attribution notice: TradingView Lightweight Charts™, Copyright (c) 2025 TradingView, Inc. https://www.tradingview.com/
 * Licensed under the Apache License, Version 2.0. The library's attribution logo stays on, and the chart footer links to
 * the library's page.
 */
import { useEffect, useRef } from "react";
import { THEME } from "@/lib/theme";
import { AreaSeries, CandlestickSeries, ColorType, createChart, type IChartApi, type ISeriesApi, type UTCTimestamp } from "lightweight-charts";

export type Candle = [t: number, o: number, h: number, l: number, c: number];

/**
 * `mode="line"` draws the same closes as Robinhood's area line (green when the range rose, red when it fell) instead of
 * candles; the default stays candles.
 */
export function CandleChart({ rows, className, mode = "candles" }: { rows: Candle[]; className?: string; mode?: "candles" | "line" }) {
  const host = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi | null>(null);
  const series = useRef<ISeriesApi<"Candlestick"> | ISeriesApi<"Area"> | null>(null);

  useEffect(() => {
    if (!host.current) return;
    const c = createChart(host.current, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: THEME.panel },
        textColor: "rgba(255,255,255,0.5)",
        fontFamily: "var(--font-inter), ui-sans-serif, system-ui",
        fontSize: 11,
        attributionLogo: true,
      },
      grid: {
        vertLines: { color: "rgba(255,255,255,0.035)" },
        horzLines: { color: "rgba(255,255,255,0.035)" },
      },
      rightPriceScale: { borderColor: "rgba(255,255,255,0.08)" },
      timeScale: { borderColor: "rgba(255,255,255,0.08)", timeVisible: true, secondsVisible: false },
      crosshair: {
        vertLine: { color: "rgba(255,255,255,0.25)", labelBackgroundColor: "#262626" },
        horzLine: { color: "rgba(255,255,255,0.25)", labelBackgroundColor: "#262626" },
      },
    });
    const priceFormat = { type: "custom" as const, minMove: 1e-10, formatter: (p: number) => fmtAxis(p) };
    series.current =
      mode === "line"
        ? c.addSeries(AreaSeries, { lineColor: THEME.up, topColor: "rgba(48,209,88,0.22)", bottomColor: "rgba(48,209,88,0)", lineWidth: 2, priceFormat })
        : c.addSeries(CandlestickSeries, {
            upColor: THEME.up,
            downColor: THEME.down,
            borderUpColor: THEME.up,
            borderDownColor: THEME.down,
            wickUpColor: THEME.up,
            wickDownColor: THEME.down,
            priceFormat,
          });
    chart.current = c;
    // A chart first laid out at zero width (a stacked phone layout settling) fits its candles again once it has a size.
    let lastWidth = 0;
    const ro = new ResizeObserver(([e]) => {
      const w = Math.round(e?.contentRect.width ?? 0);
      if (w > 0 && Math.abs(w - lastWidth) > 40) {
        lastWidth = w;
        c.timeScale().fitContent();
      }
    });
    ro.observe(host.current);
    return () => {
      ro.disconnect();
      c.remove();
      chart.current = null;
      series.current = null;
    };
  }, [mode]);

  useEffect(() => {
    if (!series.current || !chart.current) return;
    const seen = new Set<number>();
    const data = rows
      .filter((r) => r.length >= 5 && r.slice(1, 5).every(Number.isFinite))
      .map((r) => ({ time: Math.floor(r[0] / 1000) as UTCTimestamp, open: r[1], high: r[2], low: r[3], close: r[4] }))
      .sort((a, b) => a.time - b.time)
      .filter((d) => (seen.has(d.time) ? false : (seen.add(d.time), true)));
    if (mode === "line") {
      const s = series.current as ISeriesApi<"Area">;
      const rose = data.length > 1 && data[data.length - 1]!.close >= data[0]!.close;
      s.applyOptions(
        rose
          ? { lineColor: THEME.up, topColor: "rgba(48,209,88,0.22)", bottomColor: "rgba(48,209,88,0)" }
          : { lineColor: THEME.down, topColor: "rgba(255,69,58,0.22)", bottomColor: "rgba(255,69,58,0)" },
      );
      s.setData(data.map((d) => ({ time: d.time, value: d.close })));
    } else (series.current as ISeriesApi<"Candlestick">).setData(data);
    chart.current.timeScale().fitContent();
  }, [rows, mode]);

  return <div ref={host} className={className} />;
}

function fmtAxis(p: number) {
  const digits = p >= 1000 ? 2 : p >= 1 ? 3 : p >= 0.01 ? 5 : 9;
  return p.toLocaleString("en-US", { minimumFractionDigits: Math.min(digits, 2), maximumFractionDigits: digits });
}
