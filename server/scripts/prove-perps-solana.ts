/** Read-only check of the product builders against mainnet. Defaults are public addresses from the recorded run. */
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { replay } from '../src/venues/perps/funded-accounts.js';
import * as phoenix from '../src/venues/perps/phoenix.js';
import * as jupiter from '../src/venues/perps/jupiter.js';

// The proof borrows a registered public builder for an unsigned replay only. Runtime configuration stays separate.
process.env.XORR_PHOENIX_BUILDER ||= 'CwtdgLtAWvmAmQxpreaDTEP4dT1omofE6CtyL6NVAJ1g';
const results: Record<string, unknown>[] = [];
const venues = [
  { venue: 'phoenix', adapter: phoenix,
    owner: process.env.PHOENIX_AUTHORITY || 'BdHBxJjFrR8Ra6wQfp3P5VyinXm7u2EcJ1CRwtN38BBA',
    depositOwner: process.env.PHOENIX_DEPOSIT_AUTHORITY || '6VXbmCWzQDMv9CB7jGZzXdXb8bXEy3wtCWnqnnUbnGsn' },
  { venue: 'jupperps', adapter: jupiter,
    owner: process.env.JUPPERPS_AUTHORITY || 'H7hxpCiv9qChwgk9SQ9ZXSnxftkr4MkmC5pR5dhFxWAe',
    depositOwner: process.env.JUPPERPS_DEPOSIT_AUTHORITY || 'AhHdYm4exzexzUdndkUoj9SQUGq3PA1ruFhTQD5LEKQ7' },
] as const;
for (const { venue, adapter, owner, depositOwner } of venues) {
  const p = (await adapter.positions(owner)).find(row => row.market === 'SOL');
  if (!p?.markPrice) throw new Error(`Setup required: public ${venue} owner with a marked SOL position`);
  const base = { owner, market: p.market, subaccountIndex: 'subaccountIndex' in p ? p.subaccountIndex : undefined,
    position: 'positionPubkey' in p ? p.positionPubkey : undefined };
  results.push({ venue, flow: 'positions', owner, observedAt: new Date().toISOString(), entry: p.entryPrice,
    mark: p.markPrice, liq: p.liquidationPrice, pnl: p.unrealizedPnlUsd, ...('slot' in p ? { slot: p.slot } : {}) });
  if (venue === 'phoenix' && depositOwner !== owner) {
    const margin = (await phoenix.positions(depositOwner)).find(row => row.market === 'SOL');
    if (margin) results.push({ venue, flow: 'positions', owner: depositOwner, observedAt: new Date().toISOString(),
      entry: margin.entryPrice, mark: margin.markPrice, liq: margin.liquidationPrice,
      pnl: margin.unrealizedPnlUsd, slot: margin.slot });
  }
  const openOwner = venue === 'jupperps'
    ? process.env.JUPPERPS_OPEN_AUTHORITY || depositOwner : owner;
  for (const flow of ['open', 'close', 'tpsl', 'deposit', 'withdraw'] as const) {
    const address = flow === 'open' ? openOwner : flow === 'deposit' ? depositOwner : owner;
    try {
      const build = async () => {
        switch (flow) {
          case 'open': return adapter.buildOpen({ ...base, owner: address, side: p.side, usd: 10, leverage: 2 });
          case 'close': return adapter.buildClose(base);
          case 'tpsl': {
            const mark = p.markPrice!;
            const boundary = p.liquidationPrice || mark * (p.side === 'long' ? 0.8 : 1.2);
            return adapter.buildTpsl({ ...base, takeProfit: mark * (p.side === 'long' ? 1.15 : 0.85),
              stopLoss: (mark + boundary) / 2 });
          }
          case 'withdraw': return adapter.buildCollateral({ ...base, usdc: 1 }, flow);
          case 'deposit': {
            if (venue === 'phoenix') return phoenix.buildCollateral({ owner: address, usdc: 10 }, flow);
            const position = (await jupiter.positions(address)).find(row => row.market === 'SOL');
            if (!position) throw new Error('Setup required: JUPPERPS_DEPOSIT_AUTHORITY with a SOL position');
            return jupiter.buildCollateral({ owner: address, market: 'SOL', position: position.positionPubkey, usdc: 10 }, flow);
          }
        }
      };
      const built = await build();
      const sim = await replay(built.transaction);
      const simulationId = createHash('sha256').update(Buffer.from(built.transaction, 'base64')).digest('hex');
      results.push({ venue, flow, owner: address, observedAt: new Date().toISOString(), status: sim.ok ? 'PASS' : 'FAILED',
        transport: 'signing' in built ? built.signing : 'wallet', simulationId, ...sim });
    } catch (error) {
      results.push({ venue, flow, owner: address, observedAt: new Date().toISOString(), status: 'BLOCKED',
        reason: String(error instanceof Error ? error.message : error).replace(/https?:\/\/\S+/g, '[RPC]') });
    }
  }
}
const out = process.argv[2] || new URL('../../docs/proof/perps-solana.json', import.meta.url);
await writeFile(out, JSON.stringify({ network: 'Solana mainnet-beta', method: 'simulateTransaction',
  sigVerify: false, replaceRecentBlockhash: true, simulationIdDefinition: 'SHA-256 of unsigned transaction bytes',
  sent: false, phoenixFlight: { publicBuilder: process.env.XORR_PHOENIX_BUILDER, feeBpsOverride: 0,
    routedOrders: ['open', 'close', 'tpsl'], collateral: 'Phoenix and Ember instructions' }, results }, null, 2) + '\n');
if (results.some(row => row.status && row.status !== 'PASS')) process.exitCode = 1;
