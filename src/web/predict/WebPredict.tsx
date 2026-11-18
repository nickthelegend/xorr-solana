/**
 * Predict on the desktop (2026-11-13): a grid of markets, the way Polymarket lays one out, over the same three sources
 * the phone's Predict segment reads (`usePredictList`). Each card leads with the Yes price as the market's odds and
 * offers Yes and No; a card opens the market's page with its ticket.
 *
 * Where the server has no keeper key (XORR Markets) or no region check (Jupiter events), the page says exactly that, with
 * the variable the operator has to set, instead of an empty grid that would read as "no markets today".
 */
import React, { useState } from 'react';
import { Linking, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useFreshOnReturn } from '@/data/useFreshOnReturn';
import { Icon } from '@/design/Icon';
import { usePredictionEligibility } from '@/trade/eligibility';
import { usePositionBook } from '@/trade/Positions';
import {
  PREDICT_CHIPS,
  usePredictList,
  type Cluster,
  type PredictChip,
  type PredictRow,
} from '@/trade/predictList';
import { alpha, colors, setupRequired, typeScale } from '@/ui';
import {
  Badge,
  Btn,
  Hoverable,
  Page,
  Panel,
  SkeletonRows,
  TabStrip,
  WEmpty,
  WError,
  WText,
} from '../kit';
import { wcolor, wradius, wspace } from '../theme';

export const cents = (v: number | null | undefined) =>
  v == null ? '—' : `${v.toLocaleString('en-US', { maximumFractionDigits: 1 })}¢`;

