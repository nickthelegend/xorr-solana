import { afterEach, describe, expect, it, vi } from 'vitest';

/*
 * The Velocity SDK is loaded on first use (2026-11-19). On linux-arm64 its gRPC dependency has no native binding, and a
 * top-level import killed the server at boot there (the Docker image on Apple Silicon). These tests pin the two halves:
 * the adapter module loads without touching the SDK, and a missing SDK is a readable per-call error, not a crash.
 */
afterEach(() => {
  vi.doUnmock('@velocity-exchange/sdk');
  vi.resetModules();
});

describe('Velocity adapter, SDK loaded lazily', () => {
  it('imports without loading the SDK, and fails per call with the platform when the SDK cannot load', async () => {
    vi.doMock('@velocity-exchange/sdk', () => {
      throw new Error('Cannot find native binding. npm has a bug related to optional dependencies\nmore detail');
    });
    const velocity = await import('./velocity.js');
    expect(velocity.id).toBe('velocity');
    const quote = velocity.perpQuote({ market: 'SOL', side: 'long', usd: 100, leverage: 2 } as never);
    await expect(quote).rejects.toThrow(`Velocity is unavailable on ${process.platform}-${process.arch}: `);
    // Every later call gets the same cached refusal, as one line: never the loader's stack or a multi-line dump.
    const again = await velocity.perpMarkets().catch((e: Error) => e);
    expect(again).toBeInstanceOf(Error);
    expect((again as Error).message).toMatch(/^Velocity is unavailable on /);
    expect((again as Error).message).not.toContain('\n');
    // The first import of the adapter pulls in web3.js and the venue helpers: seconds on a cold transform cache.
  }, 30_000);

  it('caches the loaded SDK and accepts a CommonJS default export', async () => {
    const velocity = await import('./velocity.js');
    const fake = { VelocityClient: class {} };
    const load = vi.fn(async () => ({ default: fake }));
    await expect(velocity.velocitySdk(load)).resolves.toBe(fake);
    await expect(velocity.velocitySdk(load)).resolves.toBe(fake);
    expect(load).toHaveBeenCalledTimes(1);
  }, 30_000);

  it('refuses a module that is not the SDK', async () => {
    const velocity = await import('./velocity.js');
    await expect(velocity.velocitySdk(async () => ({}))).rejects.toThrow('the SDK loaded without VelocityClient');
  }, 30_000);
});
