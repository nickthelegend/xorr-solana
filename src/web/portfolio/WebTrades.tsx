/**
 * Trade history and receipts on the desktop (2026-11-13). Every booked fill in one sortable table — when, what, the
 * venue, the units, the price it filled at, what it moved and what it cost — with the transaction one click away; a row
 * opens its receipt. The rows are the phone's (`GET /trade/fills`), read back from each confirmed transaction.
 */
import React from 'react';
import { Linking, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { Icon } from '@/design/Icon';
import { useAsync } from '@/data/useAsync';
import { useFreshOnReturn } from '@/data/useFreshOnReturn';
import { me, type Fill } from '@/data/me';
import { api } from '@/data/api';
import { errorText } from '@/data/apiError';
import {
  fillFee,
  fillGap,
  fillNotional,
  fillPrice,
  fillTitle,
  fillUnits,
  fillVerb,
  fillMarket,
  receiptLines,
} from '@/trade/fillText';
import { colors } from '@/ui';
import { toast } from '@/ui/Toast';
import {
  Badge,
  Btn,
  Hoverable,
  Page,
  PageHead,
  Panel,
  SkeletonRows,
  Table,
  WEmpty,
  WError,
  WText,
  type Column,
} from '../kit';
import { wspace } from '../theme';

const BUYS = ['buy', 'long', 'yes'];
const KIND = { stocks: 'Stock', memes: 'Meme', perps: 'Perp', predict: 'Predict' } as const;

/** The table itself, for the history page and for the terminal's History tab. */
export function FillsTable({ fills, scroll = true }: { fills: Fill[]; scroll?: boolean }) {
  const router = useRouter();
  const columns: Column<Fill>[] = [
    {
      key: 'at',
      label: 'Time',
      width: 128,
      sort: (a, b) => a.landedAt.localeCompare(b.landedAt),
      render: (f) => (
        <WText role="small" color={colors.ink55} figure="market">
          {new Date(f.landedAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
        </WText>
      ),
    },
    {
      key: 'what',
      label: 'Trade',
      flex: 1.6,
      render: (f) => (
        <Hoverable
          accessibilityRole="link"
          accessibilityLabel={`${fillTitle(f)}, open the receipt`}
          onPress={() => router.push(`/trades/${f.signature}` as Href)}
          hoverStyle={{ opacity: 0.8 }}
          style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x2, minWidth: 0, borderRadius: 4 }}
        >
          <Badge label={fillVerb(f).toUpperCase()} tone={BUYS.includes(f.side) ? 'up' : f.side === 'sell' || f.side === 'short' || f.side === 'no' ? 'down' : 'neutral'} />
          <WText role="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }}>
            {`${fillMarket(f)}${f.leverage ? ` ${f.leverage}×` : ''}`}
          </WText>
          <WText role="micro" color={colors.ink40}>
            {KIND[f.kind]}
          </WText>
        </Hoverable>
      ),
    },
    {
      key: 'venue',
      label: 'Venue',
      width: 84,
      render: (f) => (
        <WText role="small" color={colors.ink55}>
          {f.venue.charAt(0).toUpperCase() + f.venue.slice(1)}
        </WText>
      ),
    },
    {
      key: 'units',
      label: 'Filled',
      width: 130,
      align: 'right',
      render: (f) => (
        <WText role="num" figure="units" color={colors.ink70} numberOfLines={1}>
          {fillUnits(f) ?? '—'}
        </WText>
      ),
    },
    {
      key: 'price',
      label: 'Price',
      width: 120,
      align: 'right',
      render: (f) => (
        <WText role="num" figure="market" numberOfLines={1}>
          {fillPrice(f) ?? '—'}
        </WText>
      ),
    },
    {
      key: 'value',
      label: 'Value',
      width: 110,
      align: 'right',
      sort: (a, b) => (a.notional ?? 0) - (b.notional ?? 0),
      render: (f) => (
        <WText role="num" figure="own" numberOfLines={1}>
          {fillNotional(f) ?? '—'}
        </WText>
      ),
    },
    {
      key: 'fee',
      label: 'Fees',
      flex: 1,
      render: (f) => (
        <WText role="small" color={colors.ink55} numberOfLines={1}>
          {fillFee(f)}
        </WText>
      ),
    },
    {
      key: 'tx',
      label: 'Tx',
      width: 40,
      align: 'right',
      render: (f) => (
        <Hoverable
          accessibilityRole="link"
          accessibilityLabel="Open the transaction on Solscan"
          tooltip="Solscan"
          tooltipSide="left"
          onPress={() => void Linking.openURL(f.solscan)}
          style={{ width: 24, height: 24, borderRadius: 4, alignItems: 'center', justifyContent: 'center' }}
        >
          <Icon name="external" size={13} color={colors.ink55} />
        </Hoverable>
      ),
    },
  ];
  return (
    <Table
      scroll={scroll}
      columns={columns}
      rows={fills}
      rowKey={(f) => f.signature}
      initialSort={{ key: 'at', dir: 'desc' }}
      empty={
        <WEmpty
          compact
          icon="receipt"
          title="No trades yet"
          body="Every order you send from XORR lands here once the chain confirms it, with its price, fees and transaction."
        />
      }
    />
  );
}

/** The history as a spreadsheet, saved by the browser (`GET /trade/fills.csv`). */
async function exportCsv() {
  try {
    const text = await api.getText('/trade/fills.csv');
    if (typeof document === 'undefined') return;
    const url = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'xorr-trades.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (e) {
    toast.error('Export failed', errorText(e));
  }
}

export function WebTrades() {
  const router = useRouter();
  const fills = useAsync(() => me.fills(), []);
  useFreshOnReturn(fills);
  const list = fills.data?.fills ?? [];
  return (
    <Page maxWidth={1320}>
      <PageHead
        title="Trade history"
        sub="Every order you sent from XORR that the chain confirmed, with the price it filled at and its transaction."
        back={{ label: 'Portfolio', onPress: () => router.push('/portfolio') }}
        right={
          list.length ? <Btn icon="receipt" label="Export CSV" onPress={() => void exportCsv()} /> : null
        }
      />
      <Panel flush title={list.length ? `${list.length} ${list.length === 1 ? 'trade' : 'trades'}` : 'Trades'}>
        {fills.error ? (
          <WError error={fills.error} onRetry={fills.reload} label="Trade history" />
        ) : fills.loading && !fills.data ? (
          <SkeletonRows count={8} />
        ) : (
          <FillsTable fills={list} scroll={false} />
        )}
      </Panel>
      <WText role="micro" color={colors.ink38}>
        Price and units are read from each confirmed transaction’s balance changes. A perp’s entry and a prediction share’s price
        live in the venue’s own account and show on its position instead.
      </WText>
    </Page>
  );
}

export function WebReceipt({ signature }: { signature: string }) {
  const router = useRouter();
  const fill = useAsync(() => me.fill(signature), [signature]);
  const f = fill.data;
  return (
    <Page maxWidth={760}>
      <PageHead
        title={f ? fillTitle(f) : 'Receipt'}
        sub={f ? 'Settled on Solana. The transaction is the record.' : undefined}
        back={{ label: 'Trade history', onPress: () => router.push('/trades' as Href) }}
        right={f ? <Btn variant="primary" icon="external" label="View on Solscan" onPress={() => void Linking.openURL(f.solscan)} /> : null}
      />
      <Panel flush title="Receipt">
        {fill.error ? (
          <WError error={fill.error} onRetry={fill.reload} label="Receipt" />
        ) : !f ? (
          <SkeletonRows count={10} />
        ) : (
          receiptLines(f).map(([label, value], i, all) => (
            <View
              key={label}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                minHeight: 40,
                paddingHorizontal: wspace.x4,
                borderBottomWidth: i === all.length - 1 ? 0 : 1,
                borderBottomColor: colors.hairline,
              }}
            >
              <WText role="small" color={colors.ink50} style={{ width: 160 }}>
                {label}
              </WText>
              <WText role="bodyStrong" figure={label === 'Paid' || label === 'Received' ? 'own' : 'market'} style={{ flex: 1 }}>
                {value}
              </WText>
              {label === 'Signature' ? (
                <Btn
                  size="sm"
                  variant="ghost"
                  icon="copy"
                  label="Copy"
                  onPress={async () => {
                    await Clipboard.setStringAsync(f.signature);
                    toast.success('Signature copied');
                  }}
                />
              ) : null}
            </View>
          ))
        )}
      </Panel>
      {f && fillGap(f) ? (
        <WText role="small" color={colors.ink50}>
          {fillGap(f)}
        </WText>
      ) : null}
    </Page>
  );
}
