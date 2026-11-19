import { afterEach, describe, expect, it, vi } from 'vitest';

/*
 * bulk-keychain is required on first use (2026-11-19): it bundles no linux-arm64 binary, and a top-level require killed
 * the server at boot on ARM Linux (the Docker image on Apple Silicon). The module must load without it, and a missing
 * binary must be one readable, cached error.
 */
afterEach(() => vi.resetModules());

describe('Bulk adapter, keychain loaded lazily', () => {
  it('refuses with the platform, once, when the native module cannot load', async () => {
    const bulk = await import('./bulk.js');
    const load = vi.fn(() => {
      throw new Error("Cannot find module 'bulk-keychain-linux-arm64-gnu'\nRequire stack: ...");
    });
    expect(() => bulk.bulkKeychain(load)).toThrow(`Bulk order preparation is unavailable on ${process.platform}-${process.arch}: Cannot find module 'bulk-keychain-linux-arm64-gnu'`);
    expect(() => bulk.bulkKeychain(load)).toThrow(/^Bulk order preparation is unavailable on [^\n]+$/);
    expect(load).toHaveBeenCalledTimes(1);
  }, 30_000);

  it('returns and caches the loaded keychain', async () => {
    const bulk = await import('./bulk.js');
    const kc = { prepareOrderGroup: vi.fn() };
    const load = vi.fn(() => kc);
    expect(bulk.bulkKeychain(load)).toBe(kc);
    expect(bulk.bulkKeychain(load)).toBe(kc);
    expect(load).toHaveBeenCalledTimes(1);
  }, 30_000);
});
