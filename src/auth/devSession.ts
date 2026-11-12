/**
 * Developer sign-in (dev builds only): a fresh local Solana keypair's address stands in for a Privy account so every
 * signed-in screen can be built and checked on a local or test chain. The server accepts it only with XORR_DEV_AUTH=1,
 * off mainnet and outside production (server/src/auth/devSession.ts).
 *
 * The key never leaves the phone and is never used to sign a trade here: trades still need a real wallet on mainnet.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Keypair } from '@solana/web3.js';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { CHAIN_KEY } from '@/chain';

export const devAuthAvailable =
  typeof __DEV__ !== 'undefined' &&
  __DEV__ &&
  process.env.EXPO_PUBLIC_XORR_DEV_AUTH === '1' &&
  CHAIN_KEY !== 'solana-mainnet' &&
  CHAIN_KEY !== 'base';

type DevSession = { address: string | null; start: () => string; end: () => void };

export const useDevSession = create<DevSession>()(
  persist(
    (set) => ({
      address: null,
      start: () => {
        const address = Keypair.generate().publicKey.toBase58();
        set({ address });
        return address;
      },
      end: () => set({ address: null }),
    }),
    { name: 'xorr:dev-session', storage: createJSONStorage(() => AsyncStorage) },
  ),
);

/** The developer's address when a dev session is live in a build that allows one. */
export function devAddress(): string | null {
  return devAuthAvailable ? useDevSession.getState().address : null;
}

/** The bearer the executor recognises as a developer, or null. */
export function devToken(): string | null {
  const a = devAddress();
  return a ? `xorr-dev.${a}` : null;
}
