/** Pure exact settlement. No files, signing or network dependencies. */
export function classifyOutcome(price, strike) {
  if (
    !/^\d+$/.test(String(strike)) ||
    !/^\d+$/.test(String(price.rawPrice)) ||
    !/^\d+$/.test(String(price.rawConfidence)) ||
    !Number.isInteger(price.exponent) ||
    Math.abs(price.exponent) > 18
  )
    throw new Error('invalid exact settlement operands');
  const multiplier = price.exponent >= 0 ? 10n ** BigInt(price.exponent) : 1n,
    denominator = price.exponent < 0 ? 10n ** BigInt(-price.exponent) : 1n;
  const value = BigInt(price.rawPrice) * multiplier,
    confidence = BigInt(price.rawConfidence) * multiplier,
    target = BigInt(strike) * denominator;
  if (value - confidence > target) return 'yes';
  if (value + confidence < target || (confidence === 0n && value === target)) return 'no';
  return 'unresolved'; // Even a confidence bound touching the strike is held open.
}