export function WebPredict() {
  const router = useRouter();
  const [chip, setChip] = useState<PredictChip>('xorr');
  const [cluster, setCluster] = useState<Cluster>('devnet');
  const [q, setQ] = useState('');
  const { accepted, setAccepted } = usePredictionEligibility();
  const list = usePredictList({ chip, cluster, search: q, accepted });
  useFreshOnReturn(list.state, list.ours);
  const setup = list.failure ? setupRequired(list.failure) : null;
  const open = (r: PredictRow, side?: 'yes' | 'no') =>
    router.push({
      pathname: '/predict/[market]',
      params: {
        market: r.market,
        venue: r.venue ?? list.venue,
        ...(list.source === 'xorr' ? { cluster } : {}),
        ...(side ? { side } : {}),
      },
    } as never);

  return (
    <Page>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: wspace.x4 }}>
        <View style={{ flex: 1, gap: wspace.x1 }}>
          <WText role="title" accessibilityRole="header" style={{ fontSize: 24, lineHeight: 30 }}>
            Predict
          </WText>
          <WText role="body" color={colors.ink50}>
            Buy Yes or No on what happens next. A share pays 1 USDC if it is right and nothing if it
            is not.
          </WText>
        </View>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: wspace.x2,
            height: 34,
            width: 280,
            paddingHorizontal: wspace.x3,
            borderRadius: wradius.control,
            backgroundColor: colors.inputBg,
            borderWidth: 1,
            borderColor: colors.inputBorder,
          }}
        >
          <Icon name="search" size={14} color={colors.ink40} />
          <TextInput
            accessibilityLabel="Search markets"
            placeholder={list.source === 'jupiter' ? 'Search events' : 'Search markets'}
            placeholderTextColor={colors.ink38}
            value={q}
            onChangeText={setQ}
            style={[typeScale.body, { flex: 1, color: colors.ink, fontSize: 13, height: 32 }]}
          />
        </View>
      </View>

      <View
        style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x3, flexWrap: 'wrap' }}
      >
        <TabStrip label="Market source" tabs={PREDICT_CHIPS} value={chip} onChange={setChip} />
        {list.source === 'xorr' ? (
          <TabStrip
            label="Network"
            tabs={[
              { value: 'devnet', label: 'Devnet preview' },
              { value: 'mainnet-beta', label: 'Mainnet' },
            ]}
            value={cluster}
            onChange={setCluster}
          />
        ) : null}
        <View style={{ flex: 1 }} />
        {list.source === 'xorr' ? (
          <Btn
            size="sm"
            variant="ghost"
            icon="activity"
            label="Market activity"
            onPress={() => router.push({ pathname: '/predict/stats', params: { cluster } })}
          />
        ) : null}
      </View>

      {list.source === 'xorr' && cluster === 'devnet' && !setup ? (
        <NoteBar
          tone="warn"
          text="Devnet preview: these markets trade test mUSDC on devnet. Mainnet XORR Markets are not live yet."
        />
      ) : null}

      {list.source === 'jupiter' &&
      !list.failure &&
      list.compliance.data &&
      !list.compliance.data.allowed ? (
        <Panel>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x4 }}>
            <View style={{ flex: 1, gap: wspace.x1 }}>
              <WText role="bodyStrong">Confirm you can trade Jupiter events</WText>
              <WText role="small" color={colors.ink55}>
                {list.compliance.data.text}
              </WText>
            </View>
            <Btn
              size="sm"
              variant="ghost"
              icon="external"
              label="Venue terms"
              onPress={() => void Linking.openURL(list.compliance.data!.terms)}
            />
            <Btn
              size="sm"
              variant="primary"
              label={accepted ? 'Withdraw confirmation' : 'I meet the requirements'}
              onPress={() => setAccepted(!accepted)}
            />
          </View>
        </Panel>
      ) : null}

      <PredictPositions source={list.venue} accepted={accepted} />

      {setup ? (
        <SetupPanel
          names={setup.names}
          title={
            list.source === 'xorr'
              ? 'XORR Markets are not running on this server'
              : setup.names.includes('PREDICT_REGION_SECRET')
                ? 'Jupiter events need a region check'
                : 'Jupiter events are not set up here'
          }
          body={
            list.source === 'xorr'
              ? 'The hourly SOL, BTC, ETH and stock markets are created by the XORR keeper. This server has no keeper key, so it has no markets to list. Nothing here is broken: the rest of the app keeps working.'
              : setup.names.includes('PREDICT_REGION_SECRET')
                ? 'Prediction events are only open where they are allowed, and this server cannot check that yet, so they stay closed.'
                : 'This server has no Jupiter key, so it cannot list these events yet.'
          }
          others={
            list.source === 'xorr'
              ? [{ label: 'Browse pm-AMM markets', onPress: () => setChip('pmamm') }]
              : [{ label: 'Back to XORR Markets', onPress: () => setChip('xorr') }]
          }
          onStatus={() => router.push('/service-status')}
        />
      ) : list.failure ? (
        <Panel>
          <WError error={list.failure} onRetry={list.reload} label="Markets" />
        </Panel>
      ) : list.loading ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: wspace.x3 }}>
          {Array.from({ length: 8 }, (_, i) => (
            <Panel key={i} style={{ width: '24%', minWidth: 240, flexGrow: 1, height: 196 }}>
              <SkeletonRows count={3} height={34} />
            </Panel>
          ))}
        </View>
      ) : list.rows.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: wspace.x3 }}>
          {list.rows.map((r) => (
            <MarketCard
              key={r.market}
              row={r}
              onOpen={() => open(r)}
              onSide={(side) => open(r, side)}
            />
          ))}
        </View>
      ) : (
        <Panel>
          <WEmpty
            icon="target"
            title={
              q ? `No markets match "${q.trim()}"` : 'No live markets from this source right now'
            }
            body={
              q
                ? 'Try another word, or clear the search.'
                : list.source === 'pmamm'
                  ? 'Every live pm-AMM market on Solana shows here as it opens.'
                  : 'New markets open on the hour; check back then, or try another source.'
            }
            action={
              q
                ? { label: 'Clear search', onPress: () => setQ('') }
                : chip !== 'xorr'
                  ? { label: 'XORR Markets', onPress: () => setChip('xorr') }
                  : undefined
            }
          />
        </Panel>
      )}
      <Sources current={chip} onPick={setChip} />
    </Page>
  );
}

/** The three places markets come from, each one click away; the one showing is marked. */
const SOURCES: { chip: PredictChip; title: string; body: string }[] = [
  {
    chip: 'xorr',
    title: 'XORR Markets',
    body: 'Recurring hourly and daily markets on SOL, BTC, ETH and top xStocks, created by the XORR keeper on the pm-AMM and settled from the Pyth price at the end time.',
  },
  {
    chip: 'pmamm',
    title: 'pm-AMM',
    body: 'Every live pm-AMM market on Solana. Categories are not recorded on chain, so they are listed together.',
  },
  {
    chip: 'crypto',
    title: 'Jupiter events',
    body: 'Crypto, sports, politics and culture events listed by Jupiter. Orders are 5 to 250 USDC, where they are allowed.',
  },
];

