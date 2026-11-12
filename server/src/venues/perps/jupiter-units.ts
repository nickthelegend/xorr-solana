/** Jupiter v2 positions, quotes and TP/SL triggers use integer micro-USD, not dollars. */
export function toMicroUsd(usd: number): string {
  const raw = Math.round(usd * 1e6);
  if (!Number.isFinite(usd) || usd <= 0 || !Number.isSafeInteger(raw) || raw <= 0)
    throw new Error('invalid USD precision or amount');
  return String(raw);
}
export function fromMicroUsd(raw: string | undefined): number | null {
  if (raw == null) return null;
  if (!/^-?\d+$/.test(raw)) throw new Error('invalid Jupiter micro-USD value');
  const amount = Number(raw) / 1e6;
  if (!Number.isFinite(amount)) throw new Error('invalid Jupiter USD amount');
  return amount;
}
