import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

/*
 * Venue reads never use a non-mainnet SOLANA_RPC_URL (2026-11-19), against real endpoints: a local solana-test-validator
 * (LOCAL_RPC, default http://127.0.0.1:8899) stands for this server's own chain, and the public mainnet RPC is the
 * fallback. Off mainnet the server's RPC was used for venue reads and every one failed "Perps require Solana
 * mainnet-beta RPC"; the Docker stack against the Mac's validator found it.
 *
 *   LIVE=1 npx vitest run src/venues/perps/mainnet-rpc.live.test.ts
 */
const LOCAL_RPC = process.env.LOCAL_RPC ?? 'http://127.0.0.1:8899';
const PUBLIC = 'https://api.mainnet-beta.solana.com';
const saved = { ...process.env };

beforeAll(async () => {
  const res = await fetch(LOCAL_RPC, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getGenesisHash' }),
  }).catch(() => undefined);
  if (!res?.ok) throw new Error(`a local validator must answer at ${LOCAL_RPC} (set LOCAL_RPC)`);
});

afterEach(() => {
  process.env = { ...saved };
  vi.resetModules();
});

describe('mainnet venue reads with SOLANA_RPC_URL on a local chain', () => {
  it('perps: skips the server RPC when it is not mainnet and connects to the public endpoint', async () => {
    process.env.SOLANA_RPC_URL = LOCAL_RPC;
    delete process.env.PMAMM_RPC;
    const { mainnetConnection } = await import('./shared.js');
    const conn = await mainnetConnection('PMAMM_RPC');
    expect(conn.rpcEndpoint).toBe(PUBLIC);
    // And again, without asking the local chain twice: the refusal is remembered.
    expect((await mainnetConnection('PMAMM_RPC')).rpcEndpoint).toBe(PUBLIC);
  }, 60_000);

  it('perps: a venue variable pointing at a non-mainnet chain still refuses loudly', async () => {
    process.env.PMAMM_RPC = LOCAL_RPC;
    const { mainnetConnection } = await import('./shared.js');
    await expect(mainnetConnection('PMAMM_RPC')).rejects.toThrow('Perps require Solana mainnet-beta RPC');
  }, 60_000);

  it('memes: skips the server RPC when it is not mainnet; MEMES_RPC on another chain still refuses', async () => {
    process.env.SOLANA_RPC_URL = LOCAL_RPC;
    delete process.env.MEMES_RPC;
    let memes = await import('../memes/shared.js');
    expect((await memes.connection()).rpcEndpoint).toBe(PUBLIC);

    vi.resetModules();
    process.env.MEMES_RPC = LOCAL_RPC;
    memes = await import('../memes/shared.js');
    await expect(memes.connection()).rejects.toThrow('Memes require Solana mainnet-beta');
  }, 60_000);
});
