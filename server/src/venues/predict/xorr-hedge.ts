/** Match only chain-verified XORR templates; never infer payouts from arbitrary market text. */
export function hedgeSide(
  position: { market: string; side: 'long' | 'short'; entryPrice: number },
  outcome: { symbol: string; strike: string; cluster: string; tradable: boolean; endTs: number },
  now = Date.now() / 1000,
): 'yes' | 'no' | null {
  // Venue symbols can include the quote/perp suffix; do not use substring matches.
  const symbol = position.market.replace(/(?:[-/]USD[C]?|[-/]PERP)$/i, '');
  const reference = outcome.symbol.endsWith('x') ? outcome.symbol.slice(0, -1) : outcome.symbol;
  if (symbol !== outcome.symbol && symbol !== reference) return null;
  if (
    outcome.cluster !== 'mainnet-beta' ||
    !outcome.tradable ||
    outcome.endTs <= now ||
    !Number.isFinite(position.entryPrice) ||
    position.entryPrice <= 0
  )
    return null;
  const strike = Number(outcome.strike);
  if (!Number.isFinite(strike) || strike <= 0) return null;
  if (position.side === 'long' && strike <= position.entryPrice) return 'no';
  if (position.side === 'short' && strike >= position.entryPrice) return 'yes';
  return null;
}