function Sources({ current, onPick }: { current: PredictChip; onPick: (c: PredictChip) => void }) {
  const on = (c: PredictChip) =>
    c === 'crypto' ? !['xorr', 'pmamm'].includes(current) : c === current;
  return (
    <View style={{ gap: wspace.x2, marginTop: wspace.x2 }}>
      <WText role="label" color={colors.ink40}>
        Where markets come from
      </WText>
      <View style={{ flexDirection: 'row', gap: wspace.x3 }}>
        {SOURCES.map((src) => (
          <Hoverable
            key={src.chip}
            accessibilityRole="button"
            accessibilityLabel={`Show ${src.title}`}
            accessibilityState={{ selected: on(src.chip) }}
            onPress={() => onPick(src.chip)}
            hoverStyle={{ borderColor: colors.pending }}
            style={{
              flex: 1,
              padding: wspace.x4,
              gap: wspace.x1 + 2,
              borderRadius: wradius.panel,
              borderWidth: 1,
              borderColor: on(src.chip) ? alpha(colors.brandLavender, 0.4) : wcolor.border,
              backgroundColor: on(src.chip) ? wcolor.brandSoft : wcolor.panel,
            }}
          >
            <WText role="bodyStrong">{src.title}</WText>
            <WText role="small" color={colors.ink55}>
              {src.body}
            </WText>
          </Hoverable>
        ))}
      </View>
    </View>
  );
}

function NoteBar({ text, tone }: { text: string; tone: 'warn' | 'info' }) {
  const c = tone === 'warn' ? colors.warn : colors.brandLavender;
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: wspace.x2 + 2,
        paddingHorizontal: wspace.x4,
        height: 36,
        borderRadius: wradius.control,
        backgroundColor: alpha(c, 0.08),
        borderWidth: 1,
        borderColor: alpha(c, 0.2),
      }}
    >
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c }} />
      <WText role="small" color={colors.ink70}>
        {text}
      </WText>
    </View>
  );
}

