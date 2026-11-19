"use client";
/**
 * Two or three backtests on one time axis, each as its move from its own first bar (2026-11-19). Lines take the theme's
 * own inks (white, grey, dark grey) so green and red stay for gains and losses. TradingView Lightweight Charts™,
 * Copyright (c) 2025 TradingView, Inc. https://www.tradingview.com/ (Apache-2.0); its attribution logo stays on.
 */
import { useEffect, useRef } from "react";
import { ColorType, CrosshairMode, LineSeries, LineStyle, createChart, type IChartApi, type ISeriesApi, type UTCTimestamp } from "lightweight-charts";
import { THEME } from "@/lib/theme";

/** The line colours, in column order. */
export const COMPARE_INKS = [THEME.ink, THEME.second, THEME.third] as const;

const fmt = (v: number) => `${v > 0 ? "+" : v < 0 ? "-" : ""}${Math.abs(v).toFixed(2)}%`;

export function CompareChart({ series, className, label }: { series: { id: string; points: { at: number; value: number }[] }[]; className?: string; label: string }) {
  const host = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi | null>(null);
  const lines = useRef<ISeriesApi<"Line">[]>([]);

  useEffect(() => {
    if (!host.current) return;
    const c = createChart(host.current, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: THEME.panel }, textColor: "rgba(247,247,248,0.45)", fontSize: 11, attributionLogo: true, fontFamily: "Inter, ui-sans-serif, system-ui" },
      grid: { vertLines: { visible: false }, horzLines: { color: "rgba(247,247,248,0.04)" } },
      rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.1, bottom: 0.08 } },
      timeScale: { borderVisible: false, fixLeftEdge: true, fixRightEdge: true },
      crosshair: {
        mode: CrosshairMode.Magnet,
        vertLine: { color: "rgba(247,247,248,0.25)", style: LineStyle.Dashed, labelBackgroundColor: THEME.raise },
        horzLine: { color: "rgba(247,247,248,0.18)", style: LineStyle.Dashed, labelBackgroundColor: THEME.raise },
      },
      localization: { priceFormatter: fmt },
      handleScroll: { mouseWheel: false, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
      handleScale: { mouseWheel: false, pinch: true, axisPressedMouseMove: false },
    });
    chart.current = c;
    return () => {
      c.remove();
      chart.current = null;
      lines.current = [];
    };
  }, []);

  useEffect(() => {
    const c = chart.current;
    if (!c) return;
    for (const l of lines.current) c.removeSeries(l);
    lines.current = series.map((s, i) => {
      const l = c.addSeries(LineSeries, {
        color: COMPARE_INKS[i % COMPARE_INKS.length],
        lineWidth: 2,
        priceLineVisible: false,
        lastValueVisible: true,
        crosshairMarkerRadius: 3,
        priceFormat: { type: "custom", formatter: fmt, minMove: 0.01 },
      });
      const seen = new Set<number>();
      l.setData(
        s.points
          .map((p) => ({ time: Math.floor(p.at / 1000) as UTCTimestamp, value: p.value }))
          .sort((a, b) => a.time - b.time)
          .filter((d) => (seen.has(d.time) ? false : (seen.add(d.time), true))),
      );
      return l;
    });
    lines.current[0]?.createPriceLine({ price: 0, color: "rgba(247,247,248,0.22)", lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false, title: "" });
    c.timeScale().fitContent();
  }, [series]);

  return <div ref={host} role="img" aria-label={label} className={className} />;
}
