"use client";
/**
 * Who is signed in, and how their trades are signed.
 *
 * Privy is the real sign-in (the same Privy app as the Expo web build, `src/auth/PrivyProvider.web.tsx`): email,
 * Google or a wallet, with a Solana embedded wallet made for anyone without one. That wallet signs every trade inside
 * Privy's own frame; the key never reaches this app.
 *
 * In a development build with NEXT_PUBLIC_XORR_DEV_AUTH=1, "Developer sign-in" stands in for an account: a fresh
 * address the server accepts as `xorr-dev.<address>` (see token.ts). It holds no key this app can sign with, so the
 * order ticket says so instead of offering to trade.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { Buffer } from "buffer";
import bs58 from "bs58";
import { PrivyProvider, getAccessToken, usePrivy, type PrivyClientConfig } from "@privy-io/react-auth";
import {
  toSolanaWalletConnectors,
  useCreateWallet,
  useSignMessage,
  useSignTransaction,
  useWallets,
} from "@privy-io/react-auth/solana";
import { createSolanaRpc, createSolanaRpcSubscriptions } from "@solana/kit";
import { setBearerSource } from "./api";
import { DEV_AUTH, PRIVY_APP_ID, PRIVY_CLIENT_ID, SOLANA_RPC } from "./env";
import { chooseBearer } from "./token";
import { clearApiCache } from "./useApi";

/**
 * @solana/web3.js is needed only to sign (reading the transaction) and for a developer session's address, so it loads
 * on first use instead of with every page: it is one of the largest modules the app ships.
 */
const web3 = () => import("@solana/web3.js");

export type Auth = {
  ready: boolean;
  authenticated: boolean;
  mode: "privy" | "dev" | null;
  address: string | null;
  email: string | null;
  privyConfigured: boolean;
  /** Why this session cannot sign a trade, or null when it can. */
  cannotSign: string | null;
  signPrepared: (base64: string) => Promise<string>;
  /** A venue co-signed transaction: the wallet signs the bytes unchanged and the venue adds its own signature. */
  signCosigned: (base64: string) => Promise<string>;
  /** A venue order message (Pacifica, Bullet, Bulk); resolves to a base58 signature. */
  signMessage: (base64: string) => Promise<string>;
  logout: () => Promise<void>;
  startDev: () => void;
};

const AuthContext = createContext<Auth | null>(null);

export function useAuth(): Auth {
  const v = useContext(AuthContext);
  if (!v) throw new Error("useAuth outside AuthProvider");
  return v;
}

/* ----- developer session: an address in localStorage, read through useSyncExternalStore ----- */

const DEV_KEY = "xorr:web:dev-session";
const devSubs = new Set<() => void>();

function readDev(): string | null {
  if (!DEV_AUTH || typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(DEV_KEY);
  } catch {
    return null;
  }
}

function writeDev(address: string | null) {
  try {
    if (address) window.localStorage.setItem(DEV_KEY, address);
    else window.localStorage.removeItem(DEV_KEY);
  } catch {
    // Storage blocked: the session lasts as long as the page.
  }
  devSubs.forEach((f) => f());
}

function useDevAddress(): string | null {
  return useSyncExternalStore(
    (cb) => {
      devSubs.add(cb);
      const onStorage = (e: StorageEvent) => e.key === DEV_KEY && cb();
      window.addEventListener("storage", onStorage);
      return () => {
        devSubs.delete(cb);
        window.removeEventListener("storage", onStorage);
      };
    },
    readDev,
    () => null,
  );
}

function useHydrated(): boolean {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
}

function startDev() {
  if (!DEV_AUTH) return;
  // A fresh public key; its secret is dropped at once. The server accepts it only in a dev deployment.
  void web3().then(({ Keypair }) => writeDev(Keypair.generate().publicKey.toBase58()));
}

/*
 * Set once at load rather than in an effect: effects run children first, so a page's first read would otherwise go out
 * before the provider had said where the bearer comes from.
 */
setBearerSource(async () => {
  const devAddress = readDev();
  return chooseBearer({
    devAllowed: DEV_AUTH,
    devAddress,
    privyToken: devAddress || !PRIVY_APP_ID ? null : await getAccessToken().catch(() => null),
  });
});

const DEV_CANNOT_SIGN =
  "Developer sign-in holds no wallet that can sign. Sign in with Privy to trade from your embedded Solana wallet.";

const refuse = async (): Promise<string> => {
  throw new Error(DEV_CANNOT_SIGN);
};

/* ----- Privy ----- */

const SOLANA_CONFIG: PrivyClientConfig = {
  embeddedWallets: {
    ethereum: { createOnLogin: "off" },
    solana: { createOnLogin: "users-without-wallets" },
  },
  loginMethods: ["email", "google", "wallet"],
  externalWallets: { solana: { connectors: toSolanaWalletConnectors() } },
  ...(SOLANA_RPC
    ? {
        solana: {
          rpcs: {
            "solana:mainnet": {
              rpc: createSolanaRpc(SOLANA_RPC),
              rpcSubscriptions: createSolanaRpcSubscriptions(
                SOLANA_RPC.replace(/^http/, "ws").replace(/:(\d+)(\/?)$/, (_, p: string, s: string) => `:${Number(p) + 1}${s}`),
              ),
            },
          },
        },
      }
    : {}),
  appearance: {
    theme: "dark",
    accentColor: "#F7F7F8",
    showWalletLoginFirst: false,
    walletChainType: "solana-only",
    walletList: ["detected_solana_wallets", "phantom", "solflare", "backpack", "jupiter"],
  },
};

