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
import { memes, units, type MemeReceipt, type PreparedMeme, type TokenPage } from '@/memes/api';
import { apiReason } from '@/data/apiError';
import { plainText, shortAddress, tinyPrice } from '@/format';
import { MemeArt } from '@/home/HomeLists';
import { PriceChart } from '@/trade/PriceChart';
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
  Panel,
  PanelIcon,
  PanelRow,
  Price,
  StatPair,
  StatPanel,
  colors,
  compactMoney,
  radius,
  size,
  space,
} from '@/ui';
import { type as typeScale } from '@/ui/type';
export default function MemeTokenRoute() {
  // `image`: a caller that already has the token's art may pass it; the token read itself carries none.
  const { mint, image } = useLocalSearchParams<{ mint: string; image?: string }>();
  const signer = useSolanaSigner();
  return <MemeToken key={`${mint}:${signer.address}`} mint={mint} image={image} signer={signer} />;
}
function MemeToken({
  mint,
  image,
  signer,
}: {
  mint: string;
  image?: string;
  signer: ReturnType<typeof useSolanaSigner>;
}) {
  const back = useGoBack();
  const { data, error, loading, reload } = useAsync(() => memes.token(mint), [mint]);
  const pool = data?.market?.pool;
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
  /*
   * Sanctum's detail layout (2026-11-19): identity in the header, the price and the pool chart, market cap and
   * liquidity as two stat cards, the safety reads as one grey card of rows with a status mark each, then the trade
   * card. Every figure and every trade step is the same as before; only the layout changed.
   */
  const capLabel = m?.marketCapUsd != null ? 'Market cap' : m?.fdvUsd != null ? 'FDV' : 'Market cap';
  const capValue = m?.marketCapUsd ?? m?.fdvUsd ?? null;
  return (
    <Screen>
      <HeaderBar
        onBack={back}
        title={
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s10, flex: 1, minWidth: 0 }}>
            <MemeArt uri={image ?? null} name={m?.name ?? m?.symbol} size={36} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text variant="rowTitle" numberOfLines={1}>
                {m ? plainText(m.name) : 'Token'}
              </Text>
              <Text variant="meta" numberOfLines={1}>
                {m?.symbol ?? shortAddress(mint)}
              </Text>
            </View>
          </View>
        }
      />
      <ScrollView contentContainerStyle={{ gap: space.s16, paddingTop: space.s8, paddingBottom: space.s30 }}>
        {error ? (
          <ErrorState error={error} onRetry={reload} />
        ) : loading && !data ? (
          <LoadingRows count={4} />
        ) : (
          <>
            <View style={{ gap: space.s2 }}>
              <Price variant="displayM" figure="market" numberOfLines={1} adjustsFontSizeToFit>
                {m?.priceUsd != null ? tinyPrice(m.priceUsd) : '—'}
              </Price>
              <Text variant="meta">{s?.holders != null ? `${s.holders.toLocaleString('en-US')} holders` : 'Pool price'}</Text>
            </View>
            {pool ? (
              <PriceChart kind="memes" symbol={pool} height={220} bleed caption={'Pool trades · GeckoTerminal'} />
            ) : (
              <Text variant="meta">No pool reported for this token.</Text>
            )}
            <StatPair>
              <StatPanel
                label={capLabel}
                value={capValue != null ? compactMoney(capValue) : 'Unknown'}
                caption={m?.marketCapUsd == null && m?.fdvUsd != null ? 'No market cap reported' : 'Price × supply'}
              />
              <StatPanel
                label="Liquidity"
                value={m?.liquidityUsd != null ? compactMoney(m.liquidityUsd) : 'Unknown'}
                caption="In the pool"
              />
            </StatPair>
            <SafetyPanel safety={s ?? null} />
            {data?.unavailable.length ? (
              <Text variant="meta" color={colors.warn}>
                Unavailable: {data.unavailable.join(', ')}
              </Text>
            ) : null}
            <Panel title="Trade" sub="Each trade needs your wallet signature">
              <View style={{ gap: space.s12, paddingTop: space.s4 }}>
                <PillRow>
                  {presets.map((v, i) => (
                    <Pill key={i} label={`${v} SOL`} selected={v === sol} onPress={() => setSol(v)} />
                  ))}
                </PillRow>
                <View style={inputBox}>
                  <TextInput
                    accessibilityLabel="Buy amount in SOL"
                    value={sol}
                    onChangeText={setSol}
                    keyboardType="decimal-pad"
                    style={inputText}
                  />
                  <Text variant="meta">SOL</Text>
                </View>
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
                <Text variant="meta">Sells use your spendable associated token account.</Text>
              </View>
            </Panel>
            <Panel title="Settings">
              <View style={{ gap: space.s10, paddingTop: space.s4 }}>
                <PanelRow
                  label="Save amount as first preset"
                  value={`${sol} SOL`}
                  onPress={
                    !/^\d+(\.\d{1,9})?$/.test(sol) || Number(sol) <= 0
                      ? undefined
                      : () => setPresets((p) => [sol, ...p.slice(1)])
                  }
                />
                <View style={{ gap: space.s6 }}>
                  <Text variant="meta">Slippage in basis points (100 = 1%, maximum 1000)</Text>
                  <View style={inputBox}>
                    <TextInput
                      accessibilityLabel="Slippage in basis points"
                      value={slippage}
                      onChangeText={setSlippage}
                      keyboardType="number-pad"
                      style={inputText}
                    />
                    <Text variant="meta">bps</Text>
                  </View>
                </View>
                <PanelRow
                  label="Refresh token"
                  value=""
                  onPress={() => {
                    reload();
                  }}
                />
              </View>
            </Panel>
            <Text variant="label" color={colors.ink40} selectable>
              {mint}
            </Text>
          </>
        )}
        {problem ? (
          <Text accessibilityRole="alert" variant="body" color={colors.warn}>
            {problem}
          </Text>
        ) : null}
        {receipt ? (
          <Panel title="Confirmed" sub={`${receipt.timeToLandedMs} ms to land`} mark={<PanelIcon name="check" tone="up" />}>
            <PanelRow label="XORR" value={receipt.fee.display} />
            <PanelRow label="Network priority" value={`${receipt.priorityFeeLamports} lamports`} />
            <PanelRow label="Tip" value={`${receipt.tipLamports} lamports`} />
            <PanelRow label="Sent through" value={receipt.transport} />
            <PanelRow
              label="Transaction"
              value="Solscan"
              onPress={() => Linking.openURL(`https://solscan.io/tx/${receipt.signature}`)}
            />
          </Panel>
        ) : null}
        {pending ? (
          <Panel title="Waiting for confirmation" sub="Check before trading again" mark={<PanelIcon name="history" />}>
            <View style={{ gap: space.s10, paddingTop: space.s4 }}>
              <Text variant="meta" selectable>
                {pending}
              </Text>
              <Button label="Check confirmation" loading={busy} onPress={check} />
              <PanelRow
                label="Pending transaction"
                value="Solscan"
                onPress={() => Linking.openURL(`https://solscan.io/tx/${pending}`)}
              />
            </View>
          </Panel>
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
              <Text variant="title">{prepared?.action === 'sell' ? 'Review sell' : 'Review buy'}</Text>
              {prepared ? (
                <>
                  <Panel>
                    <PanelRow
                      label="Spend up to"
                      value={`${units(prepared.quote.inAmount, prepared.inputDecimals)} ${prepared.action === 'buy' ? 'SOL' : (m?.symbol ?? 'tokens')}`}
                    />
                    <PanelRow
                      label="Receive at least"
                      value={`${units(prepared.quote.minimumOutRaw, prepared.outputDecimals)} ${prepared.action === 'buy' ? (m?.symbol ?? 'tokens') : 'SOL'}`}
                    />
                    <PanelRow label="XORR" value={prepared.fee.display} />
                    <PanelRow label="Route" value={prepared.venue} />
                    <PanelRow label="Slippage" value={`${prepared.slippageBps / 100}%`} />
                  </Panel>
                  <Text variant="meta">
                    {prepared.quote.venueFees}. Priority {prepared.priorityFeeLamports} lamports + tip{' '}
                    {prepared.tipLamports} lamports. Base network fee and account rent are additional.
                  </Text>
                  <Text variant="meta" color={colors.warn}>
                    Safety: {s?.badge ?? 'Unknown'}. You can lose the full amount.
                  </Text>
                </>
              ) : null}
              {problem ? (
                <Text variant="body" color={colors.warn}>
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

const inputBox = {
  height: size.rowSm,
  borderRadius: radius.tile,
  backgroundColor: colors.control,
  paddingHorizontal: space.s14,
  flexDirection: 'row' as const,
  alignItems: 'center' as const,
  gap: space.s8,
};
const inputText = { ...typeScale.rowTitle, color: colors.ink, flex: 1, padding: 0 };

/**
 * The safety reads as rows. Each status mark follows the server's own scoring (server/src/venues/memes/safety.ts):
 * an active mint or freeze authority costs points, top-10 concentration over 50% costs most and over 25% some, and an
 * LP below 95% locked costs points. RugCheck's risk is shown as reported, without a mark of ours.
 */
function SafetyPanel({ safety: s }: { safety: NonNullable<TokenPage['safety']> | null }) {
  const authority = (v: string | null | undefined) =>
    s ? { value: v ? 'Active' : 'Revoked', status: (v ? 'bad' : 'ok') as 'bad' | 'ok' } : { value: 'Unknown' };
  const top = s?.top10AccountPct;
  return (
    <View style={{ gap: space.s8 }}>
      <Panel
        title="Safety"
        sub={s ? `${s.badge} · ${s.score}/100` : 'Unknown'}
        mark={<PanelIcon name="shield" />}
      >
        <PanelRow label="Mint authority" {...authority(s?.mintAuthority)} />
        <PanelRow label="Freeze authority" {...authority(s?.freezeAuthority)} />
        {/* Token accounts, pool vaults included: not distinct holders (the server's concentrationBasis). */}
        <PanelRow
          label="Top 10 accounts"
          value={top == null ? 'Unknown' : `${top.toLocaleString('en-US', { maximumFractionDigits: 1 })}% incl. pools`}
          status={top == null ? undefined : top > 50 ? 'bad' : top > 25 ? 'warn' : 'ok'}
        />
        <PanelRow
          label="Liquidity lock"
          value={s?.lpStatus ?? 'Unknown'}
          status={s?.lpStatus === 'Reported locked' ? 'ok' : s?.lpStatus === 'Unlocked or partly locked' ? 'warn' : undefined}
        />
        <PanelRow
          label="RugCheck risk"
          value={s?.rugcheck?.normalizedRisk != null ? `${s.rugcheck.normalizedRisk}` : 'Unknown'}
        />
      </Panel>
      <Text variant="label" color={colors.ink40}>
        {s?.warning ?? 'Safety evidence is unavailable. No score guarantees safety.'}
      </Text>
    </View>
  );
}
