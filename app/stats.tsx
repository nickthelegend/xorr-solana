/**
 * Public proof, in XORR's existing black/Inter/row vocabulary. Read mode.
 * First viewport: title, network selector, observed state and plain metric rows.
 * Refresh is the primary action. Incomplete history never becomes a headline total.
 * No wallet, illustrative activity, animation or replacement design system.
 */
import React, { useState } from 'react';
import { Linking, ScrollView, View } from 'react-native';
import { useLocalSearchParams, router } from 'expo-router';
import {
  Button,
  HeaderBar,
  InlineError,
  NavGroup,
  NavRow,
  NoticeCard,
  Screen,
  Segmented,
  StatGrid,
  Text,
  colors,
  radius,
  space,
} from '@/ui';
import { useGoBack } from '@/nav/useGoBack';
import {
  collateralAmount,
  explorerUrl,
  statsCluster,
  statsUrl,
} from '@/data/pmammStats';
import { usePublicStats } from '@/data/usePublicStats';
import { useDesktop } from '@/desktop/useDesktop';
import { WebStats } from '@/web/predict/WebStats';

/** One link out to the chain, as a row: the explorer is where these numbers are checked, so it gets a row's weight. */
function EvidenceLink({ label, url, detail, last }: { label: string; url: string; detail?: string; last?: boolean }) {
  const [error, setError] = useState(false);
  return (
    <NavRow
      icon="external"
      title={label}
      detail={error ? 'Could not open this link. Try again.' : detail}
      last={last}
      onPress={() => {
        setError(false);
        void Linking.openURL(url).catch(() => setError(true));
      }}
    />
  );
}

/** The server's blocked reason, in the app's words: who has to act is the owner, not a named person. */
function setupSentence(text: string | undefined | null): string | undefined {
  if (!text) return undefined;
  return /creator wallet/i.test(text)
    ? 'Mainnet market creation waits on a funded creator wallet and the owner’s approval (XORR_MARKETS_MAINNET_CREATOR).'
    : text;
}
/** A desktop window gets the public numbers as a page in the desktop app's parts (`src/web/predict`). */
export default function StatsRoute() {
  return useDesktop() ? <WebStats /> : <StatsPage />;
}

