import React, { useEffect, useRef, useState } from 'react';
import { toast } from '@/ui/Toast';
import { Linking, TextInput, View, useWindowDimensions } from 'react-native';
import { Icon } from '@/design/Icon';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Buffer } from 'buffer';
import bs58 from 'bs58';
import { VersionedTransaction } from '@solana/web3.js';
import { CHAIN_KEY } from '@/chain';
import { useSolanaSigner } from '@/wallet/solanaSigner';
import { devAuthAvailable, useDevSession } from '@/auth/devSession';
import { api, apiReason } from '@/data/api';
import { useAsync } from '@/data/useAsync';
import { useDebounced } from '@/data/useDebounced';
import { keypadPress } from '@/state/derived';
import {
  Button,
  DetailRow,
  ErrorState,
  HoldButton,
  InfoSheet,
  Keypad,
  MiniBadge,
  Pill,
  PickerSheet,
  Press,
  Sheet,
  SheetCard,
  Text,
  signIn,
  colors,
  divider,
  size,
  space,
  price,
  border,
  radius,
  typeScale,
} from '@/ui';
import { repos } from '@/data';
import {
  amountUnit,
  orderFor,
  reviewKey,
  usableReview,
  typedAmount,
  venueName,
  type Action,
  type Asset,
} from './model';
import { tradeApi, type Comparison, type Prepared, type Receipt, type MessageResult } from './api';
import { useMemePreferences } from './storage';
import { LeverageSlider } from './LeverageSlider';
import { LeverageDial } from '@/ui/LeverageDial';
import { useRouter } from 'expo-router';
import { onboardingApi, onboardingFrom, nextStep, stepsLeft, type VenueOnboarding } from './onboarding';
import { TicketChips } from './TicketChips';
import { TicketDock } from './TicketDock';
export const tradeInputStyle = [
  typeScale.body,
  border.input,
  {
    color: colors.ink,
    backgroundColor: colors.inputBg,
    borderRadius: radius.tile,
    padding: space.s12,
    minHeight: space.s44,
  },
];
const reason = (e: unknown) =>
  apiReason(e) ?? (e instanceof Error ? e.message : 'Trade unavailable. Review again.');
