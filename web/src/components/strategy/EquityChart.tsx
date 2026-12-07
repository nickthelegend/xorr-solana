"use client";
/**
 * A strategy's equity as a move from its start (2026-11-19): the forward record from the moment it was listed, or the
 * backtest over the real bars it replayed. Green when it ended above where it began, red below. Given a drawdown (v12),
 * a second pane under the curve shades how far below its running high it stood, on the same time axis. TradingView Lightweight
 * Charts™, Copyright (c) 2025 TradingView, Inc. https://www.tradingview.com/ (Apache-2.0); its attribution logo stays on.
 */
import { useEffect, useRef } from "react";
import { AreaSeries, BaselineSeries, ColorType, CrosshairMode, LineStyle, createChart, type IChartApi, type ISeriesApi, type UTCTimestamp } from "lightweight-charts";
import { THEME } from "@/lib/theme";

const fmt = (v: number) => `${v > 0 ? "+" : v < 0 ? "-" : ""}${Math.abs(v).toFixed(2)}%`;

function rgba(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** Points in time order, one per second, as the chart takes them. */
function series(points: { at: number; value: number }[]) {
  const seen = new Set<number>();
  return points
    .filter((p) => Number.isFinite(p.at) && Number.isFinite(p.value))
    .map((p) => ({ time: Math.floor(p.at / 1000) as UTCTimestamp, value: p.value }))
    .sort((a, b) => a.time - b.time)
    .filter((d) => (seen.has(d.time) ? false : (seen.add(d.time), true)));
}

/** The drawdown pane's height, in px. */
const DD_PANE = 76;

export function EquityChart({
  points,
  intraday,
  className,
  label,
  drawdown,
}: {
  points: { at: number; value: number }[];
  /** Percent below the running high (0 or less) at each point: drawn in a pane under the curve. */
  drawdown?: { at: number; value: number }[];
  /** Show hours on the time axis (an hourly or 4-hour strategy). */
  intraday?: boolean;
  className?: string;
  label: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi | null>(null);
  const line = useRef<ISeriesApi<"Area"> | null>(null);
  const dd = useRef<ISeriesApi<"Baseline"> | null>(null);
  const hasDd = (drawdown?.length ?? 0) > 1;

  useEffect(() => {
    if (!host.current) return;
    const c = createChart(host.current, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: THEME.panel },
        textColor: "rgba(247,247,248,0.45)",
        fontSize: 11,
        attributionLogo: true,
        fontFamily: "Inter, ui-sans-serif, system-ui",
        panes: { separatorColor: "rgba(247,247,248,0.06)", separatorHoverColor: "rgba(247,247,248,0.06)", enableResize: false },
      },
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
    line.current = c.addSeries(AreaSeries, {
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: true,
      crosshairMarkerRadius: 4,
      priceFormat: { type: "custom", formatter: fmt, minMove: 0.01 },
    });
    // Where it started: the zero line every move is measured from.
    line.current.createPriceLine({ price: 0, color: "rgba(247,247,248,0.22)", lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false, title: "" });
    if (hasDd) {
      dd.current = c.addSeries(
        BaselineSeries,
        {
          baseValue: { type: "price", price: 0 },
          lineWidth: 1,
          topLineColor: rgba(THEME.down, 0),
          topFillColor1: rgba(THEME.down, 0),
          topFillColor2: rgba(THEME.down, 0),
          bottomLineColor: THEME.down,
          bottomFillColor1: rgba(THEME.down, 0.08),
          bottomFillColor2: rgba(THEME.down, 0.32),
          priceLineVisible: false,
          lastValueVisible: false,
          crosshairMarkerRadius: 3,
          title: "Drawdown",
          priceFormat: { type: "custom", formatter: fmt, minMove: 0.01 },
        },
        1,
      );
      c.panes()[1]?.setHeight(DD_PANE);
    }
    chart.current = c;
    return () => {
      c.remove();
      chart.current = null;
      line.current = null;
      dd.current = null;
    };
  }, [intraday, hasDd]);

  useEffect(() => {
    const s = line.current;
    if (!s) return;
    const data = series(points);
    const up = data.length > 1 ? data[data.length - 1]!.value >= data[0]!.value : true;
    const color = up ? THEME.up : THEME.down;
    s.applyOptions({ lineColor: color, topColor: rgba(color, 0.22), bottomColor: rgba(color, 0), crosshairMarkerBackgroundColor: color });
    s.setData(data);
    dd.current?.setData(series(drawdown ?? []));
    chart.current?.timeScale().fitContent();
  }, [points, drawdown, intraday, hasDd]);

  return <div ref={host} role="img" aria-label={label} className={className} />;
}
