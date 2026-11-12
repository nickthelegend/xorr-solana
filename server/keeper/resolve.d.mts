export function classifyOutcome(
  price: { rawPrice: string; rawConfidence: string; exponent: number },
  strike: string,
): 'yes' | 'no' | 'unresolved';
