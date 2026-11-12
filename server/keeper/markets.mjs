/** Public recurring-market templates. Strikes use exact integer arithmetic. */
import { createHash } from 'node:crypto';
// Both UTC cadences for crypto; equities trade only during their Pyth session.
export const ASSETS = Object.freeze([
  { symbol: 'SOL', tickUsd: 1 },
  { symbol: 'BTC', tickUsd: 100 },
  { symbol: 'ETH', tickUsd: 10 },
  { symbol: 'NVDAx', tickUsd: 1, reference: 'NVDA' },
  { symbol: 'TSLAx', tickUsd: 1, reference: 'TSLA' },
  { symbol: 'AAPLx', tickUsd: 1, reference: 'AAPL' },
]);
export const TEMPLATES = Object.freeze(
  ASSETS.flatMap((a) => [3600, 86400].map((periodSeconds) => ({ ...a, periodSeconds }))),
);
export function stockEnd(template, hours, now = Math.floor(Date.now() / 1000)) {
  if (!hours?.is_open || !Number.isSafeInteger(hours.next_close) || hours.next_close <= now)
    return null;
  // Daily: last full minute of the equity session. Never settle to a stale weekend mark.
  const end = template.periodSeconds === 86400 ? hours.next_close - 60 : nextEnd(template, now);
  return end - now >= 360 && end < hours.next_close ? end : null;
}
export function nextEnd(template, now = Math.floor(Date.now() / 1000)) {
  let end = (Math.floor(now / template.periodSeconds) + 1) * template.periodSeconds;
  if (end - now < 360) end += template.periodSeconds; // program minimum is 300s; leave room to build/confirm.
  return end;
}
export function strikeFor(price, tickUsd) {
  if (!Number.isSafeInteger(tickUsd) || tickUsd <= 0) throw new Error('invalid strike tick');
  if (
    !/^\d+$/.test(String(price.rawPrice)) ||
    BigInt(price.rawPrice) <= 0n ||
    !Number.isInteger(price.exponent) ||
    Math.abs(price.exponent) > 18
  )
    throw new Error('invalid strike operands');
  const numerator =
    BigInt(price.rawPrice) * (price.exponent >= 0 ? 10n ** BigInt(price.exponent) : 1n);
  const denominator = price.exponent < 0 ? 10n ** BigInt(-price.exponent) : 1n,
    tick = BigInt(tickUsd);
  const strike = ((numerator + (denominator * tick) / 2n) / (denominator * tick)) * tick;
  if (strike <= 0n) throw new Error('strike rounds to zero');
  return strike.toString();
}
export function questionFor(symbol, strike, endTs) {
  const iso = new Date(endTs * 1000).toISOString(),
    time = iso.slice(11, endTs % 60 === 0 ? 16 : 19);
  const label = symbol.endsWith('x') ? `${symbol} ref` : symbol;
  const name = `${label} above $${strike} at ${iso.slice(0, 10)} ${time} UTC?`;
  if (Buffer.byteLength(name) > 64)
    throw new Error("keeper question exceeds pm-AMM's 64-byte limit");
  return name;
}
export function marketIdFor(creator, template, endTs) {
  return createHash('sha256')
    .update(`xorr:v2:${creator}:${template.symbol}:${template.periodSeconds}:${endTs}`)
    .digest()
    .readUIntBE(0, 6);
}
export function depositAmount(value = process.env.KEEPER_DEPOSIT_USDC || '50') {
  if (!/^\d+(?:\.\d{1,6})?$/.test(String(value)))
    throw new Error('KEEPER_DEPOSIT_USDC must have at most six decimals');
  const [whole, fraction = ''] = String(value).split('.'),
    raw = BigInt(whole) * 1000000n + BigInt(fraction.padEnd(6, '0'));
  const amount = Number(value);
  if (!(amount > 0) || raw > BigInt(Number.MAX_SAFE_INTEGER))
    throw new Error('KEEPER_DEPOSIT_USDC must be positive and within raw-unit precision');
  return { human: amount, raw };
}
