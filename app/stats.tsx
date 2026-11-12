/**
 * Public proof, in XORR's existing black/Inter/row vocabulary. Read mode.
 * First viewport: title, network selector, observed state and plain metric rows.
 * Refresh is the primary action. Incomplete history never becomes a headline total.
 * No wallet, illustrative activity, animation or replacement design system.
 */
import React, { useEffect, useState } from 'react';
import { Linking, ScrollView, View } from 'react-native';
import { Link, useLocalSearchParams, router } from 'expo-router';
import { Screen, Text, Button, Press, colors, space } from '@/ui';
import {
  collateralAmount,
  explorerUrl,
  readPublicStats,
  statsCluster,
  statsUrl,
  type PublicStats,
  type StatsCluster,
} from '@/data/pmammStats';

function EvidenceLink({ label, url }: { label: string; url: string }) {
  const [error, setError] = useState(false);
  return (
    <View>
      <Press
        accessibilityRole="link"
        onPress={() => {
          setError(false);
          void Linking.openURL(url).catch(() => setError(true));
        }}
        style={{ minHeight: 44, justifyContent: 'center' }}
      >
        <Text style={{ textDecorationLine: 'underline' }}>{label}</Text>
      </Press>
      {error ? <Text variant="secondary">Could not open this link. Try again.</Text> : null}
    </View>
  );
}
function Metric({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ paddingVertical: space.s12, gap: space.s4 }}>
      <Text variant="secondary">{label}</Text>
      <Text variant="priceMd" style={{ fontVariant: ['tabular-nums'] }}>
        {value}
      </Text>
    </View>
  );
}
export default function StatsPage() {
  const params = useLocalSearchParams<{ cluster?: string }>();
  const cluster = statsCluster(params.cluster);
  const [refresh, setRefresh] = useState(0);
  const [result, setResult] = useState<{
    cluster: StatsCluster;
    data?: PublicStats;
    error?: string;
  }>();
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    let controller: AbortController | undefined;
    let timeout: ReturnType<typeof setTimeout>;
    const load = async () => {
      if (controller && !controller.signal.aborted) controller.abort();
      controller = new AbortController();
      setLoading(true);
      setResult(undefined);
      timeout = setTimeout(() => controller?.abort(), 45000);
      try {
        const data = await readPublicStats(cluster, controller.signal);
        if (active) setResult({ cluster, data });
      } catch (e) {
        if (active)
          setResult({
            cluster,
            error: controller.signal.aborted
              ? 'Chain history read timed out. Try refreshing.'
              : e instanceof Error
                ? e.message
                : 'Chain history unavailable. Try refreshing.',
          });
      } finally {
        clearTimeout(timeout);
        if (active) setLoading(false);
      }
    };
    void load();
    const interval = setInterval(() => {
      void load();
    }, 60000);
    return () => {
      active = false;
      clearTimeout(timeout);
      clearInterval(interval);
      controller?.abort();
    };
  }, [cluster, refresh]);
  const current = result?.cluster === cluster ? result : undefined;
  const data = current?.data;
  const testnet = cluster === 'devnet';
  const units = testnet ? 'test mUSDC' : 'USDC';
  const complete = data?.complete === true;
  return (
    <Screen
      testID="public-pmamm-stats"
      style={{ width: '100%', maxWidth: 760, alignSelf: 'center' }}
    >
      <ScrollView contentContainerStyle={{ gap: space.s16, paddingBottom: space.s26 }}>
        <Text variant="screenTitle">XORR market activity</Text>
        <Text variant="secondary">Public on-chain activity for XORR’s pm-AMM markets.</Text>
        <View style={{ flexDirection: 'row', gap: space.s8 }} accessibilityRole="tablist">
          {(['mainnet-beta', 'devnet'] as const).map((network) => (
            <Press
              key={network}
              accessibilityRole="tab"
              accessibilityState={{ selected: cluster === network }}
              aria-selected={cluster === network}
              onPress={() => router.setParams({ cluster: network })}
              style={{
                flex: 1,
                minHeight: 48,
                paddingHorizontal: space.s12,
                justifyContent: 'center',
                backgroundColor: cluster === network ? colors.control : colors.bg,
              }}
            >
              <Text align="center">{network === 'devnet' ? 'Devnet preview' : 'Mainnet'}</Text>
            </Press>
          ))}
        </View>
        <Text variant="body">
          {testnet
            ? 'Devnet test activity. Test tokens have no monetary value and do not count as mainnet traction.'
            : 'Mainnet activity only. Market creation is BLOCKED until Nick approves and funds a creator wallet.'}
        </Text>
        <View accessibilityLiveRegion="polite">
          {loading || !current ? (
            <Text>Reading chain history…</Text>
          ) : current.error ? (
            <Text selectable>{current.error}</Text>
          ) : data ? (
            <>
              <Text>
                {complete
                  ? data.markets === 0
                    ? 'No verified XORR markets found.'
                    : 'Chain history complete for the discovered markets.'
                  : 'History incomplete. Totals unavailable.'}
              </Text>
              <Text variant="secondary">
                Observed {new Date(data.observedAt).toUTCString()} · confirmed · refreshes every 60
                seconds
              </Text>
              {!complete ? <Text>{data.setupRequired}</Text> : null}
              <Metric label="Verified markets" value={String(data.markets)} />
              <Metric
                label="Unique trader wallets"
                value={complete ? String(data.uniqueTraderWallets) : 'Unavailable'}
              />
              <Metric
                label="Trades (swap instructions)"
                value={complete ? String(data.swaps) : 'Unavailable'}
              />
              <Metric
                label={`Volume · ${units}`}
                value={complete ? collateralAmount(data.volumeUsdc) : 'Unavailable'}
              />
              <Metric
                label={`Creator fees received · ${units}`}
                value={complete ? collateralAmount(data.creatorFeesUsdc) : 'Unavailable'}
              />
            </>
          ) : null}
        </View>
        <Button
          label={loading ? 'Reading chain history…' : 'Refresh chain stats'}
          disabled={loading}
          onPress={() => setRefresh((v) => v + 1)}
        />
        <EvidenceLink label="Open source JSON" url={statsUrl(cluster)} />
        {data ? (
          <>
            <Text variant="cardTitle">Verify the numbers</Text>
            <Text selectable variant="secondary">
              {data.scope}
            </Text>
            <Text variant="secondary">
              Source: {data.source}. Unique signer wallets are addresses, not verified people.
              Self-trades are included; these totals do not establish organic acquisition.
            </Text>
            <Text variant="secondary">{data.volumeDefinition}</Text>
            <Text variant="secondary">{data.creatorFeeDefinition}</Text>
            <Text variant="secondary">
              Liquidity deposits, claims and failed transactions do not count as trades. Protocol
              fee shares are not included in creator fees.
            </Text>
            <EvidenceLink
              label="Creator on Solana Explorer"
              url={explorerUrl('address', data.creator, cluster)}
            />
            <Text selectable variant="secondary">
              {data.creator}
            </Text>
            <EvidenceLink
              label="pm-AMM program on Solana Explorer"
              url={explorerUrl('address', data.program, cluster)}
            />
            <EvidenceLink
              label="Collateral mint on Solana Explorer"
              url={explorerUrl('address', data.collateralMint, cluster)}
            />
            <Text variant="cardTitle">Markets in this scan</Text>
            {data.perMarket.length === 0 ? (
              <Text variant="secondary">
                No verified market accounts found. No activity inferred.
              </Text>
            ) : null}
            {data.perMarket.map((m) => (
              <View key={m.market} style={{ gap: space.s4, paddingVertical: space.s8 }}>
                <EvidenceLink
                  label={`${m.market.slice(0, 8)}…${m.market.slice(-8)} on Explorer`}
                  url={explorerUrl('address', m.market, cluster)}
                />
                <Text variant="secondary">
                  {complete
                    ? `${m.uniqueTraderWallets} wallets · ${m.swaps} swaps`
                    : 'Partial observations; excluded from headline totals.'}
                </Text>
                {complete ? (
                  <Text variant="secondary">
                    {collateralAmount(m.volumeUsdc)} {units} volume ·{' '}
                    {collateralAmount(m.creatorFeesUsdc)} {units} creator fees
                  </Text>
                ) : null}
              </View>
            ))}
            <Text variant="cardTitle">Recent successful activity</Text>
            <Text variant="secondary">
              A sample of up to 20 transactions in this scan; includes non-trade activity.{' '}
              {data.history.successfulSignatures} successful signatures scanned.
            </Text>
            {data.history.sampleSignatures.map((tx) => (
              <EvidenceLink
                key={tx.signature}
                label={`Slot ${tx.slot} · ${tx.signature.slice(0, 12)}…`}
                url={explorerUrl('tx', tx.signature, cluster)}
              />
            ))}
            {!complete ? (
              <Text variant="secondary">
                Missing transactions: {data.history.missingTransactions.length}. Markets missing
                creation proof: {data.history.marketsWithoutCreation.length}. Supply complete
                archive history for this cluster.
              </Text>
            ) : null}
          </>
        ) : null}
        <Text variant="cardTitle">How this is measured</Text>
        <Text variant="secondary">
          The server verifies XORR’s dedicated creator, collateral and deterministic template PDAs,
          then scans successful on-chain instructions and actual SPL transfers. No analytics,
          database totals or keeper journal counts are added. Missing creator setup or RPC history
          never becomes zero traction.
        </Text>
        <Link href="/trade?kind=predict" asChild>
          <Press accessibilityRole="link" style={{ minHeight: 44, justifyContent: 'center' }}>
            <Text style={{ textDecorationLine: 'underline' }}>Open XORR Predict</Text>
          </Press>
        </Link>
      </ScrollView>
    </Screen>
  );
}
