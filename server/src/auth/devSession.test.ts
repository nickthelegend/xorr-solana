import { describe, expect, it } from 'vitest';
import { devAuthEnabled, devUserFor } from './devSession.js';

const ADDRESS = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU';
const dev = { XORR_DEV_AUTH: '1', NODE_ENV: 'development', XORR_CHAIN: 'solana-localnet' } as NodeJS.ProcessEnv;

describe('developer sign-in', () => {
  it('makes a user for its own address on a local chain with the flag on', () => {
    expect(devUserFor(`xorr-dev.${ADDRESS}`, dev)).toEqual({
      userId: `did:xorr-dev:${ADDRESS}`,
      walletAddress: ADDRESS,
      wallets: [{ address: ADDRESS, embedded: true, chain: 'solana' }],
      email: 'developer@xorr.local',
    });
  });
  it('refuses on mainnet, in production, or without the flag', () => {
    for (const env of [
      { ...dev, XORR_CHAIN: 'solana-mainnet' },
      { ...dev, XORR_CHAIN: 'base' },
      { ...dev, NODE_ENV: 'production' },
      { ...dev, XORR_DEV_AUTH: undefined },
      { ...dev, XORR_DEV_AUTH: 'true' },
    ] as NodeJS.ProcessEnv[]) {
      expect(devAuthEnabled(env)).toBe(false);
      expect(devUserFor(`xorr-dev.${ADDRESS}`, env)).toBeUndefined();
    }
  });
  it('refuses anything that is not a dev bearer with a Solana address', () => {
    for (const bearer of [undefined, '', ADDRESS, 'xorr-dev.', 'xorr-dev.0xabc', `xorr-dev.${ADDRESS}0OIl`, `Bearer xorr-dev.${ADDRESS}`])
      expect(devUserFor(bearer, dev)).toBeUndefined();
  });
});
