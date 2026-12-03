/**
 * What each venue needs before an order can open, as structured, actionable steps:
 * `{ needs: 'onboarding', venue, steps: [...] }`. A step carries the XORR build route when
 * the venue documents a way to build that transaction, or the venue's own page when it
 * does not. Every state comes from a live read; nothing is assumed ready.
 */
import { PublicKey } from '@solana/web3.js';
import { mainnetConnection, walletKey, type AccountInput } from './shared.js';
import { publicJson } from './public-api.js';
import * as phoenix from './phoenix.js';
import * as velocity from './velocity.js';
import * as adrena from './adrena.js';
import * as pacifica from './pacifica.js';
import * as bullet from './bullet.js';
import * as bulk from './bulk.js';

const USDC = new PublicKey('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v');
const USDT = new PublicKey('Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB');
/** Lamports a wallet should keep for fees, rent and (GMTrade/Jupiter) keeper execution. */
export const MIN_SOL = 0.01;

export type Step = {
  id: string;
  title: string;
  detail: string;
  done: boolean;
  kind: 'build' | 'wallet' | 'venue';
  /** XORR route that returns the unsigned (or venue co-signed) transaction for this step. */
  build?: { method: 'POST'; path: string; body: Record<string, unknown> };
  url?: string;
};
export type Onboarding = {
  venue: string;
  owner: string;
  needs: 'onboarding' | null;
  canOpen: boolean;
  state: string;
  steps: Step[];
  wallet: { sol: number; usdc: number; usdt: number };
  cluster: 'mainnet-beta';
};

export async function walletBalances(owner: string, rpcVariable?: string) {
  const conn = await mainnetConnection(rpcVariable);
  const key = new PublicKey(owner);
  const [lamports, usdc, usdt] = await Promise.all([
    conn.getBalance(key, 'confirmed'),
    conn.getParsedTokenAccountsByOwner(key, { mint: USDC }),
    conn.getParsedTokenAccountsByOwner(key, { mint: USDT }),
  ]);
  const sum = (r: typeof usdc) =>
    r.value.reduce(
      (s, a) => s + Number(a.account.data.parsed?.info?.tokenAmount?.uiAmount ?? 0),
      0,
    );
  return { sol: lamports / 1e9, usdc: sum(usdc), usdt: sum(usdt) };
}

function solStep(wallet: Onboarding['wallet']): Step {
  return {
    id: 'fund_sol',
    title: 'Keep SOL for fees',
    detail: `Hold at least ${MIN_SOL} SOL for network fees, account rent and keeper execution fees.`,
    done: wallet.sol >= MIN_SOL,
    kind: 'wallet',
  };
}
function walletCollateral(token: 'USDC' | 'USDT', have: number, need: number): Step {
  return {
    id: `fund_${token.toLowerCase()}`,
    title: `Hold ${token} in this wallet`,
    detail: `Orders pay ${token} collateral from the wallet. Needed: ${need} ${token}; held: ${have} ${token}.`,
    done: have >= need && have > 0,
    kind: 'wallet',
  };
}
function result(
  venue: string,
  owner: string,
  wallet: Onboarding['wallet'],
  steps: Step[],
  state?: string,
): Onboarding {
  const ready = steps.every((s) => s.done);
  return {
    venue,
    owner,
    needs: ready ? null : 'onboarding',
    canOpen: ready,
    state: state ?? (ready ? 'ready' : (steps.find((s) => !s.done)?.id ?? 'ready')),
    steps,
    wallet,
    cluster: 'mainnet-beta',
  };
}

