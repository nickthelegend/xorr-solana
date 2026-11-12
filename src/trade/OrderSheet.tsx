import React, { useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  ScrollView,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Buffer } from 'buffer';
import bs58 from 'bs58';
import { VersionedTransaction } from '@solana/web3.js';
import { CHAIN_KEY } from '@/chain';
import { useSolanaSigner } from '@/wallet/solanaSigner';
import { api, apiReason } from '@/data/api';
import { useAsync } from '@/data/useAsync';
import { useDebounced } from '@/data/useDebounced';
import { keypadPress } from '@/state/derived';
import {
  Button,
  ErrorState,
  HoldButton,
  Keypad,
  Pill,
  PillRow,
  SheetCard,
  Text,
  colors,
  alpha,
  space,
  price,
  border,
  radius,
  typeScale,
  useReducedMotion,
} from '@/ui';
import {
  amountUnit,
  orderFor,
  reviewKey,
  usableReview,
  venueName,
  type Action,
  type Asset,
} from './model';
import { tradeApi, type Comparison, type Prepared, type Receipt, type MessageResult } from './api';
import { useMemePreferences } from './storage';
import { LeverageSlider } from './LeverageSlider';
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
  accepted = false,
  onClose,
  onDone,
}: {
  asset: Asset;
  action: Action;
  initialAmount?: string;
  initialPercent?: 25 | 50 | 100;
  accepted?: boolean;
  onClose: () => void;
  onDone?: () => void;
}) {
  const signer = useSolanaSigner();
  return (
    <SheetSession
      key={`${signer.address}:${asset.kind}:${asset.market}:${action}`}
      {...{ asset, action, initialAmount, initialPercent, accepted, onClose, onDone, signer }}
    />
  );
}
function SheetSession({
  asset: original,
  action,
  initialAmount,
  initialPercent,
  accepted,
  onClose,
  onDone,
  signer,
}: {
  asset: Asset;
  action: Action;
  initialAmount?: string;
  initialPercent?: 25 | 50 | 100;
  accepted: boolean;
  onClose: () => void;
  onDone?: () => void;
  signer: ReturnType<typeof useSolanaSigner>;
}) {
  const reduced = useReducedMotion();
  const insets = useSafeAreaInsets();
  const [venue, setVenue] = useState(original.venue),
    asset = { ...original, venue };
  const [amount, setAmount] = useState(initialAmount ?? (asset.kind === 'memes' ? '0.1' : '25'));
  const [percent, setPercent] = useState<25 | 50 | 100>(initialPercent ?? 100),
    [leverage, setLeverage] = useState(Math.min(2, original.maxLeverage ?? 10));
  const [slippage, setSlippage] = useState('100'),
    [details, setDetails] = useState(action === 'tpsl');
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
  const special = ['claim', 'close', 'tpsl'].includes(action);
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
      `/perps/quote?${new URLSearchParams({ market: asset.market, side: action, usd: amount, leverage: String(leverage) })}`,
    );
  }, [isPerpOpen, asset.market, action, amount, leverage, valid, waitingForQuote]);
  const onboarding = useAsync(
    () =>
      asset.kind === 'perps' && venue === 'phoenix' && signer.address
        ? api.get<{
            state: string;
            canOpen: boolean;
            onboardingUrl: string;
            nextStep: string | null;
          }>(
            `/perps/phoenix/onboarding?${new URLSearchParams({ owner: signer.address, ...(asset.traderPdaIndex == null ? {} : { traderPdaIndex: String(asset.traderPdaIndex) }), ...(asset.subaccountIndex == null ? {} : { subaccountIndex: String(asset.subaccountIndex) }) })}`,
          )
        : Promise.resolve(null),
    [venue, signer.address, asset.kind, asset.traderPdaIndex, asset.subaccountIndex],
  );
  const quote = !comparison.loading
    ? comparison.data?.alternatives.find((v) => v.venue === venue)?.quote
    : undefined;
  const liquidationPrice = reviewed ? prepared?.quote?.liquidationPrice : quote?.liquidationPrice;
  const blockedOnboarding =
    isPerpOpen &&
    venue === 'phoenix' &&
    (onboarding.loading || !!onboarding.error || onboarding.data?.canOpen !== true);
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
      if (CHAIN_KEY !== 'solana-mainnet') throw new Error('Switch to Solana Mainnet to trade.');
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
      if (alive.current) setProblem(reason(e));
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
        onDone?.();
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

      const result = await tradeApi.status(pending);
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
        onDone?.();
      }
    } catch (e) {
      setProblem(reason(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const title =
    action === 'tpsl'
      ? 'Set TP / SL'
      : action === 'close'
        ? 'Close position'
        : action === 'claim'
          ? 'Claim winnings'
          : action.charAt(0).toUpperCase() + action.slice(1);
  return (
    <Modal
      visible
      transparent
      animationType={reduced ? 'none' : 'slide'}
      onRequestClose={() => {
        if (!busy) onClose();
      }}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: alpha(colors.bg, 0.72) }}
      >
        <SheetCard
          style={{
            maxHeight: '94%',
            width: '100%',
            maxWidth: 480,
            alignSelf: 'center',
            paddingBottom: Math.max(insets.bottom, space.s18),
          }}
        >
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: space.s12,
            }}
          >
            <Text variant="sheetTitle" style={{ flex: 1 }}>
              {title}
            </Text>
            <Button label="Close" variant="ghost" disabled={busy} onPress={onClose} />
          </View>
          <ScrollView
            style={{ flexShrink: 1, minHeight: 0 }}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            contentContainerStyle={{
              gap: space.s12,
              paddingTop: space.s12,
              paddingBottom: space.s16,
            }}
          >
            <Text variant="cardTitle" selectable>
              {asset.name}
            </Text>
            {!special && asset.kind === 'memes' && action === 'sell' ? (
              <PillRow>
                {([25, 50, 100] as const).map((v) => (
                  <Pill
                    style={{ height: space.s44, minWidth: space.s44 }}
                    key={v}
                    label={`${v}%`}
                    selected={percent === v}
                    disabled={busy}
                    onPress={() => setPercent(v)}
                  />
                ))}
              </PillRow>
            ) : !special ? (
              <>
                <Text variant="screenTitle" align="center">
                  {amount}
                </Text>
                <Text variant="secondary" align="center">
                  {amountUnit(asset, action)}
                </Text>
                <PillRow>
                  {(asset.kind === 'memes'
                    ? prefs.presets
                    : asset.kind === 'stocks' && action === 'sell'
                      ? ['1', '5', '10']
                      : ['25', '50', '100']
                  ).map((v, i) => (
                    <Pill
                      style={{ height: space.s44, minWidth: space.s44 }}
                      key={i}
                      label={v}
                      disabled={busy}
                      onPress={() => setAmount(v)}
                    />
                  ))}
                  {asset.kind === 'memes' ? (
                    <Pill
                      style={{ height: space.s44, minWidth: space.s44 }}
                      label="Edit"
                      disabled={busy || !prefs.ready}
                      onPress={() => {
                        setEditing(!editing);
                        setDraft([...prefs.presets]);
                      }}
                    />
                  ) : null}
                </PillRow>
                {editing ? (
                  <>
                    <View style={{ gap: space.s8 }}>
                      {(draft ?? prefs.presets).map((v, i) => (
                        <TextInput
                          key={i}
                          accessibilityLabel={`SOL preset ${i + 1}`}
                          keyboardType="decimal-pad"
                          style={tradeInputStyle}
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
                      label="Save SOL presets"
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
                  </>
                ) : null}
                <View pointerEvents={busy ? 'none' : 'auto'}>
                  <Keypad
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
              </>
            ) : (
              <Text variant="secondary">
                {action === 'close'
                  ? 'Close the entire selected position.'
                  : action === 'claim'
                    ? 'Claim the settled winning position into your wallet.'
                    : 'Applies to the existing position; review and sign separately.'}
              </Text>
            )}
            {prefs.error && asset.kind === 'memes' ? <ErrorState error={prefs.error} /> : null}
            {isPerpOpen ? (
              <>
                <View pointerEvents={busy ? 'none' : 'auto'}>
                  <LeverageSlider
                    value={leverage}
                    max={Math.min(100, asset.maxLeverage ?? 10)}
                    onChange={setLeverage}
                    disabled={busy}
                  />
                </View>
                <OrderSummary
                  title="Est. liquidation"
                  value={
                    liquidationPrice == null
                      ? comparison.loading
                        ? 'Reading…'
                        : 'Unavailable'
                      : price(liquidationPrice)
                  }
                />
                {quote && 'collateralNote' in quote && quote.collateralNote ? (
                  <Text variant="secondarySm">{String(quote.collateralNote)}</Text>
                ) : null}
                {quote?.liquidationBasis ? (
                  <Text variant="secondarySm" color={colors.ink55}>
                    {quote.liquidationBasis}
                  </Text>
                ) : null}
                {comparison.error ? (
                  <ErrorState error={comparison.error} onRetry={comparison.reload} />
                ) : null}
                {!comparison.loading && comparison.data ? (
                  <>
                    <Text variant="secondary">
                      {comparison.data.best
                        ? `Best at this size: ${venueName(comparison.data.best.venue)}`
                        : 'No live venue quote for this size.'}
                    </Text>
                    <PillRow>
                      {comparison.data.alternatives.map((v) => (
                        <Pill
                          style={{ height: space.s44, minWidth: space.s44 }}
                          key={v.venue}
                          label={`${venueName(v.venue)}${v.ok ? '' : ' · unavailable'}`}
                          selected={venue === v.venue}
                          disabled={busy}
                          onPress={() => {
                            setVenue(v.venue);
                            setPrepared(undefined);
                          }}
                        />
                      ))}
                    </PillRow>
                  </>
                ) : null}
              </>
            ) : null}
            {asset.kind === 'perps' && venue === 'phoenix' ? (
              <>
                {onboarding.error ? (
                  <ErrorState error={onboarding.error} onRetry={onboarding.reload} />
                ) : null}
                <Text variant="secondary">
                  Phoenix account:{' '}
                  {onboarding.loading
                    ? 'Checking…'
                    : (onboarding.data?.state.replaceAll('_', ' ') ?? 'Unavailable')}
                </Text>
                {onboarding.data && !onboarding.data.canOpen ? (
                  <>
                    <Text variant="secondarySm">{onboarding.data.nextStep}</Text>
                    <Button
                      variant="ghost"
                      label="Set up Phoenix account"
                      onPress={() => {
                        void Linking.openURL(onboarding.data!.onboardingUrl);
                      }}
                    />
                  </>
                ) : null}
              </>
            ) : null}
            <OrderSummary
              title="XORR fee"
              value={reviewed ? prepared!.fee.display : 'Available after review'}
            />
            <OrderSummary title="Venue" value={venueName(reviewed ? prepared!.venue : venue)} />
            {reviewed && prepared?.message ? (
              <Text variant="secondarySm">{prepared.message}</Text>
            ) : null}
            {reviewed && prepared?.quote ? (
              <>
                <OrderSummary
                  title="Venue fee"
                  value={
                    (prepared.quote.fee ?? prepared.quote.openFeeUsd) != null
                      ? `${prepared.quote.fee ?? prepared.quote.openFeeUsd} ${asset.kind === 'perps' ? 'USD' : 'USDC'}`
                      : prepared.quote.feeRaw != null
                        ? `${Number(prepared.quote.feeRaw) / 1e6} ${asset.kind === 'perps' ? 'USD' : 'USDC'}`
                        : (prepared.quote.venueFees ??
                          prepared.quote.order?.estimatedTotalFeeUsd ??
                          'Included in quote; not itemized')
                  }
                />
              </>
            ) : null}
            <Button
              label={details ? 'Hide details' : 'Details'}
              variant="ghost"
              onPress={() => setDetails(!details)}
            />
            {details ? (
              <>
                <Text variant="secondary">Slippage · basis points (100 = 1%)</Text>
                <TextInput
                  accessibilityLabel="Slippage in basis points"
                  value={slippage}
                  onChangeText={setSlippage}
                  editable={!busy}
                  keyboardType="number-pad"
                  style={tradeInputStyle}
                />
                {asset.kind === 'perps' ? (
                  <>
                    <Text variant="secondarySm">
                      {action === 'tpsl'
                        ? 'Trigger prices in USD'
                        : 'TP / SL is set on an open position from Positions → Manage TP / SL. It is a separate wallet-signed transaction.'}
                    </Text>
                    {action === 'tpsl' ? (
                      <>
                        <TextInput
                          accessibilityLabel="Take profit price"
                          placeholder="Take profit"
                          placeholderTextColor={colors.ink55}
                          style={tradeInputStyle}
                          value={tp}
                          onChangeText={setTp}
                          editable={!busy}
                          keyboardType="decimal-pad"
                        />
                        <TextInput
                          accessibilityLabel="Stop loss price"
                          placeholder="Stop loss"
                          placeholderTextColor={colors.ink55}
                          style={tradeInputStyle}
                          value={sl}
                          onChangeText={setSl}
                          editable={!busy}
                          keyboardType="decimal-pad"
                        />
                      </>
                    ) : null}
                    <Text variant="secondarySm">
                      {comparison.data?.basis ??
                        'Liquidation estimates exclude future funding and account changes.'}
                    </Text>
                    {venue === 'phoenix' ? (
                      <Text variant="secondarySm">
                        USD is a sizing budget. Phoenix orders do not deposit collateral; leverage
                        is account-wide.
                      </Text>
                    ) : null}
                  </>
                ) : null}
                {reviewed && prepared?.signing !== 'message' ? (
                  <>
                    {prepared?.quote?.minimumOutRaw ? (
                      <OrderSummary
                        title="Minimum output (raw units)"
                        value={prepared.quote.minimumOutRaw}
                      />
                    ) : null}
                    <OrderSummary
                      title="Priority fee"
                      value={`${prepared!.priorityFeeLamports / 1e9} SOL`}
                    />
                    <OrderSummary title="Sender tip" value={`${prepared!.tipLamports / 1e9} SOL`} />
                    <Text variant="secondarySm">
                      Network base fee and account rent are additional. Review your wallet’s
                      transaction preview.
                    </Text>
                  </>
                ) : null}
              </>
            ) : null}
            {asset.kind === 'predict' && venue === 'jupiter' && !special ? (
              <Text variant="secondarySm">Jupiter orders: 5–250 USDC.</Text>
            ) : null}
            {!signer.ready ? (
              <Text variant="secondary">Connect a Solana wallet to review and sign.</Text>
            ) : null}
            {validationProblem ? (
              <Text accessibilityLiveRegion="polite" variant="secondary">
                {validationProblem}
              </Text>
            ) : null}
            {problem ? (
              <Text accessibilityRole="alert" variant="secondary">
                {problem}
              </Text>
            ) : null}
            {messageResult ? (
              <View style={{ gap: space.s8 }}>
                <Text variant="secondary">{messageResult.message}</Text>
                <Text variant="secondarySm">
                  {venueName(messageResult.venue)} ·{' '}
                  {messageResult.orderId ?? messageResult.clientOrderId}
                </Text>
                <OrderSummary title="XORR fee" value={messageResult.fee?.display ?? '0% fee'} />
              </View>
            ) : null}
            {pending ? (
              <>
                <Text variant="secondary">
                  {pending.startsWith('message:')
                    ? 'Venue submission needs review'
                    : `Pending on Solana · ${pending}`}
                </Text>
                <Button
                  label={pending.startsWith('message:') ? 'Check submission' : 'Check confirmation'}
                  loading={busy}
                  onPress={check}
                />
              </>
            ) : receipt ? (
              <>
                <Text variant="cardTitle">Confirmed on Solana</Text>
                <OrderSummary title="XORR fee" value={receipt.fee.display} />
                <OrderSummary title="Time to landed" value={`${receipt.timeToLandedMs} ms`} />
                <Button
                  variant="ghost"
                  label="View transaction"
                  onPress={() => {
                    void Linking.openURL(`https://solscan.io/tx/${receipt.signature}`);
                  }}
                />
              </>
            ) : reviewed ? (
              <HoldButton
                key={key}
                label="Hold to confirm"
                accessibilityHint="Hold to review this transaction in your wallet and sign"
                loading={busy}
                disabled={disabled}
                onCommit={confirm}
                style={{ backgroundColor: colors.control }}
              />
            ) : (
              <Button
                label={prepared ? 'Review fresh order' : 'Review order'}
                disabled={disabled || !valid || blockedOnboarding}
                loading={busy}
                onPress={review}
              />
            )}
            {prepared && !reviewed ? (
              <Text variant="secondarySm">
                The order changed or the review expired. Review a fresh order before signing.
              </Text>
            ) : null}
          </ScrollView>
        </SheetCard>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** Fee notices and raw amounts must wrap rather than displace their label at 375 px. */
function OrderSummary({ title, value }: { title: string; value: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', gap: space.s12, paddingVertical: space.s8 }}>
      <Text variant="secondary" style={{ flex: 1, minWidth: 0 }}>
        {title}
      </Text>
      <Text
        variant="rowPrimary"
        figure="own"
        selectable
        align="right"
        style={{ flex: 1, minWidth: 0 }}
      >
        {value}
      </Text>
    </View>
  );
}
