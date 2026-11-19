"use client";
/**
 * A strategy's equity as a move from its start (2026-11-19): the forward record from the moment it was listed, or the
 * backtest over the real bars it replayed. Green when it ended above where it began, red below. TradingView Lightweight
 * Charts™, Copyright (c) 2025 TradingView, Inc. https://www.tradingview.com/ (Apache-2.0); its attribution logo stays on.
 */
import { useEffect, useRef } from "react";
import { AreaSeries, ColorType, CrosshairMode, LineStyle, createChart, type IChartApi, type ISeriesApi, type UTCTimestamp } from "lightweight-charts";
import { THEME } from "@/lib/theme";

const fmt = (v: number) => `${v > 0 ? "+" : v < 0 ? "-" : ""}${Math.abs(v).toFixed(2)}%`;

function rgba(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

export function EquityChart({
  points,
  intraday,
  className,
  label,
}: {
  points: { at: number; value: number }[];
  /** Show hours on the time axis (an hourly or 4-hour strategy). */
  intraday?: boolean;
  className?: string;
  label: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi | null>(null);
  const series = useRef<ISeriesApi<"Area"> | null>(null);

  useEffect(() => {
    if (!host.current) return;
    const c = createChart(host.current, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: THEME.panel }, textColor: "rgba(247,247,248,0.45)", fontSize: 11, attributionLogo: true, fontFamily: "Inter, ui-sans-serif, system-ui" },
      grid: { vertLines: { visible: false }, horzLines: { color: "rgba(247,247,248,0.04)" } },
      rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.12, bottom: 0.08 } },
      timeScale: { borderVisible: false, timeVisible: !!intraday, fixLeftEdge: true, fixRightEdge: true },
      crosshair: {
        mode: CrosshairMode.Magnet,
        vertLine: { color: "rgba(247,247,248,0.25)", style: LineStyle.Dashed, labelBackgroundColor: THEME.raise },
        horzLine: { color: "rgba(247,247,248,0.18)", style: LineStyle.Dashed, labelBackgroundColor: THEME.raise },
      },
      localization: { priceFormatter: fmt },
      handleScroll: { mouseWheel: false, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
      handleScale: { mouseWheel: false, pinch: true, axisPressedMouseMove: false },
    });
    series.current = c.addSeries(AreaSeries, {
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: true,
      crosshairMarkerRadius: 4,
      priceFormat: { type: "custom", formatter: fmt, minMove: 0.01 },
    });
    // Where it started: the zero line every move is measured from.
    series.current.createPriceLine({ price: 0, color: "rgba(247,247,248,0.22)", lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false, title: "" });
    chart.current = c;
    return () => {
      c.remove();
      chart.current = null;
      series.current = null;
    };
  }, [intraday]);

  useEffect(() => {
    const s = series.current;
    if (!s) return;
    const seen = new Set<number>();
    const data = points
      .map((p) => ({ time: Math.floor(p.at / 1000) as UTCTimestamp, value: p.value }))
      .sort((a, b) => a.time - b.time)
      .filter((d) => (seen.has(d.time) ? false : (seen.add(d.time), true)));
    const up = data.length > 1 ? data[data.length - 1]!.value >= data[0]!.value : true;
    const color = up ? THEME.up : THEME.down;
    s.applyOptions({ lineColor: color, topColor: rgba(color, 0.22), bottomColor: rgba(color, 0), crosshairMarkerBackgroundColor: color });
    s.setData(data);
    chart.current?.timeScale().fitContent();
  }, [points, intraday]);

  return <div ref={host} role="img" aria-label={label} className={className} />;
}