function StatsPage() {
  const params = useLocalSearchParams<{ cluster?: string }>();
  const cluster = statsCluster(params.cluster);
  const { current, loading, refresh: reread } = usePublicStats(cluster);
  const data = current?.data;
  const testnet = cluster === 'devnet';
  const units = testnet ? 'test mUSDC' : 'USDC';
  const complete = data?.complete === true;
  const back = useGoBack('/trade?kind=predict');
  return (
    <Screen
      testID="public-pmamm-stats"
      style={{ width: '100%', maxWidth: 760, alignSelf: 'center' }}
    >
      <HeaderBar
        onBack={back}
        title={<Text variant="screenTitle">Market activity</Text>}
      />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ gap: space.s18, paddingTop: space.s8, paddingBottom: space.s30 }}
      >
        <Text variant="body" color={colors.ink55}>
          Public on-chain activity for XORR’s pm-AMM markets, read from Solana and nothing else.
        </Text>
        <Segmented
          options={[
            { value: 'mainnet-beta', label: 'Mainnet' },
            { value: 'devnet', label: 'Devnet preview' },
          ]}
          value={cluster}
          onChange={(network) => router.setParams({ cluster: network })}
        />
        <NoticeCard
          tone={testnet ? 'info' : 'setup'}
          title={testnet ? 'Devnet test activity' : 'Mainnet activity only'}
          body={
            testnet
              ? 'Test tokens have no monetary value and do not count as mainnet traction.'
              : 'Market creation on mainnet is not live yet: it waits on a funded creator wallet.'
          }
        />
        <View accessibilityLiveRegion="polite" style={{ gap: space.s12 }}>
          {loading || !current ? (
            <StatGrid
              items={[
                { label: 'Verified markets', value: '…' },
                { label: 'Trader wallets', value: '…' },
                { label: 'Trades', value: '…' },
                { label: `Volume · ${units}`, value: '…' },
              ]}
            />
          ) : current.error ? (
            /creator wallet/i.test(current.error) ? (
              // Not a failed read: mainnet has nothing to read until the creator exists, and retrying will not change that.
              <Text variant="secondary" color={colors.ink55}>
                {setupSentence(current.error)}
              </Text>
            ) : (
              <InlineError error={new Error(current.error)} onRetry={reread} />
            )
          ) : data ? (
            <>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s8 }}>
                <View
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: radius.full,
                    backgroundColor: complete ? colors.accent : colors.warn,
                  }}
                />
                <Text variant="secondary" color={colors.ink65} style={{ flex: 1 }}>
                  {complete
                    ? data.markets === 0
                      ? 'No verified XORR markets found.'
                      : 'Chain history complete for the discovered markets.'
                    : 'History incomplete, so totals are not shown.'}
                </Text>
              </View>
              <StatGrid
                items={[
                  { label: 'Verified markets', value: String(data.markets) },
                  { label: 'Trader wallets', value: complete ? String(data.uniqueTraderWallets) : 'Unavailable' },
                  { label: 'Trades', value: complete ? String(data.swaps) : 'Unavailable' },
                  { label: `Volume · ${units}`, value: complete ? collateralAmount(data.volumeUsdc) : 'Unavailable' },
                  {
                    label: `Creator fees · ${units}`,
                    value: complete ? collateralAmount(data.creatorFeesUsdc) : 'Unavailable',
                  },
                  { label: 'Signatures scanned', value: String(data.history.successfulSignatures) },
                ]}
              />
              <Text variant="secondarySm" color={colors.ink45}>
                Observed {new Date(data.observedAt).toUTCString()} · confirmed · refreshes every 60 seconds
              </Text>
              {!complete && setupSentence(data.setupRequired) ? (
                <Text variant="secondary" color={colors.ink55}>
                  {setupSentence(data.setupRequired)}
                </Text>
              ) : null}
            </>
          ) : null}
        </View>
        <Button
          label={loading ? 'Reading chain history…' : 'Refresh chain stats'}
          variant="secondary"
          disabled={loading}
          onPress={reread}
        />
        <NavGroup title="Verify">
          <EvidenceLink label="Source JSON" detail="What this page reads, as served" url={statsUrl(cluster)} />
          {data ? (
            <EvidenceLink
              label="Creator wallet"
              detail={`${data.creator.slice(0, 6)}…${data.creator.slice(-6)} on Solana Explorer`}
              url={explorerUrl('address', data.creator, cluster)}
            />
          ) : null}
          {data ? (
            <EvidenceLink
              label="pm-AMM program"
              detail="On Solana Explorer"
              url={explorerUrl('address', data.program, cluster)}
            />
          ) : null}
          {data ? (
            <EvidenceLink
              label="Collateral mint"
              detail="On Solana Explorer"
              url={explorerUrl('address', data.collateralMint, cluster)}
            />
          ) : null}
        </NavGroup>
        {data && data.perMarket.length ? (
          <NavGroup title="Markets in this scan">
            {data.perMarket.map((m) => (
              <EvidenceLink
                key={m.market}
                label={`${m.market.slice(0, 8)}…${m.market.slice(-8)}`}
                detail={
                  complete
                    ? `${m.uniqueTraderWallets} wallets · ${m.swaps} swaps · ${collateralAmount(m.volumeUsdc)} ${units}`
                    : 'Partial observations; not in the totals'
                }
                url={explorerUrl('address', m.market, cluster)}
              />
            ))}
          </NavGroup>
        ) : null}
        {data && data.history.sampleSignatures.length ? (
          <NavGroup title="Recent successful activity">
            {data.history.sampleSignatures.map((tx) => (
              <EvidenceLink
                key={tx.signature}
                label={`${tx.signature.slice(0, 12)}…`}
                detail={`Slot ${tx.slot}`}
                url={explorerUrl('tx', tx.signature, cluster)}
              />
            ))}
          </NavGroup>
        ) : null}
        <View style={{ gap: space.s8 }}>
          <Text variant="cardTitle">How this is measured</Text>
          <Text variant="secondary" color={colors.ink55}>
            The server verifies XORR’s dedicated creator, collateral and deterministic template PDAs, then scans
            successful on-chain instructions and actual SPL transfers. No analytics, database totals or keeper journal
            counts are added. Missing creator setup or RPC history never becomes zero traction.
          </Text>
          {data ? (
            <>
              <Text variant="secondary" color={colors.ink55}>
                Source: {data.source}. Unique signer wallets are addresses, not verified people. Self-trades are
                included; these totals do not establish organic acquisition. {data.volumeDefinition}{' '}
                {data.creatorFeeDefinition} Liquidity deposits, claims and failed transactions do not count as trades.
              </Text>
              {!complete ? (
                <Text variant="secondary" color={colors.ink55}>
                  Missing transactions: {data.history.missingTransactions.length}. Markets missing creation proof:{' '}
                  {data.history.marketsWithoutCreation.length}.
                </Text>
              ) : null}
            </>
          ) : null}
        </View>
        <Button label="Open XORR Predict" variant="accent" onPress={() => router.push('/trade?kind=predict')} />
      </ScrollView>
    </Screen>
  );
}
