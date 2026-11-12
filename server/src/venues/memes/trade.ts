import {
  TransactionMessage,
  VersionedTransaction,
  type Connection,
  type PublicKey,
} from '@solana/web3.js';
import {
  getAssociatedTokenAddressSync,
  unpackAccount,
  unpackMint,
  TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  NATIVE_MINT,
  getExtensionTypes,
  ExtensionType,
} from '@solana/spl-token';
import { BN } from '@anchor-lang/core';
import {
  PUMP_PROGRAM_ID,
  PUMP_SDK,
  OnlinePumpSdk,
  bondingCurvePda,
  getBuyV3TokenAmountFromQuoteAmount,
  getSellSolAmountFromTokenAmount,
} from '@pump-fun/pump-sdk';
import { prepareTrade } from '../../trade/pipeline.js';
import { quoteJupiter, prepareJupiterTrade } from '../../trade/jupiter.js';
import { feeLine } from '../../trade/fees.js';
import { connection, mintKey, ownerKey, rawAmount, sellAmount, MemeError } from './shared.js';
export const QUICK_BUY_SOL = ['0.1', '0.5', '1'] as const;
export type TradeInput = {
  owner: string;
  mint: string;
  action: 'buy' | 'sell';
  sol?: string;
  percent?: 25 | 50 | 100;
  slippageBps?: number;
};
export async function curveState(conn: Connection, mint: PublicKey) {
  const account = await conn.getAccountInfo(bondingCurvePda(mint), 'confirmed');
  if (!account) return null;
  if (!account.owner.equals(PUMP_PROGRAM_ID)) throw new MemeError('Invalid Pump curve owner', 409);
  return PUMP_SDK.decodeBondingCurve(account);
}
async function tokenState(conn: Connection, mint: PublicKey) {
  const info = await conn.getAccountInfo(mint, 'confirmed');
  if (!info || ![TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID].some((p) => p.equals(info.owner)))
    throw new MemeError('Invalid token mint', 400);
  const state = unpackMint(mint, info, info.owner);
  const supported = [
    ExtensionType.MetadataPointer,
    ExtensionType.TokenMetadata,
    ExtensionType.GroupPointer,
    ExtensionType.TokenGroup,
    ExtensionType.GroupMemberPointer,
    ExtensionType.TokenGroupMember,
  ];
  if (getExtensionTypes(state.tlvData).some((t) => !supported.includes(t)))
    throw new MemeError('Token extensions require independent trading support', 409);
  return { program: info.owner, supply: new BN(state.supply.toString()), decimals: state.decimals };
}
/** Percentages apply to the spendable ATA the routers debit, using integer raw units. */
export async function balance(owner: string, mint: string) {
  const conn = await connection(),
    user = ownerKey(owner),
    key = mintKey(mint),
    state = await tokenState(conn, key);
  const ata = getAssociatedTokenAddressSync(key, user, false, state.program),
    info = await conn.getAccountInfo(ata, 'confirmed');
  const account = info ? unpackAccount(ata, info, state.program) : null;
  return {
    owner,
    mint,
    balanceRaw: account && !account.isFrozen ? account.amount.toString() : '0',
    decimals: state.decimals,
    tokenAccount: ata.toBase58(),
    basis: 'Spendable associated token account only',
  };
}
export async function buildTrade(input: TradeInput) {
  const started = performance.now(),
    user = ownerKey(input.owner),
    mint = mintKey(input.mint),
    bps = input.slippageBps ?? 100;
  if (!Number.isInteger(bps) || bps < 0 || bps > 1000)
    throw new MemeError('Invalid slippage (0–1000 bps)', 400);
  if (
    input.action === 'buy'
      ? input.sol == null || input.percent != null
      : input.percent == null || input.sol != null
  )
    throw new MemeError('Buy requires SOL; sell requires percent', 400);
  const conn = await connection(),
    state = await tokenState(conn, mint);
  let amount: bigint;
  if (input.action === 'buy') amount = rawAmount(input.sol!, 9);
  else {
    const ata = getAssociatedTokenAddressSync(mint, user, false, state.program),
      info = await conn.getAccountInfo(ata, 'confirmed');
    const account = info ? unpackAccount(ata, info, state.program) : null;
    amount = sellAmount(account && !account.isFrozen ? account.amount : 0n, input.percent!);
  }
  const curve = await curveState(conn, mint);
  let prepared,
    quote: {
      inAmount: string;
      outAmount: string;
      minimumOutRaw: string;
      fee: ReturnType<typeof feeLine>;
      venueFees: string;
    };
  let venue: 'pump' | 'jupiter';
  if (curve && !curve.complete) {
    venue = 'pump';
    const online = new OnlinePumpSdk(conn);
    const [global, feeConfig, live] = await Promise.all([
      online.fetchGlobal(),
      online.fetchFeeConfig(),
      online.fetchBuyState(mint, user, state.program),
    ]);
    if (!live.quoteMint.equals(NATIVE_MINT))
      throw new MemeError('Pump curve is not SOL-paired; requires a routable Jupiter market', 409);
    if (live.bondingCurve.complete)
      throw new MemeError('Curve migrated; request a fresh trade', 409);
    const raw = new BN(amount.toString()),
      args = { global, feeConfig, mintSupply: state.supply, ...live, amount: raw };
    const out =
      input.action === 'buy'
        ? getBuyV3TokenAmountFromQuoteAmount(args)
        : getSellSolAmountFromTokenAmount(args);
    const min = (BigInt(out.toString()) * BigInt(10_000 - bps)) / 10_000n;
    if (min <= 0n) throw new MemeError('Trade output too small', 409);
    // Use the exact integer floor with slippage=0; SDK floating point rounding cannot weaken it.
    const instructions =
      input.action === 'buy'
        ? await PUMP_SDK.buyExactQuoteInV3Instructions({
            ...live,
            mint,
            user,
            amount: new BN(min.toString()),
            quoteAmount: raw,
            slippage: 0,
            tokenProgram: state.program,
            partialFill: false,
          })
        : await PUMP_SDK.sellV3Instructions({
            ...live,
            mint,
            user,
            amount: raw,
            quoteAmount: new BN(min.toString()),
            slippage: 0,
            tokenProgram: state.program,
          });
    const latest = await conn.getLatestBlockhash('confirmed');
    prepared = await prepareTrade({
      transaction: new VersionedTransaction(
        new TransactionMessage({
          payerKey: user,
          recentBlockhash: latest.blockhash,
          instructions,
        }).compileToV0Message(),
      ),
      conn,
      mainnet: true,
      fee: feeLine(0, '0', null, 'not_applied'),
    });
    quote = {
      inAmount: amount.toString(),
      outAmount: out.toString(),
      minimumOutRaw: min.toString(),
      fee: prepared.fee,
      venueFees: 'Pump protocol and creator fees included in quoted output',
    };
  } else {
    venue = 'jupiter';
    const q = await quoteJupiter({
      inputMint: input.action === 'buy' ? NATIVE_MINT.toBase58() : mint.toBase58(),
      outputMint: input.action === 'buy' ? mint.toBase58() : NATIVE_MINT.toBase58(),
      amount: amount.toString(),
      slippageBps: bps,
      taker: user.toBase58(),
      conn,
    });
    prepared = await prepareJupiterTrade({ quote: q, taker: user, conn, mainnet: true });
    quote = {
      inAmount: q.inAmount,
      outAmount: q.outAmount,
      minimumOutRaw: q.otherAmountThreshold,
      fee: prepared.fee,
      venueFees: 'Jupiter route fees included in quoted output',
    };
  }
  return {
    ...prepared,
    venue,
    mint: input.mint,
    action: input.action,
    signWith: input.owner,
    signing: 'external' as const,
    cluster: 'mainnet-beta',
    slippageBps: bps,
    quote,
    buildMs: Math.round(performance.now() - started),
    sellPercent: input.percent ?? null,
    inputDecimals: input.action === 'buy' ? 9 : state.decimals,
    outputDecimals: input.action === 'buy' ? state.decimals : 9,
  };
}

/** A real pre-migration curve quote, usable without a funded signer. */
export async function quotePump(mintAddress: string, sol: string, owner: string) {
  const conn = await connection(),
    mint = mintKey(mintAddress),
    user = ownerKey(owner);
  const online = new OnlinePumpSdk(conn),
    state = await tokenState(conn, mint);
  const [global, feeConfig, live] = await Promise.all([
    online.fetchGlobal(),
    online.fetchFeeConfig(),
    online.fetchBuyState(mint, user, state.program),
  ]);
  if (live.bondingCurve.complete) throw new MemeError('Curve has migrated; use Jupiter', 409);
  if (!live.quoteMint.equals(NATIVE_MINT)) throw new MemeError('Curve is not SOL-paired', 409);
  const input = rawAmount(sol, 9);
  const out = getBuyV3TokenAmountFromQuoteAmount({
    global,
    feeConfig,
    mintSupply: state.supply,
    ...live,
    amount: new BN(input.toString()),
  });
  if (out.lten(0)) throw new MemeError('Trade output too small', 409);
  return {
    mint: mintAddress,
    inAmount: input.toString(),
    outAmount: out.toString(),
    venue: 'pump',
    fee: feeLine(0, '0', null, 'not_applied'),
  };
}
