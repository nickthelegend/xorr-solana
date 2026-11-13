/**
 * XORR market activity on the desktop (2026-11-13), at `/stats` and from Predict's "Market activity": the public numbers
 * for XORR's pm-AMM markets, read from the chain history the server scans, with every way to check them beside them.
 *
 * The phone page's read (`usePublicStats`) and its rules: an incomplete history never becomes a headline total (each
 * total then reads Unavailable), devnet activity is labelled as test tokens that count for nothing, and a failed or
 * timed-out read says so in place of numbers. Every figure links to where it can be verified on Solana Explorer.
 */
import React from 'react';
import { Linking, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Icon } from '@/design/Icon';
import { collateralAmount, explorerUrl, statsCluster, statsUrl, type PublicStats, type StatsCluster } from '@/data/pmammStats';
import { usePublicStats } from '@/data/usePublicStats';
import { colors } from '@/ui';
import { Btn, Hoverable, Page, PageHead, Panel, SkeletonRows, TabStrip, Table, WEmpty, WText } from '../kit';
import { WNote } from '../Dialog';
import { wcolor, wradius, wspace } from '../theme';

const NETWORKS = [
  { value: 'mainnet-beta', label: 'Mainnet' },
  { value: 'devnet', label: 'Devnet preview' },
] as const;

const short = (a: string, n = 8) => (a.length > n * 2 + 1 ? `${a.slice(0, n)}…${a.slice(-n)}` : a);

export function WebStats() {
  const router = useRouter();
  const params = useLocalSearchParams<{ cluster?: string }>();
  const cluster = statsCluster(params.cluster);
  const { current, loading, refresh } = usePublicStats(cluster);
  const data = current?.data;
  const testnet = cluster === 'devnet';
  const units = testnet ? 'test mUSDC' : 'USDC';
  const complete = data?.complete === true;

  return (
    <Page maxWidth={1320}>
      <PageHead
        title="XORR market activity"
        sub="Public on-chain activity for XORR’s pm-AMM markets."
        back={{ label: 'Predict', onPress: () => router.push('/predict') }}
        right={
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x2 }}>
            <TabStrip
              label="Network"
              tabs={NETWORKS}
              value={cluster}
              onChange={(v: StatsCluster) => router.setParams({ cluster: v })}
            />
            <Btn
              label={loading ? 'Reading chain history…' : 'Refresh'}
              loading={loading}
              onPress={refresh}
            />
          </View>
        }
      />
      <WNote tone={testnet ? 'warn' : 'info'}>
        {testnet
          ? 'Devnet test activity. Test tokens have no monetary value and do not count as mainnet traction.'
          : 'Mainnet activity only. Market creation is BLOCKED until Nick approves and funds a creator wallet.'}
      </WNote>

      <View accessibilityLiveRegion="polite" style={{ gap: wspace.x5 }} testID="web-stats">
        {loading || !current ? (
          <Panel>
            <SkeletonRows count={3} height={56} />
            <WText role="small" color={colors.ink50} align="center">
              Reading chain history…
            </WText>
          </Panel>
        ) : current.error ? (
          <Panel>
            <WEmpty
              icon="activity"
              title="Chain stats unavailable"
              body={current.error}
              action={{ label: 'Try again', onPress: refresh }}
            />
          </Panel>
        ) : data ? (
          <Body data={data} complete={complete} units={units} cluster={cluster} />
        ) : null}
      </View>
    </Page>
  );
}

