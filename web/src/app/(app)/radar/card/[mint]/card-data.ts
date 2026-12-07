// MIT · Copyright (c) 2026 Nivesh Gajengi
/** The token a shared Radar card shows, read from the Radar API on the server (cached five minutes). */
import { API_URL } from "@/lib/env";
import type { RadarDetail } from "@/lib/radar";

export const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export async function cardData(mint: string): Promise<{ d: RadarDetail } | { error: string }> {
  if (!MINT.test(mint)) return { error: "Not a Solana mint" };
  if (!API_URL) return { error: "Setup required: NEXT_PUBLIC_API_URL" };
  try {
    const res = await fetch(`${API_URL}/market/radar/${mint}?size=25`, { next: { revalidate: 300 }, signal: AbortSignal.timeout(20_000) });
    const body = (await res.json()) as RadarDetail | { error?: string };
    if (!res.ok || !("row" in body)) return { error: ("error" in body && body.error) || `Radar answered ${res.status}` };
    return { d: body };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}
