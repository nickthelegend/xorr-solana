/**
 * Prediction rows as Polymarket's event blocks (2026-11-18).
 *
 * Polymarket's list is events, not markets: "2026 Brazil Presidential Election" is one block with its candidates as
 * outcome rows, each with its chance and a button, and "Bitcoin vs Ibovespa" is a block with its two sides. A venue that
 * groups its markets says so (Triad's pools: `event`, `eventTitle`, `eventSize` on each row); a market with no event is a
 * block of its own with Yes and No as its two rows. Nothing is grouped by matching names.
 */
import type { PredictRow } from '@/trade/predictList';

export type Outcome = {
  /** The market this row trades: an outcome of a grouped event, or the one market of a binary block. */
  row: PredictRow;
  /** What the row says: the candidate's name, or Yes / No (Triad's own side names where it gives them). */
  label: string;
  /** Its chance, in percent; null where the venue publishes no price. */
  chance: number | null;
  side: 'yes' | 'no';
};

export type PredictEvent = {
  key: string;
  title: string;
  venue: string | undefined;
  image: string | null;
  category: string | null;
  /** Outcome rows, the likeliest first. A binary block has exactly Yes then No. */
  outcomes: Outcome[];
  binary: boolean;
  /** Open outcomes in the whole event, which can be more than the rows the list carries. */
  size: number;
  volumeUsd: number | null;
  startTs: number | null;
  endTs: number | null;
  trending: boolean;
  readOnly: boolean;
  tradable: boolean;
};

const sum = (xs: (number | null | undefined)[]) =>
  xs.some((x) => x != null && Number.isFinite(x)) ? xs.reduce<number>((a, x) => a + (x ?? 0), 0) : null;

function binaryOutcomes(r: PredictRow): Outcome[] {
  return [
    { row: r, label: r.yesLabel ?? 'Yes', chance: r.yes, side: 'yes' },
    { row: r, label: r.noLabel ?? 'No', chance: r.no, side: 'no' },
  ];
}

/** Rows as event blocks, in the order their first row arrived (the venue's own ranking). Pure. */
export function groupEvents(rows: readonly PredictRow[]): PredictEvent[] {
  const order: string[] = [];
  const byKey = new Map<string, PredictRow[]>();
  for (const r of rows) {
    const key = r.event ? `${r.venue ?? ''}:event:${r.event}` : `${r.venue ?? ''}:market:${r.market}`;
    if (!byKey.has(key)) {
      byKey.set(key, []);
      order.push(key);
    }
    byKey.get(key)!.push(r);
  }
  return order.map((key) => {
    const list = byKey.get(key)!;
    const first = list[0]!;
    const binary = !first.event;
    const outcomes = binary
      ? binaryOutcomes(first)
      : list
          .map((r): Outcome => ({ row: r, label: r.name, chance: r.yes, side: 'yes' }))
          .sort((a, b) => (b.chance ?? -1) - (a.chance ?? -1));
    return {
      key,
      title: binary ? first.name : (first.eventTitle ?? first.name),
      venue: first.venue,
      image: binary ? (first.image ?? null) : (first.eventImage ?? null),
      category: first.category ?? null,
      outcomes,
      binary,
      size: binary ? 1 : Math.max(first.eventSize ?? list.length, list.length),
      volumeUsd: sum(list.map((r) => r.volumeUsd)),
      startTs: first.startTs ?? null,
      endTs: Math.max(...list.map((r) => r.endTs ?? 0)) || null,
      trending: list.some((r) => r.trending),
      readOnly: list.every((r) => r.readOnly),
      tradable: list.some((r) => r.tradable),
    };
  });
}

/**
 * What a dollar on this outcome returns if it wins, before fees: 100 / price in cents ("2.6x" on Polymarket's rows).
 * Null at or below one cent, where the figure says nothing useful. Pure.
 */
export function payoutMultiple(chance: number | null): string | null {
  if (chance == null || !Number.isFinite(chance) || chance < 1 || chance >= 100) return null;
  const x = 100 / chance;
  return `${x >= 10 ? Math.round(x) : x.toLocaleString('en-US', { maximumFractionDigits: 1, minimumFractionDigits: 1 })}x`;
}

/** "54%", or "<1%" and ">99%" at the ends, as Polymarket prints them. Pure. */
export function chanceText(chance: number | null): string {
  if (chance == null || !Number.isFinite(chance)) return '—';
  if (chance > 0 && chance < 1) return '<1%';
  if (chance > 99 && chance < 100) return '>99%';
  return `${Math.round(chance)}%`;
}

/** The share of an event's time that has passed, 0 to 1, for the featured card's progress line. Null without both ends. */
export function elapsed(startTs: number | null, endTs: number | null, nowSec = Date.now() / 1000): number | null {
  if (!startTs || !endTs || endTs <= startTs) return null;
  return Math.min(1, Math.max(0, (nowSec - startTs) / (endTs - startTs)));
}

/** Up to two initials for an outcome's mark: "Luiz Inácio Lula da Silva" → "LS", "Palmeiras" → "PA". Pure. */
export function initials(name: string): string {
  const words = name
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w && !/^(da|de|do|dos|das|the|of|vs|e|y)$/i.test(w));
  if (!words.length) return '?';
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return `${words[0]![0]}${words.at(-1)![0]}`.toUpperCase();
}

/** "Ends 4 Oct 2027", or "Ended" once past. Pure. */
export function endsText(endTs: number | null, nowSec = Date.now() / 1000): string | null {
  if (!endTs) return null;
  if (endTs <= nowSec) return 'Ended';
  const d = new Date(endTs * 1000);
  return `Ends ${d.getUTCDate()} ${d.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' })} ${d.getUTCFullYear()}`;
}

export const CATEGORY_LABEL: Record<string, string> = {
  politics: 'Politics',
  sports: 'Sports',
  crypto: 'Crypto',
  culture: 'Culture',
  economics: 'Economy',
  tech: 'Tech',
  esports: 'Esports',
};
