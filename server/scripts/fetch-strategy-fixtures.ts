/**
 * Fetch the real candles the Strategy Market's unit tests replay, and save them with their source and date.
 *
 *   cd server && XORR_CHAIN=solana-localnet DOTENV_CONFIG_PATH=/dev/null npx tsx scripts/fetch-strategy-fixtures.ts
 *
 * The tests hold the engine to these files, so a test result is a statement about real history that anyone can
 * re-fetch and compare, not about a series made up to pass. Re-running this replaces them with today's bars; the
 * tests' expected values then have to be re-derived, which is the point.
 */
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { candles, phoenixFunding } from '../src/strategy-market/candles.js';
import { phoenixFacts } from '../src/strategy-market/backtest.js';
import { TIMEFRAME_MS, type Instrument, type Timeframe } from '../src/strategy-market/rules.js';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '../src/strategy-market/fixtures');

async function save(name: string, instrument: Instrument, timeframe: Timeframe) {
  const s = await candles(instrument, timeframe);
  const file: Record<string, unknown> = { source: s.source, fetchedAt: new Date().toISOString(), instrument, timeframe, closeOnly: s.closeOnly, bars: s.bars };
  if (instrument.kind === 'perp') {
    const f = await phoenixFunding(instrument.market, s.bars[0]!.t, s.bars[s.bars.length - 1]!.t + TIMEFRAME_MS[timeframe]);
    file.funding = f;
    file.venue = await phoenixFacts(instrument.market);
  }
  writeFileSync(join(OUT, `${name}.json`), JSON.stringify(file));
  console.log(`${name}: ${s.bars.length} bars from ${s.source}`);
}

await save('sol-perp-1d', { kind: 'perp', market: 'SOL', venue: 'phoenix' }, '1d');
await save('nvdax-1d', { kind: 'xstock', symbol: 'NVDAx' }, '1d');
await save('sol-1d', { kind: 'sol' }, '1d');
process.exit(0);
