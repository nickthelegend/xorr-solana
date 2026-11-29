import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import {
  assertGenesis,
  assertLoopback,
  DEVNET_GENESIS,
  explorerTx,
  forkConfig,
  MAINNET_GENESIS,
} from '../../../keeper/guards.mjs';

// A local test-validator's genesis is random per ledger; this is any hash that is neither public cluster's.
const FORK_GENESIS = 'Fork1111111111111111111111111111111111111111';
const fork = (patch: Record<string, string | undefined> = {}) => ({
  XORR_LOCALFORK: '1',
  KEEPER_RPC: 'http://127.0.0.1:8930',
  XORR_LOCALFORK_GENESIS: FORK_GENESIS,
  XORR_LOCALFORK_DIR: '/tmp/xorr-fork-guard-test',
  ...patch,
});

describe('keeper local fork guard', () => {
  it('leaves devnet exactly as it was without XORR_LOCALFORK', () => {
    expect(forkConfig({})).toBeNull();
    expect(forkConfig({ XORR_LOCALFORK: '0', KEEPER_RPC: 'http://127.0.0.1:8930' })).toBeNull();
    expect(() => assertGenesis(DEVNET_GENESIS, {})).not.toThrow();
    expect(() => assertGenesis(MAINNET_GENESIS, {})).toThrow('not Solana devnet');
    expect(() => assertGenesis(FORK_GENESIS, {})).toThrow('not Solana devnet');
    expect(explorerTx('sig', {})).toBe('https://explorer.solana.com/tx/sig?cluster=devnet');
  });
  it('accepts a loopback fork whose genesis matches the configured one', () => {
    for (const rpc of ['http://127.0.0.1:8930', 'http://localhost:8899', 'http://[::1]:8899'])
      expect(forkConfig(fork({ KEEPER_RPC: rpc }))).toEqual({
        rpc,
        genesis: FORK_GENESIS,
        dir: '/tmp/xorr-fork-guard-test',
      });
    expect(forkConfig(fork({ KEEPER_RPC: undefined, SOLANA_RPC: 'http://127.0.0.1:8930' }))?.rpc).toBe(
      'http://127.0.0.1:8930',
    );
    expect(() => assertGenesis(FORK_GENESIS, fork())).not.toThrow();
    expect(explorerTx('sig', fork())).toBe(
      'https://explorer.solana.com/tx/sig?cluster=custom&customUrl=http%3A%2F%2F127.0.0.1%3A8930',
    );
  });
  it('rejects any RPC that is not loopback', () => {
    for (const rpc of [
      'https://api.devnet.solana.com',
      'https://api.mainnet-beta.solana.com',
      'http://10.0.0.5:8899',
      'http://127.0.0.1.example.com:8899',
      'http://localhost.example.com',
      'ws://127.0.0.1:8900',
      'not a url',
    ])
      expect(() => forkConfig(fork({ KEEPER_RPC: rpc }))).toThrow(/loopback|not a URL/);
    expect(() => assertLoopback('https://api.devnet.solana.com')).toThrow('loopback');
  });
  it('rejects a genesis that does not match the configured fork', () => {
    expect(() => assertGenesis('Other111111111111111111111111111111111111111', fork())).toThrow(
      'not the configured local fork',
    );
    expect(() => assertGenesis(DEVNET_GENESIS, fork())).toThrow('not the configured local fork');
  });
  it('rejects mainnet genesis whether configured or answered by the RPC', () => {
    expect(() => forkConfig(fork({ XORR_LOCALFORK_GENESIS: MAINNET_GENESIS }))).toThrow(
      'public cluster',
    );
    expect(() => forkConfig(fork({ XORR_LOCALFORK_GENESIS: DEVNET_GENESIS }))).toThrow(
      'public cluster',
    );
    expect(() => assertGenesis(MAINNET_GENESIS, fork())).toThrow('not the configured local fork');
  });
  it('needs an explicit genesis, RPC and an absolute fork directory', () => {
    expect(() => forkConfig(fork({ XORR_LOCALFORK_GENESIS: undefined }))).toThrow(
      'Setup required: XORR_LOCALFORK_GENESIS',
    );
    expect(() => forkConfig(fork({ KEEPER_RPC: undefined }))).toThrow('Setup required: KEEPER_RPC');
    expect(() => forkConfig(fork({ XORR_LOCALFORK_DIR: undefined }))).toThrow(
      'Setup required: XORR_LOCALFORK_DIR',
    );
    expect(() => forkConfig(fork({ XORR_LOCALFORK_DIR: 'relative/dir' }))).toThrow(
      'Setup required: XORR_LOCALFORK_DIR',
    );
  });
  it('keeps every fork key, creator, funding, state and resolution path outside the repository', () => {
    // A fresh process, because paths are fixed when the module loads. Reads no key and opens no file.
    const script = `const p = await import(${JSON.stringify(new URL('../../../keeper/paths.mjs', import.meta.url).href)});
      console.log(JSON.stringify({ network: p.NETWORK, files: [p.KEY_FILE, p.CREATOR_FILE, p.FUNDING_FILE, p.FUND_LOCK, p.STATE_DIR, p.RESOLUTIONS_DIR].map(String) }));`;
    const run = (env: Record<string, string | undefined>) =>
      JSON.parse(
        execFileSync(process.execPath, ['--input-type=module', '-e', script], {
          env: { PATH: process.env.PATH, ...env },
          encoding: 'utf8',
        }),
      ) as { network: string; files: string[] };
    const forked = run(fork());
    expect(forked.network).toBe('localfork');
    for (const file of forked.files)
      expect(file.startsWith('file:///tmp/xorr-fork-guard-test/xorr-keeper/')).toBe(true);
    const devnet = run({});
    expect(devnet.network).toBe('devnet');
    const keeper = new URL('../../../keeper/', import.meta.url).href;
    for (const file of devnet.files) expect(file.startsWith(keeper)).toBe(true);
    expect(devnet.files[0]).toBe(new URL('.keeper-devnet.json', keeper).href);
  });
});
