// MIT · Copyright (c) 2026 Nivesh Gajengi
/**
 * A shareable Radar card (2026-12-07) as a 1200×630 PNG: the token, Radar's score and verdict, the agent's pitch,
 * CoinGecko's 7-day hourly price and its figures, attributed to CoinGecko with the time of the read. It is the
 * og:image of /radar/card/<mint>, so a link posted on X or Telegram shows it.
 */
import { ImageResponse } from "next/og";
import { THEME } from "@/lib/theme";
import { cardData } from "../card-data";

export const revalidate = 300;

const W = 1200;
const H = 630;
const usd = (n: number | null) => (n == null ? "—" : n >= 1e9 ? `$${(n / 1e9).toFixed(2)}b` : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}m` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}k` : `$${n.toFixed(2)}`);
const px = (n: number | null) => (n == null ? "—" : n >= 1 ? `$${n.toFixed(n >= 100 ? 2 : 4)}` : `$${n.toPrecision(4)}`);
const pc = (n: number | null) => (n == null ? "—" : `${n >= 0 ? "+" : ""}${n.toFixed(1)}%`);
const faint = "rgba(247,247,248,0.45)";

function Mark({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100">
      <line x1="25" y1="27" x2="73" y2="75" stroke={THEME.lavender} strokeWidth="17" strokeLinecap="round" />
      <line x1="25" y1="75" x2="73" y2="27" stroke={THEME.bg} strokeWidth="27" strokeLinecap="round" />
      <line x1="25" y1="75" x2="73" y2="27" stroke={THEME.ink} strokeWidth="17" strokeLinecap="round" />
      <circle cx="84" cy="16" r="6.5" fill={THEME.lavender} />
    </svg>
  );
}

export async function GET(_req: Request, ctx: { params: Promise<{ mint: string }> }) {
  const { mint } = await ctx.params;
  const got = await cardData(mint);
  if ("error" in got)
    return new ImageResponse(
      (
        <div style={{ width: W, height: H, display: "flex", flexDirection: "column", justifyContent: "center", padding: 80, background: THEME.bg, color: THEME.ink }}>
          <Mark size={72} />
          <div style={{ display: "flex", marginTop: 32, fontSize: 40, fontWeight: 700 }}>Radar could not read this token</div>
          <div style={{ display: "flex", marginTop: 12, fontSize: 26, color: THEME.second }}>{got.error.slice(0, 140)}</div>
        </div>
      ),
      { width: W, height: H, status: 502 },
    );
  const { d } = got;
  const r = d.row;
  const pts = d.chart.map((p) => p[1]);
  const step = Math.max(1, Math.floor(pts.length / 160));
  const thin = pts.filter((_, i) => i % step === 0);
  const lo = Math.min(...thin);
  const hi = Math.max(...thin);
  const cw = 1040;
  const ch = 84;
  const path = thin.map((v, i) => `${((i / Math.max(1, thin.length - 1)) * cw).toFixed(1)},${(ch - ((v - lo) / (hi - lo || 1)) * ch).toFixed(1)}`).join(" ");
  const ring = r.verdict === "take" ? THEME.up : r.verdict === "avoid" ? THEME.down : r.verdict === "watch" ? THEME.lavender : THEME.second;
  const C = 2 * Math.PI * 52;
  const at = new Date(d.at).toISOString().slice(0, 16).replace("T", " ");
  return new ImageResponse(
    (
      <div style={{ width: W, height: H, display: "flex", flexDirection: "column", padding: "48px 80px", background: THEME.bg, color: THEME.ink }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center" }}>
            <Mark size={46} />
            <div style={{ display: "flex", fontSize: 36, fontWeight: 700, marginLeft: -4, letterSpacing: 1 }}>ORR</div>
            <div style={{ display: "flex", fontSize: 26, color: THEME.lavender, marginLeft: 18 }}>Radar</div>
          </div>
          <div style={{ display: "flex", fontSize: 20, color: faint }}>Solana long tail</div>
        </div>

        <div style={{ display: "flex", alignItems: "center", marginTop: 30 }}>
          {r.imageUrl ? <img src={r.imageUrl} width={92} height={92} style={{ borderRadius: 46 }} alt="" /> : <div style={{ display: "flex", width: 92, height: 92, borderRadius: 46, background: THEME.raise }} />}
          <div style={{ display: "flex", flexDirection: "column", marginLeft: 28, flexGrow: 1 }}>
            <div style={{ display: "flex", alignItems: "baseline" }}>
              <div style={{ display: "flex", fontSize: 64, fontWeight: 700, lineHeight: 1 }}>{r.symbol}</div>
              <div style={{ display: "flex", fontSize: 26, color: THEME.second, marginLeft: 18 }}>{r.name.slice(0, 28)}</div>
            </div>
            <div style={{ display: "flex", fontSize: 26, marginTop: 10 }}>
              <div style={{ display: "flex" }}>{px(r.priceUsd)}</div>
              <div style={{ display: "flex", marginLeft: 20, color: (r.change24hPct ?? 0) >= 0 ? THEME.up : THEME.down }}>{`${pc(r.change24hPct)} 24h`}</div>
              <div style={{ display: "flex", marginLeft: 20, color: (r.change7dPct ?? 0) >= 0 ? THEME.up : THEME.down }}>{`${pc(r.change7dPct)} 7d`}</div>
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
            <div style={{ display: "flex", width: 124, height: 124, position: "relative", alignItems: "center", justifyContent: "center" }}>
              <svg width={124} height={124} viewBox="0 0 124 124" style={{ position: "absolute", top: 0, left: 0, transform: "rotate(-90deg)" }}>
                <circle cx="62" cy="62" r="52" fill="none" stroke="rgba(247,247,248,0.1)" strokeWidth="9" />
                <circle cx="62" cy="62" r="52" fill="none" stroke={ring} strokeWidth="9" strokeLinecap="round" strokeDasharray={`${(r.score / 100) * C} ${C}`} />
              </svg>
              <div style={{ display: "flex", fontSize: 44, fontWeight: 700 }}>{r.score}</div>
            </div>
            <div style={{ display: "flex", marginTop: 8, fontSize: 24, fontWeight: 700, color: ring, textTransform: "uppercase", letterSpacing: 2 }}>{r.verdict}</div>
          </div>
        </div>

        <div style={{ display: "flex", marginTop: 26, fontSize: 30, lineHeight: 1.3 }}>{r.pitch.line.slice(0, 150)}</div>

        <svg width={cw} height={ch} viewBox={`0 0 ${cw} ${ch}`} style={{ marginTop: 18 }}>
          <polyline points={path} fill="none" stroke={THEME.ink} strokeOpacity="0.85" strokeWidth="3" strokeLinejoin="round" />
        </svg>

        <div style={{ display: "flex", flexDirection: "column", marginTop: "auto", fontSize: 20, color: faint }}>
          <div style={{ display: "flex" }}>{`Liquidity ${usd(r.liquidityUsd)}  ·  Volume 24h ${usd(r.volume24hUsd)}  ·  Buyers / sellers 1h ${r.buyersH1 ?? "—"} / ${r.sellersH1 ?? "—"}`}</div>
          <div style={{ display: "flex", justifyContent: "space-between", marginTop: 8 }}>
            <div style={{ display: "flex", color: THEME.ink }}>{`Data provided by CoinGecko · ${at} UTC`}</div>
            <div style={{ display: "flex" }}>xorr-radar.vercel.app</div>
          </div>
        </div>
      </div>
    ),
    { width: W, height: H },
  );
}