/** "Setup required", designed: what is missing in words, the exact variable for whoever runs the server, and a way on. */
export function SetupPanel({
  title,
  body,
  names,
  others,
  onStatus,
}: {
  title: string;
  body: string;
  names: string[];
  others?: { label: string; onPress: () => void }[];
  onStatus: () => void;
}) {
  return (
    <Panel testID="web-setup-required">
      <View
        style={{ flexDirection: 'row', gap: wspace.x6, padding: wspace.x4, alignItems: 'center' }}
      >
        <View
          style={{
            width: 64,
            height: 64,
            borderRadius: 18,
            backgroundColor: alpha(colors.warn, 0.1),
            borderWidth: 1,
            borderColor: alpha(colors.warn, 0.25),
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="gear" size={26} color={colors.warn} />
        </View>
        <View style={{ flex: 1, gap: wspace.x2 }}>
          <Badge label="Setup required" tone="warn" />
          <WText role="title" style={{ fontSize: 18 }}>
            {title}
          </WText>
          <WText role="body" color={colors.ink55} style={{ maxWidth: 640 }}>
            {body}
          </WText>
          <View
            style={{ flexDirection: 'row', flexWrap: 'wrap', gap: wspace.x2, marginTop: wspace.x1 }}
          >
            <WText role="small" color={colors.ink45}>
              The server needs:
            </WText>
            {names.map((n) => (
              <View
                key={n}
                style={{
                  paddingHorizontal: 6,
                  height: 20,
                  borderRadius: 4,
                  backgroundColor: colors.control,
                  borderWidth: 1,
                  borderColor: wcolor.borderStrong,
                  justifyContent: 'center',
                }}
              >
                <WText
                  role="micro"
                  color={colors.ink70}
                  style={{ fontFamily: 'Menlo', letterSpacing: 0 }}
                  selectable
                >
                  {n}
                </WText>
              </View>
            ))}
          </View>
        </View>
        <View style={{ gap: wspace.x2, width: 200 }}>
          {others?.map((o) => (
            <Btn key={o.label} label={o.label} onPress={o.onPress} />
          ))}
          <Btn variant="ghost" icon="activity" label="System status" onPress={onStatus} />
        </View>
      </View>
    </Panel>
  );
}

function MarketCard({
  row,
  onOpen,
  onSide,
}: {
  row: PredictRow;
  onOpen: () => void;
  onSide: (s: 'yes' | 'no') => void;
}) {
  const odds = row.yes == null ? null : Math.max(0, Math.min(100, row.yes));
  return (
    <Hoverable
      testID="web-predict-card"
      accessibilityRole="button"
      accessibilityLabel={`Open ${row.name}`}
      onPress={onOpen}
      hoverStyle={{ borderColor: colors.pending, backgroundColor: colors.surfaceAlt }}
      style={{
        width: '24%',
        minWidth: 240,
        flexGrow: 1,
        padding: wspace.x4,
        gap: wspace.x3,
        borderRadius: wradius.panel,
        backgroundColor: wcolor.panel,
        borderWidth: 1,
        borderColor: wcolor.border,
      }}
    >
      <View
        style={{ flexDirection: 'row', gap: wspace.x3, alignItems: 'flex-start', minHeight: 54 }}
      >
        <WText
          role="bodyStrong"
          numberOfLines={3}
          style={{ flex: 1, fontSize: 14, lineHeight: 19 }}
        >
          {row.name}
        </WText>
        <View style={{ alignItems: 'flex-end' }}>
          <WText role="numLg" figure="market">
            {odds == null ? '—' : `${Math.round(odds)}%`}
          </WText>
          <WText role="micro" color={colors.ink45}>
            chance
          </WText>
        </View>
      </View>
      <View
        style={{ height: 4, borderRadius: 2, backgroundColor: colors.downBg, overflow: 'hidden' }}
      >
        <View style={{ width: `${odds ?? 0}%`, height: 4, backgroundColor: colors.up }} />
      </View>
      <View style={{ flexDirection: 'row', gap: wspace.x2 }}>
        {(['yes', 'no'] as const).map((side) => (
          <Hoverable
            key={side}
            accessibilityRole="button"
            accessibilityLabel={`${side === 'yes' ? 'Yes' : 'No'} at ${cents(side === 'yes' ? row.yes : row.no)}`}
            disabled={!row.tradable}
            onPress={() => onSide(side)}
            hoverStyle={{ opacity: 0.85 }}
            style={{
              flex: 1,
              height: 34,
              borderRadius: wradius.control,
              backgroundColor: side === 'yes' ? colors.upBg : colors.downBg,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <WText
              role="bodyStrong"
              figure="market"
              color={side === 'yes' ? colors.up : colors.down}
            >
              {`${side === 'yes' ? 'Yes' : 'No'} ${cents(side === 'yes' ? row.yes : row.no)}`}
            </WText>
          </Hoverable>
        ))}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x2 }}>
        <WText role="micro" color={colors.ink45} numberOfLines={1} style={{ flex: 1 }}>
          {row.meta}
        </WText>
        {row.liquidity != null ? (
          <WText role="micro" color={colors.ink45} figure="market">
            {`${row.liquidity.toLocaleString('en-US', { maximumFractionDigits: 0 })} liq.`}
          </WText>
        ) : null}
        {!row.tradable ? <Badge label={row.resolved ? 'Resolved' : 'Closed'} /> : null}
      </View>
    </Hoverable>
  );
}

/** The person's prediction positions for this source, as one strip of rows, only when there are any. */
function PredictPositions({ source, accepted }: { source: string; accepted: boolean }) {
  const { owner, state } = usePositionBook({ kind: 'predict', source, accepted });
  const rows = state.loading ? [] : (state.data?.flatMap((v) => v.positions) ?? []);
  if (!owner || state.loading || (!rows.length && !state.error)) return null;
  return (
    <Panel
      title="Your positions"
      right={
        <WText role="small" color={colors.ink45}>
          {rows.length}
        </WText>
      }
      flush
    >
      {state.error ? <WError error={state.error} onRetry={state.reload} /> : null}
      {rows.map((p, i) => (
        <View
          key={`${p.asset.market}:${i}`}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: wspace.x3,
            height: 40,
            paddingHorizontal: wspace.x4,
            borderBottomWidth: 1,
            borderBottomColor: colors.hairline,
          }}
        >
          <WText role="bodyStrong" numberOfLines={1} style={{ flex: 1 }}>
            {p.asset.name}
          </WText>
          {p.side ? <Badge label={p.side} tone={p.side === 'YES' ? 'up' : 'down'} /> : null}
          <WText role="small" color={colors.ink55} figure="units">
            {p.detail}
          </WText>
          {p.claimable ? <Badge label="Claimable" tone="accent" /> : null}
        </View>
      ))}
    </Panel>
  );
}
