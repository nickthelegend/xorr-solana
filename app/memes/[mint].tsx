import React, { useEffect, useRef, useState } from 'react';
import { Linking, Modal, ScrollView, TextInput, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Buffer } from 'buffer';
import AsyncStorage from '@react-native-async-storage/async-storage';
import bs58 from 'bs58';
import { VersionedTransaction } from '@solana/web3.js';
import { useGoBack } from '@/nav/useGoBack';
import { useAsync } from '@/data/useAsync';
import { CHAIN_KEY } from '@/chain';
import { useSolanaSigner } from '@/wallet/solanaSigner';
import { memes, units, type MemeReceipt, type PreparedMeme } from '@/memes/api';
import { apiReason } from '@/data/apiError';
import { price } from '@/format';
import {
  Screen,
  HeaderBar,
  Text,
  Button,
  Pill,
  PillRow,
  HoldButton,
  SheetCard,
  ErrorState,
  LoadingRows,
  colors,
  space,
} from '@/ui';
import { type as typeScale } from '@/ui/type';
import { Sparkline } from '@/ui/charts/Sparkline';
const money = (v: number | null | undefined) => (v == null ? 'Unknown' : price(v));
export default function MemeTokenRoute() {
  const { mint } = useLocalSearchParams<{ mint: string }>();
  const signer = useSolanaSigner();
  return <MemeToken key={`${mint}:${signer.address}`} mint={mint} signer={signer} />;
}
function MemeToken({ mint, signer }: { mint: string; signer: ReturnType<typeof useSolanaSigner> }) {
  const back = useGoBack();
  const { data, error, loading, reload } = useAsync(() => memes.token(mint), [mint]);
  const pool = data?.market?.pool;
  const history = useAsync(() => (pool ? memes.chart(pool) : Promise.resolve(null)), [pool]);
  const [sol, setSol] = useState('0.1'),
    [presets, setPresets] = useState(['0.1', '0.5', '1']);
  const [slippage, setSlippage] = useState('100'),
    [prepared, setPrepared] = useState<PreparedMeme>(),
    [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(''),
    [receipt, setReceipt] = useState<MemeReceipt>(),
    [pending, setPending] = useState<string>();
  const [trackingReady, setTrackingReady] = useState(false);
  const pendingKey = `xorr:memes:pending:${signer.address ?? 'none'}`;
  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(pendingKey)
      .then((value) => {
        if (alive) {
          setPending(value ?? undefined);
          setTrackingReady(true);
        }
      })
      .catch(() => {
        if (alive)
          setProblem('Pending trade tracking is unavailable. Reopen this page before trading.');
      });
    return () => {
      alive = false;
    };
  }, [pendingKey]);
  const lock = useRef(false),
    sent = useRef(false);
  const s = data?.safety,
    m = data?.market;
  async function prepare(action: 'buy' | 'sell', percent?: 25 | 50 | 100) {
    if (lock.current || pending || !trackingReady || !signer.ready) return;
    lock.current = true;
    setBusy(true);
    setProblem('');
    setReceipt(undefined);
    try {
      if (CHAIN_KEY !== 'solana-mainnet')
        throw new Error('Switch to Solana Mainnet to trade memes.');
      const bps = Number(slippage);
      if (!/^\d+$/.test(slippage) || bps > 1000)
        throw new Error('Use slippage from 0 to 1000 basis points.');
      const r = await memes.prepare(
        action === 'buy'
          ? { mint, action, sol, slippageBps: bps }
          : { mint, action, percent: percent!, slippageBps: bps },
      );
      if (r.signWith !== signer.address)
        throw new Error('Your active wallet changed. Refresh before trading.');
      sent.current = false;
      setPrepared(r);
    } catch (e) {
      setProblem(
        apiReason(e) ?? (e instanceof Error ? e.message : 'Trade unavailable. Try again.'),
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function confirm() {
    if (!prepared || lock.current || sent.current) return;
    lock.current = true;
    setBusy(true);
    setProblem('');
    try {
      const signed = await signer.signPrepared(prepared.transaction);
      const signature = bs58.encode(
        VersionedTransaction.deserialize(Buffer.from(signed, 'base64')).signatures[0]!,
      );
      // Retain the signature before send; a lost HTTP reply must be reconciled, never rebuilt.
      await AsyncStorage.setItem(pendingKey, signature);
      sent.current = true;
      setPending(signature);
      const r = await memes.send(prepared.tradeId, signed);
      setReceipt(r);
      await AsyncStorage.removeItem(pendingKey);
      setPending(undefined);
      setPrepared(undefined);
      reload();
    } catch (e) {
      setProblem(
        apiReason(e) ?? (e instanceof Error ? e.message : 'Trade unavailable. Try again.'),
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function check() {
    if (!pending || lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      const r = await memes.status(pending);
      if (r.status === 'pending')
        setProblem('Confirmation is pending. Check this signature again before trading.');
      else {
        setProblem(
          r.status === 'failed'
            ? 'The trade failed on chain.'
            : 'Confirmed on Solana. Landing timing was unavailable for this recovered receipt.',
        );
        setReceipt(r.receipt ?? undefined);
        await AsyncStorage.removeItem(pendingKey);
        setPending(undefined);
        setPrepared(undefined);
        reload();
      }
    } catch (e) {
      setProblem(
        apiReason(e) ?? (e instanceof Error ? e.message : 'Trade unavailable. Try again.'),
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <Screen>
      <HeaderBar onBack={back} title={<Text variant="screenTitle">{m?.symbol ?? 'Token'}</Text>} />
      <ScrollView contentContainerStyle={{ gap: space.s16, paddingBottom: space.s30 }}>
        {error ? (
          <ErrorState error={error} onRetry={reload} />
        ) : loading && !data ? (
          <LoadingRows count={4} />
        ) : (
          <>
            <Text variant="secondary" color={colors.ink65}>
              {m?.name ?? mint}
            </Text>
            <Text variant="priceLg">{money(m?.priceUsd)}</Text>
            {history.data && history.data.candles.length > 1 ? (
              <View accessible accessibilityLabel="Recent pool price chart">
                <Sparkline data={history.data.candles.map((c) => c[4]!)} width={300} height={100} />
                <Text variant="secondarySm" color={colors.ink65}>
                  5-minute closes · GeckoTerminal
                </Text>
              </View>
            ) : (
              <Text variant="secondarySm" color={colors.ink65}>
                {history.error
                  ? 'Chart unavailable. Refresh to retry.'
                  : 'No chart reported for this pool.'}
              </Text>
            )}
            <Text variant="secondary">
              Mcap {money(m?.marketCapUsd)} · Liquidity {money(m?.liquidityUsd)} · Holders{' '}
              {s?.holders?.toLocaleString() ?? 'Unknown'}
            </Text>
            <SheetCard>
              <Text variant="rowPrimary">
                Safety: {s ? `${s.badge} · ${s.score}/100` : 'Unknown'}
              </Text>
              <Text variant="secondarySm" color={colors.ink65}>
                Mint authority: {s ? (s.mintAuthority ? 'Active' : 'Revoked') : 'Unknown'} · Freeze
                authority: {s ? (s.freezeAuthority ? 'Active' : 'Revoked') : 'Unknown'}
              </Text>
              <Text variant="secondarySm" color={colors.ink65}>
                Top 10 token accounts:{' '}
                {s?.top10AccountPct == null
                  ? 'Unknown'
                  : `${s.top10AccountPct.toLocaleString(undefined, { maximumFractionDigits: 1 })}%`}{' '}
                (includes pool vaults)
              </Text>
              <Text variant="secondarySm" color={colors.ink65}>
                LP: {s?.lpStatus ?? 'Unknown'} · RugCheck risk:{' '}
                {s?.rugcheck?.normalizedRisk ?? 'Unknown'}
              </Text>
              <Text variant="secondarySm" color={colors.ink65}>
                {s?.warning ?? 'Safety evidence is unavailable. No score guarantees safety.'}
              </Text>
            </SheetCard>
            {data?.unavailable.length ? (
              <Text variant="secondarySm" color={colors.warn}>
                Unavailable: {data.unavailable.join(', ')}
              </Text>
            ) : null}
            <PillRow>
              {presets.map((v, i) => (
                <Pill key={i} label={`${v} SOL`} selected={v === sol} onPress={() => setSol(v)} />
              ))}
            </PillRow>
            <TextInput
              accessibilityLabel="Buy amount in SOL"
              value={sol}
              onChangeText={setSol}
              keyboardType="decimal-pad"
              style={{
                ...typeScale.rowPrimary,
                color: colors.ink,
                backgroundColor: colors.inputBg,
                padding: space.s12,
              }}
            />
            <Button
              label="Review buy"
              disabled={!signer.ready || !trackingReady || busy || !!pending || !!error}
              loading={busy && !prepared}
              onPress={() => prepare('buy')}
            />
            <PillRow>
              {([25, 50, 100] as const).map((p) => (
                <Pill
                  key={p}
                  label={`Sell ${p}%`}
                  onPress={() => {
                    void prepare('sell', p);
                  }}
                />
              ))}
            </PillRow>
            <Text variant="secondarySm" color={colors.ink65}>
              Sells use your spendable associated token account. Each trade needs your wallet
              signature.
            </Text>
            <Button
              variant="ghost"
              label="Save amount as first preset"
              disabled={!/^\d+(\.\d{1,9})?$/.test(sol) || Number(sol) <= 0}
              onPress={() => setPresets((p) => [sol, ...p.slice(1)])}
            />
            <Text variant="secondarySm" color={colors.ink65}>
              Slippage in basis points (100 = 1%, maximum 1000)
            </Text>
            <TextInput
              accessibilityLabel="Slippage in basis points"
              value={slippage}
              onChangeText={setSlippage}
              keyboardType="number-pad"
              style={{
                ...typeScale.rowPrimary,
                color: colors.ink,
                backgroundColor: colors.inputBg,
                padding: space.s12,
              }}
            />
            <Text variant="secondarySm" color={colors.ink65} selectable>
              {mint}
            </Text>
            <Button
              variant="ghost"
              label="Refresh token and chart"
              onPress={() => {
                reload();
                history.reload();
              }}
            />
          </>
        )}
        {problem ? (
          <Text accessibilityRole="alert" variant="secondary" color={colors.warn}>
            {problem}
          </Text>
        ) : null}
        {receipt ? (
          <SheetCard>
            <Text variant="rowPrimary">Confirmed · {receipt.timeToLandedMs} ms to land</Text>
            <Text variant="secondarySm">
              XORR: {receipt.fee.display} · Network priority: {receipt.priorityFeeLamports} lamports
              · Tip: {receipt.tipLamports} lamports · {receipt.transport}
            </Text>
            <Button
              variant="ghost"
              label="View transaction"
              onPress={() => Linking.openURL(`https://solscan.io/tx/${receipt.signature}`)}
            />
          </SheetCard>
        ) : null}
        {pending ? (
          <>
            <Text variant="secondarySm" selectable>
              {pending}
            </Text>
            <Button label="Check confirmation" loading={busy} onPress={check} />
            <Button
              variant="ghost"
              label="View pending transaction"
              onPress={() => Linking.openURL(`https://solscan.io/tx/${pending}`)}
            />
          </>
        ) : null}
      </ScrollView>
      <Modal
        visible={!!prepared && !pending}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (!busy) setPrepared(undefined);
        }}
      >
        <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: colors.bg }}>
          <SheetCard>
            <ScrollView contentContainerStyle={{ gap: space.s16 }}>
              <Text variant="screenTitle">Review {prepared?.action}</Text>
              {prepared ? (
                <>
                  <Text variant="secondary">
                    Spend up to {units(prepared.quote.inAmount, prepared.inputDecimals)}{' '}
                    {prepared.action === 'buy' ? 'SOL' : (m?.symbol ?? 'tokens')}
                  </Text>
                  <Text variant="secondary">
                    Receive at least {units(prepared.quote.minimumOutRaw, prepared.outputDecimals)}{' '}
                    {prepared.action === 'buy' ? (m?.symbol ?? 'tokens') : 'SOL'}
                  </Text>
                  <Text variant="secondary">
                    XORR: {prepared.fee.display} · {prepared.venue}
                  </Text>
                  <Text variant="secondarySm" color={colors.ink65}>
                    {prepared.quote.venueFees}. Slippage {prepared.slippageBps / 100}%. Priority{' '}
                    {prepared.priorityFeeLamports} lamports + tip {prepared.tipLamports} lamports.
                    Base network fee and account rent are additional.
                  </Text>
                  <Text variant="secondarySm" color={colors.warn}>
                    Safety: {s?.badge ?? 'Unknown'}. You can lose the full amount.
                  </Text>
                </>
              ) : null}
              {problem ? (
                <Text variant="secondary" color={colors.warn}>
                  {problem}
                </Text>
              ) : null}
              <HoldButton
                label="Hold to sign trade"
                accessibilityHint="Hold to open your wallet and sign this trade"
                onCommit={confirm}
                loading={busy}
                disabled={!signer.ready}
              />
              <Button
                variant="ghost"
                label="Cancel"
                disabled={busy}
                onPress={() => setPrepared(undefined)}
              />
            </ScrollView>
          </SheetCard>
        </View>
      </Modal>
    </Screen>
  );
}