/** `usd` is the collateral the next order would use, when known. */
export async function onboarding(
  venue: string,
  ownerInput: string,
  options: AccountInput & { usd?: number } = {},
): Promise<Onboarding> {
  const owner = walletKey(ownerInput, 'PERPS_AUTHORITY');
  const wallet = await walletBalances(owner, `${venue.toUpperCase()}_RPC`);
  const need = options.usd && options.usd > 0 ? options.usd : 1;
  switch (venue) {
    case 'phoenix': {
      const s = await phoenix.onboarding(owner, options);
      const registered = s.state !== 'needs_registration';
      const steps: Step[] = [
        solStep(wallet),
        {
          id: 'register',
          title: 'Register a Phoenix trader account',
          detail:
            'Phoenix builds the registration; you sign it, and Phoenix co-signs and broadcasts it.',
          done: registered,
          kind: 'build',
          build: { method: 'POST', path: '/perps/phoenix/onboarding/register', body: { owner } },
        },
        {
          id: 'activate',
          title: 'Activate trading on Phoenix',
          detail: s.gated
            ? 'Phoenix is gated: risk-increasing trades need activation (an invite or referral) on phoenix.trade.'
            : 'Activation is not required on the current Phoenix exchange.',
          done: registered && s.state !== 'needs_activation' && s.state !== 'unsupported_pda_index',
          kind: 'venue',
          url: 'https://phoenix.trade',
        },
        {
          id: 'subaccount',
          title: 'Open the selected subaccount',
          detail: 'Isolated markets trade from a nonzero subaccount created in Phoenix.',
          done: registered && s.state !== 'needs_subaccount',
          kind: 'venue',
          url: 'https://phoenix.trade',
        },
        {
          id: 'deposit',
          title: 'Deposit USDC collateral into Phoenix',
          detail: 'Wallet USDC is converted through Ember and deposited into the trader account.',
          done: s.funded,
          kind: 'build',
          build: {
            method: 'POST',
            path: '/perps/phoenix/onboarding/deposit',
            body: {
              owner,
              usdc: need,
              traderPdaIndex: s.traderPdaIndex,
              subaccountIndex: s.subaccountIndex,
            },
          },
        },
      ];
      if (!s.funded) steps.push(walletCollateral('USDC', wallet.usdc, need));
      const out = result(venue, owner, wallet, steps, s.state);
      return {
        ...out,
        canOpen: s.canOpen && out.canOpen,
        needs: s.canOpen && out.canOpen ? null : 'onboarding',
      };
    }
    case 'adrena': {
      const o = await adrena.oracleState();
      return result(venue, owner, wallet, [
        {
          id: 'venue_oracle',
          title: 'Adrena oracle prices',
          detail: o.fresh
            ? 'The on-chain oracle cache is fresh.'
            : `Adrena's on-chain oracle cache was last updated ${o.updatedAt}. Orders need fresh Autonom-signed prices, which no public endpoint provides, so no order can be built until Adrena's oracle updates.`,
          done: o.fresh,
          kind: 'venue',
          url: 'https://app.adrena.xyz',
        },
        solStep(wallet),
        walletCollateral('USDC', wallet.usdc, need),
      ]);
    }
    case 'jupperps':
    case 'gmtrade':
      // Pool venues: no venue account to open; the order pays collateral from the wallet.
      return result(venue, owner, wallet, [
        solStep(wallet),
        walletCollateral('USDC', wallet.usdc, need),
      ]);
    case 'velocity': {
      const a = await velocity.accountState(owner, options);
      return result(venue, owner, wallet, [
        solStep(wallet),
        {
          id: 'deposit',
          title: a.initialized
            ? 'Deposit USDT into Velocity'
            : 'Create a Velocity account and deposit USDT',
          detail:
            'One transaction creates the Velocity user (if missing) and deposits USDT collateral.',
          done: a.initialized && a.collateralUsd > 0,
          kind: 'build',
          build: {
            method: 'POST',
            path: '/perps/velocity/onboarding/deposit',
            body: { owner, usdt: need, subaccountIndex: a.subaccountIndex },
          },
        },
        ...(a.collateralUsd > 0 ? [] : [walletCollateral('USDT', wallet.usdt, need)]),
      ]);
    }
    case 'pacifica': {
      const a = await pacificaAccount(owner);
      return result(venue, owner, wallet, [
        {
          id: 'deposit',
          title: 'Deposit USDC into Pacifica',
          detail:
            'Pacifica documents deposits only through its app; XORR cannot build this transaction. Orders are wallet-signed messages after that.',
          done: a.balance > 0,
          kind: 'venue',
          url: 'https://app.pacifica.fi',
        },
      ]);
    }
    case 'bullet': {
      const a = await bulletAccount(owner);
      return result(venue, owner, wallet, [
        {
          id: 'account',
          title: 'Create a Bullet account and deposit',
          detail:
            'Bullet mainnet access and deposits go through app.bullet.xyz (restricted access); XORR then signs orders with this wallet.',
          done: a.exists && a.balance > 0,
          kind: 'venue',
          url: 'https://app.bullet.xyz',
        },
      ]);
    }
    case 'bulk': {
      const a = await bulkAccount(owner);
      return result(venue, owner, wallet, [
        {
          id: 'deposit',
          title: 'Deposit into Bulk',
          detail:
            'Bulk documents no public deposit builder; deposit through bulk.trade, then sign orders here.',
          done: a.balance > 0,
          kind: 'venue',
          url: 'https://bulk.trade',
        },
      ]);
    }
    default:
      throw new Error('unknown perps venue');
  }
}

/** GET-only account reads of the message venues. */
export async function pacificaAccount(owner: string) {
  const r = await publicJson<{
    success?: boolean;
    data?: { balance?: string; account_equity?: string } | null;
  }>(`${pacifica.API}/account?account=${walletKey(owner, 'PACIFICA_AUTHORITY')}`).catch(
    (e: Error) => {
      // Pacifica answers an account it has never seen with HTTP 404.
      if (/HTTP 404/.test(e.message)) return { data: null };
      throw e;
    },
  );
  return {
    exists: !!r.data,
    balance: Number(r.data?.balance ?? 0),
    equity: Number(r.data?.account_equity ?? 0),
  };
}
export async function bulletAccount(owner: string) {
  const r = await publicJson<{
    totalWalletBalance?: string;
    availableBalance?: string;
    assets?: unknown[];
  }>(`${bullet.API}/fapi/v3/account?address=${walletKey(owner, 'BULLET_AUTHORITY')}`).catch(
    (e: Error) => {
      if (/HTTP 404/.test(e.message)) return null;
      throw e;
    },
  );
  return {
    exists: !!r,
    balance: Number(r?.totalWalletBalance ?? 0),
    available: Number(r?.availableBalance ?? 0),
  };
}
export async function bulkAccount(owner: string) {
  const rows = await publicJson<
    { fullAccount?: { margin?: { totalMargin?: number; availableMargin?: number } } }[]
  >(`${bulk.API}/account`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'fullAccount', user: walletKey(owner, 'BULK_AUTHORITY') }),
  }).catch((e: Error) => {
    // ACCOUNT_NOT_FOUND is HTTP 404.
    if (/HTTP 404/.test(e.message)) return [];
    throw e;
  });
  const margin = rows.find((r) => r.fullAccount)?.fullAccount?.margin;
  return {
    exists: !!margin,
    balance: Number(margin?.totalMargin ?? 0),
    available: Number(margin?.availableMargin ?? 0),
  };
}