function PrivyAuth({ children }: { children: React.ReactNode }) {
  const { ready, authenticated, user, logout } = usePrivy();
  const { wallets } = useWallets();
  const { signTransaction } = useSignTransaction();
  const { signMessage: privySignMessage } = useSignMessage();
  const { createWallet } = useCreateWallet();
  const dev = useDevAddress();
  const hydrated = useHydrated();

  // The EMBEDDED Solana wallet, read off the account itself, never an extension wallet the browser happens to have.
  const address =
    user?.linkedAccounts.find(
      (a): a is typeof a & { address: string } =>
        a.type === "wallet" &&
        (a as { chainType?: string }).chainType === "solana" &&
        (a as { walletClientType?: string }).walletClientType === "privy",
    )?.address ?? null;

  // Someone signed in without a Solana wallet (an older account) gets one, once.
  const creating = useRef(false);
  useEffect(() => {
    if (!ready || !authenticated || address || creating.current || dev) return;
    creating.current = true;
    void createWallet().catch(() => {
      creating.current = false;
    });
  }, [ready, authenticated, address, createWallet, dev]);

  const wallet = address ? wallets.find((w) => w.address === address) : undefined;

  const signPrepared = useCallback(
    async (base64: string) => {
      if (!wallet || !address) throw new Error("Your wallet is not ready yet. Give it a moment.");
      const bytes = Buffer.from(base64, "base64");
      const { VersionedTransaction } = await web3();
      const tx = VersionedTransaction.deserialize(bytes);
      // The executor builds the transaction; the wallet signs only one that it pays for and nobody signed yet.
      if (
        tx.message.staticAccountKeys[0]?.toBase58() !== address ||
        tx.message.header.numRequiredSignatures !== 1 ||
        tx.signatures.some((s) => s.some((b) => b !== 0))
      )
        throw new Error("Trade signer does not match your wallet.");
      const signed = await signTransaction({ transaction: new Uint8Array(bytes), wallet });
      return Buffer.from(signed.signedTransaction).toString("base64");
    },
    [wallet, address, signTransaction],
  );

  const signCosigned = useCallback(
    async (base64: string) => {
      if (!wallet || !address) throw new Error("Your wallet is not ready yet. Give it a moment.");
      const bytes = Buffer.from(base64, "base64");
      const { VersionedTransaction } = await web3();
      const tx = VersionedTransaction.deserialize(bytes);
      const signers = tx.message.staticAccountKeys.slice(0, tx.message.header.numRequiredSignatures).map((k) => k.toBase58());
      if (!signers.includes(address)) throw new Error("This venue transaction does not ask your wallet to sign.");
      const signed = await signTransaction({ transaction: new Uint8Array(bytes), wallet });
      return Buffer.from(signed.signedTransaction).toString("base64");
    },
    [wallet, address, signTransaction],
  );

  const signMessage = useCallback(
    async (base64: string) => {
      if (!wallet || !address) throw new Error("Your wallet is not ready yet. Give it a moment.");
      const r = await privySignMessage({ message: new Uint8Array(Buffer.from(base64, "base64")), wallet });
      return bs58.encode(r.signature);
    },
    [wallet, address, privySignMessage],
  );

  const value = useMemo<Auth>(() => {
    if (dev)
      return {
        ready: hydrated,
        authenticated: true,
        mode: "dev",
        address: dev,
        email: "developer@xorr.local",
        privyConfigured: true,
        cannotSign: DEV_CANNOT_SIGN,
        signPrepared: refuse,
        signCosigned: refuse,
        signMessage: refuse,
        logout: async () => {
          writeDev(null);
          clearApiCache();
        },
        startDev,
      };
    return {
      ready: ready && hydrated,
      authenticated,
      mode: authenticated ? "privy" : null,
      address,
      email: user?.email?.address ?? user?.google?.email ?? null,
      privyConfigured: true,
      cannotSign: !authenticated
        ? "Sign in to trade."
        : !address
          ? "Your Solana wallet is being made."
          : !wallet
            ? "Your wallet is connecting."
            : null,
      signPrepared,
      signCosigned,
      signMessage,
      logout: async () => {
        await logout();
        clearApiCache();
      },
      startDev,
    };
  }, [dev, hydrated, ready, authenticated, address, user, wallet, signPrepared, signCosigned, signMessage, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/** No Privy app configured: only a developer session can sign in, and the login page says Setup required. */
function DevOnlyAuth({ children }: { children: React.ReactNode }) {
  const dev = useDevAddress();
  const hydrated = useHydrated();
  const value = useMemo<Auth>(
    () => ({
      ready: hydrated,
      authenticated: !!dev,
      mode: dev ? "dev" : null,
      address: dev,
      email: dev ? "developer@xorr.local" : null,
      privyConfigured: false,
      cannotSign: dev ? DEV_CANNOT_SIGN : "Setup required: NEXT_PUBLIC_PRIVY_APP_ID",
      signPrepared: refuse,
      signCosigned: refuse,
      signMessage: refuse,
      logout: async () => {
        writeDev(null);
        clearApiCache();
      },
      startDev,
    }),
    [dev, hydrated],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  if (!PRIVY_APP_ID) return <DevOnlyAuth>{children}</DevOnlyAuth>;
  return (
    <PrivyProvider appId={PRIVY_APP_ID} {...(PRIVY_CLIENT_ID ? { clientId: PRIVY_CLIENT_ID } : {})} config={SOLANA_CONFIG}>
      <PrivyAuth>{children}</PrivyAuth>
    </PrivyProvider>
  );
}
