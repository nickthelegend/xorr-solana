"use client";
/**
 * An area chart of the portfolio's recorded value (`/portfolio/history`). TradingView Lightweight Charts™,
 * Copyright (c) 2025 TradingView, Inc. https://www.tradingview.com/ (Apache-2.0); its attribution logo stays on.
 */
import { useEffect, useRef } from "react";
import { AreaSeries, ColorType, createChart, type IChartApi, type ISeriesApi, type UTCTimestamp } from "lightweight-charts";
import { THEME } from "@/lib/theme";

export function ValueChart({ points, className }: { points: { at: number; totalUsd: number }[]; className?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi | null>(null);
  const series = useRef<ISeriesApi<"Area"> | null>(null);
  useEffect(() => {
    if (!host.current) return;
    const c = createChart(host.current, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: THEME.panel }, textColor: "rgba(255,255,255,0.45)", fontSize: 11, attributionLogo: true },
      grid: { vertLines: { visible: false }, horzLines: { color: "rgba(255,255,255,0.04)" } },
      rightPriceScale: { borderVisible: false },
      timeScale: { borderVisible: false, timeVisible: true },
    });
    series.current = c.addSeries(AreaSeries, {
      lineColor: THEME.accent,
      topColor: "rgba(171,159,242,0.28)",
      bottomColor: "rgba(171,159,242,0)",
      lineWidth: 2,
    });
    chart.current = c;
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
    };
  }, []);
  useEffect(() => {
    const seen = new Set<number>();
    const data = points
      .map((p) => ({ time: Math.floor(p.at / 1000) as UTCTimestamp, value: p.totalUsd }))
      .sort((a, b) => a.time - b.time)
      .filter((d) => (seen.has(d.time) ? false : (seen.add(d.time), true)));
    series.current?.setData(data);
    chart.current?.timeScale().fitContent();
  }, [points]);
  return <div ref={host} className={className} />;
}