function Body({
  data,
  complete,
  units,
  cluster,
}: {
  data: PublicStats;
  complete: boolean;
  units: string;
  cluster: StatsCluster;
}) {
  const router = useRouter();
  const metrics: [string, string][] = [
    ['Verified markets', String(data.markets)],
    ['Unique trader wallets', complete ? String(data.uniqueTraderWallets) : 'Unavailable'],
    ['Trades (swap instructions)', complete ? String(data.swaps) : 'Unavailable'],
    [`Volume · ${units}`, complete ? collateralAmount(data.volumeUsdc) : 'Unavailable'],
    [`Creator fees received · ${units}`, complete ? collateralAmount(data.creatorFeesUsdc) : 'Unavailable'],
  ];
  return (
    <>
      <View style={{ gap: wspace.x1 }}>
        <WText role="bodyStrong">
          {complete
            ? data.markets === 0
              ? 'No verified XORR markets found.'
              : 'Chain history complete for the discovered markets.'
            : 'History incomplete. Totals unavailable.'}
        </WText>
        <WText role="small" color={colors.ink50}>
          {`Observed ${new Date(data.observedAt).toUTCString()} · confirmed · refreshes every 60 seconds`}
        </WText>
        {!complete ? (
          <WText role="small" color={colors.warn}>
            {data.setupRequired}
          </WText>
        ) : null}
      </View>

      <View style={{ flexDirection: 'row', gap: wspace.x3 }}>
        {metrics.map(([label, value]) => (
          <View
            key={label}
            style={{
              flex: 1,
              minWidth: 0,
              gap: wspace.x1,
              padding: wspace.x4,
              borderRadius: wradius.panel,
              borderWidth: 1,
              borderColor: wcolor.border,
              backgroundColor: wcolor.panel,
            }}
          >
            <WText role="label" color={colors.ink45} numberOfLines={2}>
              {label}
            </WText>
            <WText role="price" color={value === 'Unavailable' ? colors.ink40 : colors.ink} numberOfLines={1}>
              {value}
            </WText>
          </View>
        ))}
      </View>

      <View style={{ flexDirection: 'row', gap: wspace.x5, alignItems: 'flex-start' }}>
        <View style={{ flex: 1.6, minWidth: 0, gap: wspace.x5 }}>
          <Panel title="Markets in this scan" flush>
            <Table
              scroll={false}
              rows={data.perMarket}
              rowKey={(m) => m.market}
              rowLabel={(m) => `Market ${short(m.market)}`}
              onRowPress={(m) => void Linking.openURL(explorerUrl('address', m.market, cluster))}
              columns={[
                {
                  key: 'market',
                  label: 'Market',
                  flex: 2,
                  render: (m) => (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x2 }}>
                      <WText role="body" selectable numberOfLines={1}>
                        {short(m.market)}
                      </WText>
                      <Icon name="external" size={11} color={colors.ink38} />
                    </View>
                  ),
                },
                {
                  key: 'wallets',
                  label: 'Wallets',
                  width: 90,
                  align: 'right',
                  render: (m) => <WText role="num">{complete ? String(m.uniqueTraderWallets) : '—'}</WText>,
                },
                {
                  key: 'swaps',
                  label: 'Swaps',
                  width: 90,
                  align: 'right',
                  render: (m) => <WText role="num">{complete ? String(m.swaps) : '—'}</WText>,
                },
                {
                  key: 'volume',
                  label: `Volume · ${units}`,
                  width: 150,
                  align: 'right',
                  render: (m) => <WText role="num">{complete ? collateralAmount(m.volumeUsdc) : '—'}</WText>,
                },
                {
                  key: 'fees',
                  label: 'Creator fees',
                  width: 130,
                  align: 'right',
                  render: (m) => <WText role="num">{complete ? collateralAmount(m.creatorFeesUsdc) : '—'}</WText>,
                },
              ]}
              empty={
                <WEmpty compact icon="grid" title="No verified market accounts found" body="No activity inferred." />
              }
            />
            {!complete && data.perMarket.length > 0 ? (
              <WText role="micro" color={colors.ink45} style={{ padding: wspace.x4 }}>
                Partial observations; excluded from headline totals.
              </WText>
            ) : null}
          </Panel>
          <Panel
            title="Recent successful activity"
            right={
              <WText role="micro" color={colors.ink45}>
                {`${data.history.successfulSignatures} successful signatures scanned`}
              </WText>
            }
            bodyStyle={{ gap: wspace.x1 }}
          >
            <WText role="small" color={colors.ink50} style={{ marginBottom: wspace.x2 }}>
              A sample of up to 20 transactions in this scan; includes non-trade activity.
            </WText>
            {data.history.sampleSignatures.length === 0 ? (
              <WText role="small" color={colors.ink45}>
                No successful transactions in this scan.
              </WText>
            ) : (
              data.history.sampleSignatures.map((tx) => (
                <ExtLink
                  key={tx.signature}
                  label={`Slot ${tx.slot} · ${short(tx.signature, 12)}`}
                  url={explorerUrl('tx', tx.signature, cluster)}
                />
              ))
            )}
            {!complete ? (
              <WText role="small" color={colors.warn} style={{ marginTop: wspace.x2 }}>
                {`Missing transactions: ${data.history.missingTransactions.length}. Markets missing creation proof: ${data.history.marketsWithoutCreation.length}. Supply complete archive history for this cluster.`}
              </WText>
            ) : null}
          </Panel>
        </View>
        <View style={{ flex: 1, minWidth: 320, gap: wspace.x5 }}>
          <Panel title="Verify the numbers" bodyStyle={{ gap: wspace.x3 }}>
            <WText role="small" color={colors.ink70} selectable>
              {data.scope}
            </WText>
            <WText role="small" color={colors.ink55}>
              {`Source: ${data.source}. Unique signer wallets are addresses, not verified people. Self-trades are included; these totals do not establish organic acquisition.`}
            </WText>
            <WText role="small" color={colors.ink55}>
              {data.volumeDefinition}
            </WText>
            <WText role="small" color={colors.ink55}>
              {data.creatorFeeDefinition}
            </WText>
            <WText role="small" color={colors.ink55}>
              Liquidity deposits, claims and failed transactions do not count as trades. Protocol fee shares are not
              included in creator fees.
            </WText>
            <View style={{ gap: wspace.x1 }}>
              <ExtLink label="Creator on Solana Explorer" url={explorerUrl('address', data.creator, cluster)} />
              <WText role="micro" color={colors.ink45} selectable>
                {data.creator}
              </WText>
              <ExtLink label="pm-AMM program on Solana Explorer" url={explorerUrl('address', data.program, cluster)} />
              <ExtLink
                label="Collateral mint on Solana Explorer"
                url={explorerUrl('address', data.collateralMint, cluster)}
              />
              <ExtLink label="Open source JSON" url={statsUrl(cluster)} />
            </View>
          </Panel>
          <Panel title="How this is measured" bodyStyle={{ gap: wspace.x3 }}>
            <WText role="small" color={colors.ink55}>
              The server verifies XORR’s dedicated creator, collateral and deterministic template PDAs, then scans
              successful on-chain instructions and actual SPL transfers. No analytics, database totals or keeper journal
              counts are added. Missing creator setup or RPC history never becomes zero traction.
            </WText>
            <Btn label="Open XORR Predict" onPress={() => router.push('/predict')} />
          </Panel>
        </View>
      </View>
    </>
  );
}

/** A link out to where a number can be checked; says so when the browser refuses to open it. */
function ExtLink({ label, url }: { label: string; url: string }) {
  const [failed, setFailed] = React.useState(false);
  return (
    <View>
      <Hoverable
        accessibilityRole="link"
        accessibilityLabel={label}
        onPress={() => {
          setFailed(false);
          void Linking.openURL(url).catch(() => setFailed(true));
        }}
        hoverStyle={{ opacity: 0.75 }}
        style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x1 + 2, minHeight: 28, alignSelf: 'flex-start' }}
      >
        <WText role="body" color={colors.ink} style={{ textDecorationLine: 'underline' }}>
          {label}
        </WText>
        <Icon name="external" size={11} color={colors.ink45} />
      </Hoverable>
      {failed ? (
        <WText role="micro" color={colors.down}>
          Could not open this link. Try again.
        </WText>
      ) : null}
    </View>
  );
}