export function OrderSheet({
  asset,
  action,
  initialAmount,
  initialPercent,
  initialLeverage,
  accepted = false,
  docked = false,
  onClose,
  onDone,
}: {
  asset: Asset;
  action: Action;
  initialAmount?: string;
  initialPercent?: 25 | 50 | 100;
  /** A copied call opens at the caller's leverage, still capped by the venue. */
  initialLeverage?: number;
  accepted?: boolean;
  /**
   * Docked in a page (the desktop terminal) rather than raised as a sheet: the same staged flow in a panel, with a typed
   * amount instead of the phone's keypad. `onClose` then means "start a fresh ticket".
   */
  docked?: boolean;
  onClose: () => void;
  /** A confirmed transaction passes its receipt, so a crew copy can record the signature. */
  onDone?: (receipt?: Receipt, sized?: { amount: number; usd: boolean }) => void;
}) {
  const signer = useSolanaSigner();
  // The side segment (LAYOUT-BLUEPRINT §6 block 2) switches the ticket between its two sides; each side is its own
  // session, so the amount and the quote start again for the side chosen.
  const [side, setSide] = useState<Action>(action);
  return (
    <SheetSession
      key={`${signer.address}:${asset.kind}:${asset.market}:${side}`}
      action={side}
      onSide={setSide}
      {...{ asset, initialAmount, initialPercent, initialLeverage, accepted, docked, onClose, onDone, signer }}
    />
  );
}
function SheetSession({
  asset: original,
  action,
  initialAmount,
  initialPercent,
  initialLeverage,
  accepted,
  docked,
  onClose,
  onDone,
  signer,
  onSide,
}: {
  asset: Asset;
  action: Action;
  onSide: (side: Action) => void;
  initialAmount?: string;
  initialPercent?: 25 | 50 | 100;
  initialLeverage?: number;
  accepted: boolean;
  docked: boolean;
  onClose: () => void;
  /** A confirmed transaction passes its receipt, so a crew copy can record the signature. */
  onDone?: (receipt?: Receipt, sized?: { amount: number; usd: boolean }) => void;
  signer: ReturnType<typeof useSolanaSigner>;
}) {
  // A developer session stands in for an account but holds no wallet that signs (src/auth/devSession.ts), so the
  // ticket says that rather than offering a sign-in that would only sign the same person in again.
  const devSigned = useDevSession((s) => devAuthAvailable && !!s.address);
  // Whose venue accounts the quote checks: the signing wallet, or a developer session's address (reads only).
  const devAddress = useDevSession((s) => (devAuthAvailable ? s.address : undefined));
  const owner = signer.address ?? devAddress;
  const router = useRouter();
  const [venue, setVenueState] = useState(original.venue),
    asset = { ...original, venue };
  /** Chosen by the person, which the best-ready default never overrides. */
  const [venueChosen, setVenueChosen] = useState(false);
  /** The venue the sheet opened on when it moved to one that is ready, so it can say why. */
  const [movedFrom, setMovedFrom] = useState<string>();
  /** A venue's steps from the 409 an open answered, for a venue the quote had not said was unready. */
  const [refused, setRefused] = useState<VenueOnboarding>();
  const setVenue = (v: string) => {
    setVenueChosen(true);
    setMovedFrom(undefined);
    setVenueState(v);
  };
  const [amount, setAmount] = useState(initialAmount ?? (asset.kind === 'memes' ? '0.1' : '25'));
  const [percent, setPercent] = useState<25 | 50 | 100>(initialPercent ?? 100),
    [leverage, setLeverage] = useState(
      Math.max(1, Math.min(Math.round(initialLeverage ?? 2), original.maxLeverage ?? 10)),
    );
  const [slippage, setSlippage] = useState('100');
  const [tp, setTp] = useState(''),
    [sl, setSl] = useState('');
  const [prepared, setPrepared] = useState<Prepared & { key: string; at: number }>();
  const [busy, setBusy] = useState(false),
    [problem, setProblem] = useState('');
  const [messageResult, setMessageResult] = useState<MessageResult>();
  const [receipt, setReceipt] = useState<Receipt>(),
    [pending, setPending] = useState<string>();
  const [trackingReady, setTrackingReady] = useState(false),
    [clock, setClock] = useState(() => Date.now());
  const [editing, setEditing] = useState(false),
    [draft, setDraft] = useState<string[]>();
  const prefs = useMemePreferences();
  const { height } = useWindowDimensions();
  /** A 667pt phone: venue and slippage share a row so the keypad fits above the button. */
  const short = !docked && height < 740;
  const lock = useRef(false),
    alive = useRef(true);
  const pendingKey = `xorr:v2:pending:${signer.address ?? 'none'}`;
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    let current = true;
    AsyncStorage.getItem(pendingKey)
      .then((v) => {
        if (current) {
          setPending(v ?? undefined);
          setTrackingReady(true);
        }
      })
      .catch(() => {
        if (current)
          setProblem('Pending transaction tracking is unavailable. Reopen before trading.');
      });
    return () => {
      current = false;
    };
  }, [pendingKey]);
  useEffect(() => {
    if (!prepared) return;
    const timer = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [prepared]);
  const special = ['claim', 'close', 'tpsl', 'lp-withdraw'].includes(action);
  const order = orderFor(
    asset,
    action,
    special ? '1' : amount,
    Number(slippage),
    leverage,
    percent,
    tp ? Number(tp) : undefined,
    sl ? Number(sl) : undefined,
  );
  const key = reviewKey(order, signer.address),
    reviewed =
      usableReview(prepared, key, clock) &&
      (prepared?.expiresAt == null || clock < prepared.expiresAt);
  const validSlippage = /^\d+$/.test(slippage) && Number.isInteger(+slippage) && +slippage <= 1000;
  const valid =
    validSlippage &&
    (special || (/^\d+(\.\d{1,9})?$/.test(amount) && +amount > 0)) &&
    (!(asset.kind === 'predict' && venue === 'jupiter' && !special) ||
      (+amount >= 5 && +amount <= 250)) &&
    (action !== 'tpsl' || !!tp || !!sl) &&
    (!tp || (Number.isFinite(+tp) && +tp > 0)) &&
    (!sl || (Number.isFinite(+sl) && +sl > 0));
  const validationProblem = !validSlippage
    ? 'Enter slippage from 0 to 1,000 basis points (0–10%) in Details.'
    : !special && (!/^\d+(\.\d{1,9})?$/.test(amount) || +amount <= 0)
      ? 'Enter an amount greater than zero.'
      : asset.kind === 'predict' &&
          venue === 'jupiter' &&
          !special &&
          (+amount < 5 || +amount > 250)
        ? 'Enter between 5 and 250 USDC for a Jupiter order.'
        : !valid
          ? 'Enter a positive take-profit or stop-loss price in Details.'
          : '';
  const isPerpOpen = asset.kind === 'perps' && ['long', 'short'].includes(action);
  const quotedAmount = useDebounced(amount),
    quotedLeverage = useDebounced(leverage);
  const waitingForQuote = quotedAmount !== amount || quotedLeverage !== leverage;
  const comparison = useAsync(async () => {
    if (!isPerpOpen || !valid || waitingForQuote) return null;
    return api.get<Comparison>(
      `/perps/quote?${new URLSearchParams({ market: asset.market, side: action, usd: amount, leverage: String(leverage), ...(owner ? { owner } : {}) })}`,
    );
  }, [isPerpOpen, asset.market, action, amount, leverage, valid, waitingForQuote, owner]);
  // The best venue this wallet can open on now comes first: a sheet opened on a venue that still needs setup moves to
  // it once, and says so, unless the person picked the venue themselves.
  const bestReady = comparison.data?.bestReady?.venue;
  const readiness = comparison.data?.alternatives.find((a) => a.venue === venue)?.onboarding;
  // Adjusted while rendering, React's way for state that follows a read: no effect, no extra commit of the old venue.
  // The list opens a market on its first venue; the sheet takes the best one at this size once, on its first quote —
  // the best ready one when the wallet is known — and then stays put unless the person picks another.
  const [autoPicked, setAutoPicked] = useState(false);
  if (!venueChosen && !autoPicked && isPerpOpen && comparison.data && !comparison.loading) {
    setAutoPicked(true);
    const target = bestReady ?? comparison.data.best?.venue;
    if (target && target !== venue) {
      if (target === bestReady && readiness?.canOpen === false) setMovedFrom(venue);
      setVenueState(target);
    }
  }
  const setup = refused && refused.venue === venue ? refused : readiness?.canOpen === false ? readiness : undefined;
  const quote = !comparison.loading
    ? comparison.data?.alternatives.find((v) => v.venue === venue)?.quote
    : undefined;
  const liquidationPrice = reviewed ? prepared?.quote?.liquidationPrice : quote?.liquidationPrice;
  const liquidationText =
    liquidationPrice == null
      ? comparison.loading || waitingForQuote
        ? '…'
        : 'Unavailable'
      : price(liquidationPrice);
  /** How far the price can move against the position before the estimate liquidates it, from the same quote. */
  const liquidationAway =
    liquidationPrice != null && quote?.entryPrice && !waitingForQuote && !comparison.loading
      ? `${((Math.abs(quote.entryPrice - liquidationPrice) / quote.entryPrice) * 100).toLocaleString('en-US', { maximumFractionDigits: 1 })}% away`
      : undefined;
  const blockedOnboarding = isPerpOpen && !!setup;
  const disabled = busy || !!pending || !trackingReady || !signer.ready;
  async function review() {
    if (lock.current || disabled || !valid || blockedOnboarding) return;
    lock.current = true;
    setBusy(true);
    setProblem('');
    setPrepared(undefined);
    setReceipt(undefined);
    setMessageResult(undefined);
    try {
      // A devnet XORR Market order is test mUSDC on devnet; every other order needs mainnet.
      if (order.cluster !== 'devnet' && CHAIN_KEY !== 'solana-mainnet')
        throw new Error('Switch to Solana Mainnet to trade.');
      const result = await tradeApi.prepare(order, accepted);
      if (!alive.current) return;
      if (result.requiresClaim === false) {
        setProblem(result.message ?? 'This provider settles automatically.');
        return;
      }
      if (result.signWith !== signer.address)
        throw new Error('Your active wallet changed. Reopen and review.');
      setClock(Date.now());
      setPrepared({ ...result, key, at: Date.now() });
    } catch (e) {
      if (!alive.current) return;
      // Not set up on this venue: the steps, not a dead end.
      const steps = onboardingFrom(e);
      if (steps) setRefused(steps);
      else setProblem(reason(e));
    } finally {
      lock.current = false;
      if (alive.current) setBusy(false);
    }
  }
  async function confirm() {
    if (
      lock.current ||
      disabled ||
      !usableReview(prepared, key, Date.now()) ||
      (prepared?.expiresAt != null && Date.now() >= prepared.expiresAt)
    )
      return;
    lock.current = true;
    setBusy(true);
    setProblem('');
    try {
      if (prepared!.signing === 'message') {
        if (!prepared!.messageToSign) throw new Error('Venue message unavailable. Review again.');
        const signature = await signer.signVenueMessage(prepared!.messageToSign);
        if (!alive.current) return;
        const tracking = `message:${prepared!.tradeId}`;
        await AsyncStorage.setItem(pendingKey, tracking);
        setPending(tracking);
        const result = await tradeApi.sendMessage(prepared!.tradeId, signature);
        setPrepared(undefined);
        setMessageResult(result);
        if (result.status !== 'unknown') {
          await AsyncStorage.removeItem(pendingKey);
          setPending(undefined);
          onDone?.();
        }
        return;
      }
      if (prepared!.signing === 'cosigned') {
        // Signed exactly as the venue built it; the venue adds its signature and broadcasts (a broadcast is not a fill).
        const signedCosigned = await signer.signCosigned(prepared!.transaction);
        if (!alive.current) return;
        const sent = await onboardingApi.sendCosigned(prepared!.tradeId, signedCosigned);
        setPrepared(undefined);
        setMessageResult({
          status: sent.status === 'submitted' ? 'submitted' : sent.status === 'rejected' ? 'rejected' : 'unknown',
          venue: prepared!.venue,
          clientOrderId: prepared!.tradeId,
          orderId: sent.signature,
          message: sent.message,
          fee: prepared!.fee,
        });
        if (sent.status === 'submitted') onDone?.();
        return;
      }
      const signed = await signer.signPrepared(prepared!.transaction);
      if (!alive.current) return;
      // Signatures are persisted BEFORE sending. A lost response never becomes a second trade.
      const signature = bs58.encode(
        VersionedTransaction.deserialize(Buffer.from(signed, 'base64')).signatures[0]!,
      );
      await AsyncStorage.setItem(pendingKey, signature);
      setPending(signature);
      setPrepared(undefined);
      const result = await tradeApi.send(prepared!.tradeId, signed, accepted);
      await AsyncStorage.removeItem(pendingKey);
      if (alive.current) {
        setPending(undefined);
        setReceipt(result);
        toast.success(`${verb} ${asset.name} confirmed`, `Landed in ${result.timeToLandedMs.toLocaleString('en-US')} ms`);
        onDone?.(result, { amount: Number(amount), usd: asset.kind !== 'memes' && !(asset.kind === 'stocks' && action === 'sell') });
      }
    } catch (e) {
      if (alive.current) setProblem(reason(e));
    } finally {
      lock.current = false;
      if (alive.current) setBusy(false);
    }
  }
  async function check() {
    if (lock.current || !pending) return;
    lock.current = true;
    setBusy(true);
    try {
      if (pending?.startsWith('message:')) {
        const result = await tradeApi.messageStatus(pending.slice(8));
        setMessageResult(result);
        if (
          result.status === 'submitted' ||
          result.status === 'rejected' ||
          result.status === 'reviewed'
        ) {
          await AsyncStorage.removeItem(pendingKey);
          setPending(undefined);
          onDone?.();
        }
        return;
      }

      const result = await tradeApi.status(pending, asset.cluster);
      if (result.status === 'pending')
        setProblem('Confirmation pending. Check again before placing another order.');
      else {
        await AsyncStorage.removeItem(pendingKey);
        setPending(undefined);
        if (result.receipt) setReceipt(result.receipt);
        setProblem(
          result.status === 'failed'
            ? 'Transaction failed on Solana.'
            : result.receipt
              ? ''
              : 'Confirmed on Solana. Receipt timing and fees could not be recovered.',
        );
        onDone?.(result.status === 'failed' ? undefined : (result.receipt ?? undefined));
      }
    } catch (e) {
      setProblem(reason(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  // A perp's sides read Buy and Sell too (2026-11-20): Buy opens a long, Sell a short.
  const labels: Partial<Record<Action, string>> = {
    deposit: 'Add collateral', withdraw: 'Withdraw collateral', 'lp-deposit': 'Add liquidity',
    'lp-withdraw': 'Withdraw all liquidity', 'redeem-pair': 'Redeem pairs',
  };
  const verb = labels[action] ?? (
    action === 'tpsl'
      ? 'TP / SL'
      : action === 'close'
        ? 'Close'
        : action === 'claim'
          ? 'Claim'
          : action === 'long'
            ? 'Buy'
            : action === 'short'
              ? 'Sell'
              : action.charAt(0).toUpperCase() + action.slice(1));
  const unit = amountUnit(asset, action);
  const sideVariant: 'buy' | 'sell' | 'accent' = asset.kind === 'perps' || asset.kind === 'predict' ? 'accent' : ['buy', 'long', 'yes'].includes(action)
    ? 'buy'
    : ['sell', 'short', 'no'].includes(action)
      ? 'sell'
      : 'accent';
  const shortUnit = asset.kind === 'perps' ? 'USD' : unit;
  const [picker, setPicker] = useState<'venue' | 'slippage' | 'info'>();
  const [detailsOpen, setDetailsOpen] = useState(false);
  // What the person can spend on this side, for the balance line and Max: USDC to buy a stock, open a perp or buy an
  // outcome, the shares held to sell a stock, SOL to buy a meme (no Max there: the network fee comes out of the SOL).
  const funds = useAsync(() => (signer.ready ? repos.portfolio.balance() : Promise.resolve(null)), [signer.ready]);
  const heldOf = (symbol: string) => funds.data?.holdings.find((h) => h.symbol === symbol)?.units ?? 0;
  const availableUnit =
    asset.kind === 'memes' ? 'SOL' : asset.kind === 'stocks' && action === 'sell' ? asset.market : 'USDC';
  const available =
    // The portfolio balance is mainnet; a devnet order spends test mUSDC, so no mainnet amount is offered.
    !funds.data || special || action === 'withdraw' || action === 'redeem-pair' || asset.cluster === 'devnet' || (asset.kind === 'memes' && action === 'sell')
      ? null
      : asset.kind === 'memes'
        ? heldOf('SOL')
        : asset.kind === 'stocks' && action === 'sell'
          ? heldOf(asset.market)
          : heldOf('USDC');
  const places = amountDecimalsFor(asset.kind, action);
  const maxAmount =
    available && available > 0 && asset.kind !== 'memes'
      ? String(Math.floor(available * 10 ** places) / 10 ** places)
      : null;
  const presets =
    asset.kind === 'memes'
      ? prefs.presets
      : asset.kind === 'stocks' && action === 'sell'
        ? ['1', '5', '10']
        : asset.kind === 'predict' && venue === 'jupiter'
          ? ['5', '25', '100']
          : ['25', '50', '100'];
  const stage = receipt
    ? 'done'
    : pending
      ? 'pending'
      : messageResult
        ? 'submitted'
        : prepared
          ? 'review'
          : 'enter';
  const venueFee =
    reviewed && prepared?.quote
      ? (prepared.quote.fee ?? prepared.quote.openFeeUsd) != null
        ? `${prepared.quote.fee ?? prepared.quote.openFeeUsd} ${asset.kind === 'perps' ? 'USD' : 'USDC'}`
        : prepared.quote.feeRaw != null
          ? `${Number(prepared.quote.feeRaw) / 1e6} ${asset.kind === 'perps' ? 'USD' : 'USDC'}`
          : (prepared.quote.venueFees ??
            prepared.quote.order?.estimatedTotalFeeUsd ??
            'Included in quote')
      : undefined;
  // Best first, then the rest by entry price in the trader's favour, then the venues with no quote.
  const ranked = (comparison.data?.alternatives ?? []).slice().sort((a, b) => {
    const best = comparison.data?.bestReady?.venue ?? comparison.data?.best?.venue;
    if (a.venue === best) return -1;
    if (b.venue === best) return 1;
    if (!a.ok || !a.quote) return 1;
    if (!b.ok || !b.quote) return -1;
    return action === 'short'
      ? b.quote.entryPrice - a.quote.entryPrice
      : a.quote.entryPrice - b.quote.entryPrice;
  });
  const venueOptions = ranked.length
    ? ranked.map((v) => ({
        value: v.venue,
        label: venueName(v.venue),
        badge:
          comparison.data?.bestReady?.venue === v.venue
            ? 'Ready'
            : comparison.data?.best?.venue === v.venue
              ? 'Best'
              : undefined,
        detail:
          v.onboarding?.canOpen === false
            ? `Needs setup · ${stepsLeft(v.onboarding.steps)}`
            : v.ok && v.quote
              ? v.quote.fee > 0
                ? `Venue fee ${price(v.quote.fee)}`
                : 'No venue fee'
              : 'No quote at this size',
        trailing: v.ok && v.quote ? price(v.quote.entryPrice) : undefined,
      }))
    : [{ value: venue, label: venueName(venue) }];
  const slippageLabel = `${(+slippage / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })}%`;
  const notice = problem || (stage === 'enter' && amount !== '0' ? validationProblem : '');
  const infoLines = [
    asset.kind === 'perps'
      ? (comparison.data?.basis ??
        'Liquidation estimates exclude future funding and account changes.')
      : null,
    quote && 'collateralNote' in quote && quote.collateralNote
      ? String(quote.collateralNote)
      : null,
    quote?.liquidationBasis ?? null,
    asset.kind === 'perps' && venue === 'phoenix'
      ? 'USD is a sizing budget. Phoenix orders do not deposit collateral; leverage is account-wide.'
      : null,
    asset.kind === 'perps' && action !== 'tpsl'
      ? 'Take profit and stop loss are set on an open position from Positions. Each is a separate wallet-signed transaction.'
      : null,
    asset.kind === 'predict' && venue === 'jupiter'
      ? 'Jupiter prediction orders are 5–250 USDC.'
      : null,
    'Network base fee and account rent are additional. Your wallet shows the full transaction before you sign.',
  ];

  const footer =
    stage === 'done' ? (
      <Button label="Done" variant="accent" onPress={onClose} />
    ) : stage === 'pending' ? (
      <Button
        label={pending!.startsWith('message:') ? 'Check submission' : 'Check confirmation'}
        loading={busy}
        onPress={check}
      />
    ) : stage === 'submitted' ? (
      <Button label="Done" onPress={onClose} />
    ) : stage === 'review' && reviewed ? (
      <HoldButton
        key={key}
        label={`Hold to ${verb.toLowerCase()}`}
        tone={sideVariant === 'sell' ? 'stop' : 'accent'}
        ramp
        accessibilityHint="Hold to review this transaction in your wallet and sign"
        loading={busy}
        disabled={disabled}
        onCommit={confirm}
        style={{
          // Buy holds on green and Sell on red (2026-11-20); anything else on the accent.
          backgroundColor: sideVariant === 'buy' ? colors.up : sideVariant === 'sell' ? colors.down : colors.accent,
        }}
      />
    ) : !signer.ready && devSigned ? (
      <Button
        variant="secondary"
        label={docked ? 'Dev session cannot sign trades' : 'Developer sign-in cannot sign trades'}
        disabled
        onPress={() => undefined}
      />
    ) : !signer.ready ? (
      <Button
        variant="accent"
        label="Sign in to trade"
        onPress={() => {
          onClose();
          signIn();
        }}
      />
    ) : (
      <Button
        label={
          !signer.ready
            ? 'Connect wallet to trade'
            : stage === 'review'
              ? 'Refresh quote'
              : special
                ? `Review ${verb.toLowerCase()}`
                : 'Review'
        }
        variant={sideVariant}
        disabled={disabled || !valid || blockedOnboarding}
        loading={busy}
        onPress={review}
      />
    );

  // One body, two frames: a sheet on the phone, a panel docked in the desktop terminal.
  const Frame = docked ? TicketDock : Sheet;
  const amountDecimals = amountDecimalsFor(asset.kind, action);
  return (
    <Frame
      onClose={onClose}
      dismissable={!busy}
      maxHeight={short ? 0.96 : undefined}
      title={`${verb} ${asset.name}`}
      subtitle={
        stage === 'enter' || stage === 'review'
          ? `via ${venueName(reviewed ? prepared!.venue : venue)}${comparison.data?.best?.venue === venue ? ' \u00B7 best' : ''}${asset.cluster === 'devnet' ? ' \u00B7 Devnet \u00B7 test mUSDC' : ''}`
          : undefined
      }
      testID="order-sheet"
      footer={
        <>
          {notice ? (
            <Text
              accessibilityRole={problem ? 'alert' : undefined}
              accessibilityLiveRegion="polite"
              variant="secondary"
              color={problem ? colors.down : colors.ink55}
              align="center"
            >
              {notice}
            </Text>
          ) : null}
          {footer}
        </>
      }
    >
      {stage === 'done' && receipt ? (
        <View style={{ alignItems: 'center', gap: space.s10, paddingVertical: space.s12 }}>
          <View
            style={{
              width: 56,
              height: 56,
              borderRadius: 28,
              backgroundColor: colors.accentBg,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="check" size={28} color={colors.accent} strokeWidth={2.6} />
          </View>
          <Text variant="sheetTitle">Confirmed</Text>
          <View style={{ alignSelf: 'stretch' }}>
            <DetailRow label="XORR fee" value={receipt.fee.display} />
            <DetailRow
              label="Landed in"
              value={`${receipt.timeToLandedMs.toLocaleString('en-US')} ms`}
            />
            <DetailRow
              label="Transaction"
              value={`${receipt.signature.slice(0, 4)}…${receipt.signature.slice(-4)}`}
              onPress={() => {
                void Linking.openURL(
                  `https://solscan.io/tx/${receipt.signature}${asset.cluster === 'devnet' ? '?cluster=devnet' : ''}`,
                );
              }}
            />
          </View>
        </View>
      ) : stage === 'pending' ? (
        <View style={{ gap: space.s8, paddingVertical: space.s12 }}>
          <Text variant="cardTitle">
            {pending!.startsWith('message:') ? 'Submission needs a check' : 'Waiting for Solana'}
          </Text>
          <Text variant="secondary" color={colors.ink55} selectable numberOfLines={1}>
            {pending!.startsWith('message:') ? pending!.slice(8) : pending}
          </Text>
        </View>
      ) : stage === 'submitted' && messageResult ? (
        <View style={{ gap: space.s4 }}>
          <Text variant="cardTitle">{messageResult.message}</Text>
          <DetailRow
            label={venueName(messageResult.venue)}
            value={messageResult.orderId ?? messageResult.clientOrderId}
          />
          <DetailRow label="XORR fee" value={messageResult.fee?.display ?? '0% fee'} />
        </View>
      ) : stage === 'review' ? (
        <View>
          {!special ? (
            <View style={{ alignItems: 'center', paddingVertical: space.s12 }}>
              <Text variant="amountLg" figure="own">
                {asset.kind === 'memes' && action === 'sell' ? `${percent}%` : amount}
              </Text>
              <Text variant="secondary" color={colors.ink55}>
                {asset.kind === 'memes' && action === 'sell' ? 'of spendable balance' : shortUnit}
                {isPerpOpen ? ` · ${leverage}×` : ''}
              </Text>
            </View>
          ) : null}
          <DetailRow label="Venue" value={venueName(reviewed ? prepared!.venue : venue)} />
          {isPerpOpen ? (
            <DetailRow
              label="Est. liquidation"
              value={liquidationPrice == null ? 'Unavailable' : price(liquidationPrice)}
            />
          ) : null}
          {action === 'tpsl' ? (
            <>
              {tp ? <DetailRow label="Take profit" value={price(+tp)} /> : null}
              {sl ? <DetailRow label="Stop loss" value={price(+sl)} /> : null}
            </>
          ) : null}
          <DetailRow label="XORR fee" value={reviewed ? prepared!.fee.display : '—'} />
          {venueFee ? <DetailRow label="Venue fee" value={venueFee} /> : null}
          {!special ? <DetailRow label="Max slippage" value={slippageLabel} /> : null}
          {reviewed && prepared?.signing !== 'message' ? (
            <DetailRow
              label="Network"
              value={`${((prepared!.priorityFeeLamports + prepared!.tipLamports) / 1e9).toLocaleString('en-US', { maximumFractionDigits: 6 })} SOL`}
              info={() => setPicker('info')}
            />
          ) : null}
          {reviewed && prepared?.message ? (
            <Text variant="secondarySm" color={colors.ink55}>
              {prepared.message}
            </Text>
          ) : null}
          {!reviewed ? (
            <Text variant="secondary" color={colors.ink55} align="center">
              Quote expired
            </Text>
          ) : null}
          <Button
            label="Edit order"
            variant="ghost"
            disabled={busy}
            onPress={() => setPrepared(undefined)}
          />
        </View>
      ) : (
        <>
          {!docked && (isPerpOpen || ((asset.kind === 'stocks' || asset.kind === 'memes') && action === 'sell')) ? (
            <SideSegment
              sides={isPerpOpen ? ['long', 'short'] : ['buy', 'sell']}
              value={action}
              disabled={busy}
              onChange={onSide}
            />
          ) : null}
          {special ? (
            action === 'tpsl' ? (
              <View style={{ gap: space.s8 }}>
                <TextInput
                  accessibilityLabel="Take profit price"
                  placeholder="Take profit price (USD)"
                  placeholderTextColor={colors.ink45}
                  style={tradeInputStyle}
                  value={tp}
                  onChangeText={setTp}
                  editable={!busy}
                  keyboardType="decimal-pad"
                />
                <TextInput
                  accessibilityLabel="Stop loss price"
                  placeholder="Stop loss price (USD)"
                  placeholderTextColor={colors.ink45}
                  style={tradeInputStyle}
                  value={sl}
                  onChangeText={setSl}
                  editable={!busy}
                  keyboardType="decimal-pad"
                />
              </View>
            ) : (
              <Text variant="body" color={colors.ink70}>
                {action === 'close'
                  ? 'Closes the whole position.'
                  : action === 'lp-withdraw' ? 'Withdraw all your LP shares.' : 'Claims your winnings to your wallet.'}
              </Text>
            )
          ) : asset.kind === 'memes' && action === 'sell' ? (
            <View style={{ alignItems: 'center', gap: space.s16, paddingVertical: space.s12 }}>
              <Text variant="heroAmount" figure="own">
                {percent}%
              </Text>
              <Text variant="secondary" color={colors.ink55}>
                of spendable balance
              </Text>
              <View style={{ flexDirection: 'row', justifyContent: 'center', gap: space.s8 }}>
                {([25, 50, 100] as const).map((v) => (
                  <Pill
                    style={{ minWidth: 80, height: space.s38 }}
                    key={v}
                    label={`${v}%`}
                    selected={percent === v}
                    disabled={busy}
                    onPress={() => setPercent(v)}
                  />
                ))}
              </View>
            </View>
          ) : (
            <>
              {docked ? (
                <View style={{ gap: space.s6 }}>
                  <Text variant="secondarySm" color={colors.ink55}>
                    {asset.kind === 'memes' || (asset.kind === 'stocks' && action === 'sell')
                      ? `Amount, ${unit}`
                      : isPerpOpen
                        ? 'Size budget, USD'
                        : 'Amount, USDC'}
                  </Text>
                  <View
                    style={[
                      border.input,
                      {
                        flexDirection: 'row',
                        alignItems: 'center',
                        height: 44,
                        borderRadius: radius.tile,
                        backgroundColor: colors.inputBg,
                        paddingHorizontal: space.s12,
                        gap: space.s8,
                      },
                    ]}
                  >
                    {asset.kind === 'memes' || (asset.kind === 'stocks' && action === 'sell') ? null : (
                      <Text variant="rowPrimaryLg" color={colors.ink45}>
                        $
                      </Text>
                    )}
                    <TextInput
                      testID="order-amount"
                      accessibilityLabel={`Order amount in ${shortUnit}`}
                      value={amount}
                      editable={!busy}
                      inputMode="decimal"
                      keyboardType="decimal-pad"
                      onChangeText={(t) => setAmount(typedAmount(t, amountDecimals))}
                      style={[typeScale.rowPrimaryLg, { flex: 1, color: colors.ink, height: 42 }]}
                    />
                    <Text variant="secondary" color={colors.ink45}>
                      {asset.kind === 'memes' ? 'SOL' : asset.kind === 'stocks' && action === 'sell' ? 'shares' : isPerpOpen ? 'USD' : 'USDC'}
                    </Text>
                  </View>
                  {isPerpOpen && /^\d+(\.\d+)?$/.test(amount) ? (
                    <Text variant="secondarySm" color={colors.ink55}>
                      {`${price(+amount * leverage)} position at ${leverage}×`}
                    </Text>
                  ) : null}
                </View>
              ) : (
              <View style={{ alignItems: 'center' }}>
                <Text
                  variant={height < 740 && isPerpOpen ? 'priceMd' : 'heroAmount'}
                  figure="own"
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  testID="order-amount"
                >
                  {asset.kind === 'memes' || (asset.kind === 'stocks' && action === 'sell') || asset.cluster === 'devnet'
                    ? amount
                    : `$${amount}`}
                </Text>
                <Text variant="secondary" color={colors.ink55}>
                  {asset.kind === 'memes' || (asset.kind === 'stocks' && action === 'sell')
                    ? unit
                    : isPerpOpen && /^\d+(\.\d+)?$/.test(amount)
                      ? `USD · ${price(+amount * leverage)} position at ${leverage}×`
                      : asset.cluster === 'devnet'
                        ? unit
                        : 'USDC'}
                </Text>
              </View>
              )}
              {available != null ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 24 }}>
                  <Text variant="meta" figure="units" style={{ flex: 1 }}>
                    {`Available ${available.toLocaleString('en-US', { maximumFractionDigits: amountDecimals })} ${availableUnit}`}
                  </Text>
                  {maxAmount ? (
                    <Press
                      testID="order-max"
                      accessibilityRole="button"
                      accessibilityLabel="Use the whole available amount"
                      hitHeight={size.hit}
                      disabled={busy}
                      onPress={() => setAmount(maxAmount)}
                    >
                      <Text variant="pill" color={colors.accent}>
                        Max
                      </Text>
                    </Press>
                  ) : null}
                </View>
              ) : null}
              {/* Four equal presets, as pump.fun and GMGN draw them: three amounts and Max. */}
              <View style={{ flexDirection: 'row', gap: space.s8 }}>
                {presets.slice(0, maxAmount ? 3 : 4).map((v, i) => (
                  <Pill
                    style={{ flexGrow: 1, flexBasis: 0, height: 36 }}
                    key={i}
                    label={
                      asset.kind === 'memes'
                        ? `${v} SOL`
                        : (asset.kind === 'stocks' && action === 'sell') || asset.cluster === 'devnet'
                          ? v
                          : `$${v}`
                    }
                    selected={amount === v}
                    disabled={busy}
                    onPress={() => setAmount(v)}
                  />
                ))}
                {maxAmount ? (
                  <Pill
                    style={{ flexGrow: 1, flexBasis: 0, height: 36 }}
                    label="Max"
                    selected={amount === maxAmount}
                    disabled={busy}
                    onPress={() => setAmount(maxAmount)}
                  />
                ) : null}
                {asset.kind === 'memes' ? (
                  <Pill
                    style={{ flexGrow: 1, flexBasis: 0, height: 36 }}
                    label={editing ? 'Done' : 'Edit'}
                    disabled={busy || !prefs.ready}
                    onPress={() => {
                      setEditing(!editing);
                      setDraft([...prefs.presets]);
                    }}
                  />
                ) : null}
              </View>
              {editing ? (
                <View style={{ gap: space.s8 }}>
                  <View style={{ flexDirection: 'row', gap: space.s8 }}>
                    {(draft ?? prefs.presets).map((v, i) => (
                      <TextInput
                        key={i}
                        accessibilityLabel={`SOL preset ${i + 1}`}
                        keyboardType="decimal-pad"
                        style={[tradeInputStyle, { flex: 1, textAlign: 'center' }]}
                        value={v}
                        onChangeText={(s) =>
                          setDraft((prev) =>
                            (prev ?? prefs.presets).map((p, n) => (n === i ? s : p)),
                          )
                        }
                      />
                    ))}
                  </View>
                  <Button
                    label="Save presets"
                    variant="secondary"
                    onPress={async () => {
                      try {
                        await prefs.savePresets(draft!);
                        setEditing(false);
                      } catch (e) {
                        setProblem(reason(e));
                      }
                    }}
                  />
                </View>
              ) : null}
            </>
          )}
          {prefs.error && asset.kind === 'memes' ? <ErrorState error={prefs.error} /> : null}
          {isPerpOpen && docked ? (
            <View pointerEvents={busy ? 'none' : 'auto'}>
              <LeverageSlider
                value={leverage}
                max={Math.min(100, asset.maxLeverage ?? 10)}
                onChange={setLeverage}
                disabled={busy}
              />
            </View>
          ) : isPerpOpen ? (
            // The phone turns a dial, with the live liquidation price beside it.
            <LeverageDial
              value={leverage}
              max={Math.min(100, asset.maxLeverage ?? 10)}
              onChange={setLeverage}
              disabled={busy}
            >
              <Press
                accessibilityRole="button"
                accessibilityLabel={`Estimated liquidation ${liquidationText}. How this is estimated`}
                onPress={() => setPicker('info')}
                style={{ gap: space.s2 }}
              >
                <Text variant="secondarySm" color={colors.ink45}>
                  Est. liquidation
                </Text>
                <Text variant="rowPrimaryLg" figure="market" numberOfLines={1} adjustsFontSizeToFit>
                  {liquidationText}
                </Text>
                <Text variant="secondarySm" color={colors.ink55} numberOfLines={1}>
                  {liquidationAway ?? `${venueName(venue)} quote`}
                </Text>
              </Press>
            </LeverageDial>
          ) : null}
          {short && isPerpOpen && !special ? (
            <TicketChips
              chips={[
                {
                  label: 'Venue',
                  value: venueName(venue),
                  badge: comparison.data?.best?.venue === venue ? 'Best' : undefined,
                  onPress: comparison.data ? () => setPicker('venue') : undefined,
                  testID: 'order-venue',
                },
                { label: 'Max slippage', value: slippageLabel, onPress: () => setPicker('slippage') },
              ]}
            />
          ) : null}
          {/* pump.fun's "Order details": venue, fees and slippage fold into one row, so the keypad does not move. */}
          {!docked && !special ? (
            <Press
              testID="order-details"
              accessibilityRole="button"
              accessibilityLabel={detailsOpen ? 'Hide order details' : 'Show order details'}
              accessibilityState={{ expanded: detailsOpen }}
              onPress={() => setDetailsOpen(!detailsOpen)}
              style={[{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: space.s6 }, divider]}
            >
              <Text variant="pill">Order details</Text>
              <View style={{ transform: [{ rotate: detailsOpen ? '-90deg' : '90deg' }] }}>
                <Icon name="chevron" size={12} color={colors.ink55} strokeWidth={2.2} />
              </View>
              <View style={{ flex: 1 }} />
              <Text variant="meta" numberOfLines={1}>
                {isPerpOpen && quote?.platformFee
                  ? `XORR ${quote.platformFee.display}`
                  : `${venueName(venue)} · ${slippageLabel} max slippage`}
              </Text>
            </Press>
          ) : null}
          {docked || special || detailsOpen ? (
            <View>
            {isPerpOpen && !short ? (
              <DetailRow
                label="Venue"
                testID="order-venue"
                value={
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s6 }}>
                    {comparison.data?.best?.venue === venue ? <MiniBadge label="Best" /> : null}
                    <Text variant="rowPrimary">{venueName(venue)}</Text>
                  </View>
                }
                onPress={comparison.data ? () => setPicker('venue') : undefined}
              />
            ) : null}
            {isPerpOpen && docked ? (
              <DetailRow
                label="Est. liquidation"
                value={
                  liquidationPrice == null
                    ? comparison.loading || waitingForQuote
                      ? '…'
                      : 'Unavailable'
                    : price(liquidationPrice)
                }
                info={() => setPicker('info')}
              />
            ) : null}
            {isPerpOpen && quote?.platformFee && !short ? (
              <DetailRow label="XORR fee" value={quote.platformFee.display} />
            ) : null}
            {!special && !(short && isPerpOpen) ? (
              <DetailRow
                label="Max slippage"
                value={slippageLabel}
                onPress={() => setPicker('slippage')}
              />
            ) : null}
            {comparison.error ? (
              <ErrorState error={comparison.error} onRetry={comparison.reload} />
            ) : null}
            </View>
          ) : null}
          {isPerpOpen && setup ? (
            <SetupCard
              venue={venue}
              setup={setup}
              ready={bestReady && bestReady !== venue ? bestReady : undefined}
              onUseReady={() => bestReady && setVenue(bestReady)}
              onSetUp={() => {
                onClose();
                router.push({
                  pathname: '/perps-setup',
                  params: { venue, market: asset.market, side: action, usd: amount },
                });
              }}
            />
          ) : isPerpOpen && movedFrom && !venueChosen && venue === bestReady ? (
            <Text variant="secondarySm" color={colors.ink55}>
              {`${venueName(movedFrom)} needs setup · using ${venueName(venue)}`}
            </Text>
          ) : null}
          {!docked && !special && !(asset.kind === 'memes' && action === 'sell') ? (
            <View pointerEvents={busy ? 'none' : 'auto'}>
              <Keypad
                rowHeight={isPerpOpen ? (height < 740 ? 38 : 42) : height < 740 ? 46 : 54}
                onPress={(k) => {
                  if (!busy)
                    setAmount((v) =>
                      keypadPress(v, k, {
                        decimals:
                          asset.kind === 'memes'
                            ? 9
                            : asset.kind === 'stocks' && action === 'sell'
                              ? 6
                              : 2,
                      }),
                    );
                }}
              />
            </View>
          ) : null}
        </>
      )}
      {picker === 'venue' ? (
        <PickerSheet
          title="Venue"
          options={venueOptions}
          value={venue}
          onChange={(v) => {
            setVenue(v);
            setPrepared(undefined);
          }}
          onClose={() => setPicker(undefined)}
        />
      ) : null}
      {picker === 'slippage' ? (
        <PickerSheet
          title="Max slippage"
          options={(['50', '100', '200', '300', '500'] as const).map((v) => ({
            value: v,
            label: `${+v / 100}%`,
            detail: v === '100' ? 'Default' : undefined,
          }))}
          value={slippage as '50'}
          onChange={(v) => {
            setSlippage(v);
            setPrepared(undefined);
          }}
          onClose={() => setPicker(undefined)}
          footer={
            <View style={{ gap: space.s8, paddingTop: space.s16 }}>
              <Text variant="secondary" color={colors.ink55}>
                Custom, in basis points (100 = 1%, max 1,000)
              </Text>
              <TextInput
                accessibilityLabel="Slippage in basis points"
                value={slippage}
                onChangeText={(v) => {
                  setSlippage(v);
                  setPrepared(undefined);
                }}
                editable={!busy}
                keyboardType="number-pad"
                style={tradeInputStyle}
              />
            </View>
          }
        />
      ) : null}
      {picker === 'info' ? (
        <InfoSheet
          title="How this is estimated"
          lines={infoLines}
          onClose={() => setPicker(undefined)}
        >
          {reviewed && prepared?.signing !== 'message' ? (
            <View>
              <DetailRow
                label="Priority fee"
                value={`${prepared!.priorityFeeLamports / 1e9} SOL`}
              />
              <DetailRow label="Sender tip" value={`${prepared!.tipLamports / 1e9} SOL`} />
              {prepared?.quote?.minimumOutRaw ? (
                <DetailRow label="Minimum output (raw)" value={prepared.quote.minimumOutRaw} />
              ) : null}
            </View>
          ) : null}
        </InfoSheet>
      ) : null}
    </Frame>
  );
}

/** A venue this wallet cannot open on yet: what is left, the next step, the ready venue to use instead, and the way to set it up. */
function SetupCard({
  venue,
  setup,
  ready,
  onUseReady,
  onSetUp,
}: {
  venue: string;
  setup: VenueOnboarding;
  ready?: string;
  onUseReady: () => void;
  onSetUp: () => void;
}) {
  const next = nextStep(setup.steps);
  return (
    <SheetCard padding={space.s14} style={{ gap: space.s8 }} testID="order-venue-setup">
      <Text variant="rowPrimary">{`${venueName(venue)} needs ${stepsLeft(setup.steps)} first`}</Text>
      {next ? (
        <Text variant="secondarySm" color={colors.ink55} numberOfLines={2}>
          {`Next: ${next.title}`}
        </Text>
      ) : null}
      <View style={{ flexDirection: 'row', gap: space.s8 }}>
        {ready ? (
          <Button variant="accent" label={`Use ${venueName(ready)}`} onPress={onUseReady} style={{ flex: 1 }} />
        ) : null}
        <Button variant="secondary" label="Set it up" onPress={onSetUp} style={{ flex: 1 }} />
      </View>
    </SheetCard>
  );
}

/** How many decimals an amount takes on this side: SOL to 9, shares to 6, dollars to 2. */
function amountDecimalsFor(kind: Asset['kind'], action: Action): number {
  return kind === 'memes' ? 9 : kind === 'stocks' && action === 'sell' ? 6 : 2;
}

/**
 * Hyperliquid's side segment (LAYOUT-BLUEPRINT §6 block 2): Buy | Sell (a perp's say "Buy · Long" and "Sell · Short",
 * as Hyperliquid's do). The chosen half takes its side's colour, green to buy and red to sell (2026-11-20); the other
 * half is a plain label.
 */
function SideSegment({
  sides,
  value,
  onChange,
  disabled,
}: {
  sides: readonly [Action, Action];
  value: Action;
  onChange: (side: Action) => void;
  disabled?: boolean;
}) {
  return (
    <View
      testID="order-side"
      accessibilityRole="tablist"
      style={{ flexDirection: 'row', height: 40, borderRadius: radius.full, backgroundColor: colors.inputBg, padding: 3 }}
    >
      {sides.map((side, i) => {
        const on = side === value;
        const first = i === 0;
        const outcomeOrPerp = ['long', 'short', 'yes', 'no'].includes(side);
        const label = side === 'long' ? 'Buy · Long' : side === 'short' ? 'Sell · Short' : side.charAt(0).toUpperCase() + side.slice(1);
        return (
          <Press
            key={side}
            testID={`order-side-${side}`}
            accessibilityRole="tab"
            accessibilityLabel={label}
            accessibilityState={{ selected: on, disabled }}
            disabled={disabled || on}
            onPress={() => onChange(side)}
            style={{
              flex: 1,
              borderRadius: radius.full,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: !on ? 'transparent' : outcomeOrPerp ? colors.accent : first ? colors.up : colors.down,
            }}
          >
            <Text variant="pill" color={!on ? colors.ink55 : outcomeOrPerp ? colors.accentInk : first ? colors.upInk : colors.ink}>
              {label}
            </Text>
          </Press>
        );
      })}
    </View>
  );
}
