import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { shellApi } from '@/shell/api';
import { api } from '@/data/api';
import { useAsync } from '@/data/useAsync';
import { useFreshOnReturn } from '@/data/useFreshOnReturn';
import { useStore } from '@/state/store';
import {
  Button,
  ErrorState,
  InlineError,
  LoadingRows,
  MiniBadge,
  Press,
  Price,
  Sheet,
  SheetCard,
  Text,
  colors,
  pnlTone,
  price,
  setupRequired,
  space,
} from '@/ui';
import { OrderSheet } from './OrderSheet';
import { venueName, type Asset, type Action } from './model';
import { eligibilityHeaders } from './api';
import { Hedge } from './Hedge';
export type Position = { asset: Asset; detail: string; side?: string; pnl?: number | null; claimable?: boolean };
/**
 * The person's open positions for one kind, read venue by venue so one venue that does not answer never hides another's
 * book. Shared by the phone's strip of cards and the desktop terminal's positions table.
 */
export function usePositionBook({
  kind,
  accepted = false,
  source = 'pmamm',
  cluster,
}: {
  kind: 'perps' | 'predict';
  accepted?: boolean;
  source?: string;
  cluster?: 'mainnet-beta' | 'devnet';
}) {
  const owner = useStore((s) => s.wallet?.address);
  const state = useAsync(async () => {
    if (!owner) return null;
    const venues =
      kind === 'perps' ? (await shellApi.perpVenues()).venues.map((v) => v.id) : [source];
    return Promise.all(
      venues.map(async (venue) => {
        try {
          const positions: Position[] = [];
          if (kind === 'perps') {
            const r = await api.get<{
              positions: {
                market: string;
                position?: string;
                publicKey?: string;
                positionPubkey?: string;
                side: string;
                unrealizedPnlUsd: number | null;
                traderPdaIndex?: number;
                subaccountIndex?: number;
              }[];
            }>(`/perps/${venue}/positions?owner=${encodeURIComponent(owner)}`);
            for (const p of r.positions)
              positions.push({
                asset: {
                  kind,
                  market: p.market,
                  name: p.market,
                  venue,
                  position: p.positionPubkey ?? p.position ?? p.publicKey,
                  traderPdaIndex: p.traderPdaIndex,
                  subaccountIndex: p.subaccountIndex,
                },
                detail: venueName(venue),
                side: p.side,
                pnl: p.unrealizedPnlUsd,
              });
          } else if (venue === 'pmamm') {
            const r = await api.get<{
              data: {
                market: string;
                name: string;
                yesRaw: string;
                noRaw: string;
                claimableUsdcRaw: string;
              }[];
            }>(cluster === 'devnet' ? '/predict/ours/positions' : `/predict/pmamm/positions?owner=${encodeURIComponent(owner)}`);
            for (const p of r.data)
              positions.push({
                asset: { kind, market: p.market, name: p.name, venue, cluster },
                detail: `YES ${Number(p.yesRaw) / 1e6} · NO ${Number(p.noRaw) / 1e6}`,
                side: Number(p.yesRaw) >= Number(p.noRaw) ? 'YES' : 'NO',
                claimable: BigInt(p.claimableUsdcRaw) > 0n,
              });
          } else if (venue === 'jupiter') {
            const r = await api.get<{
              data: {
                pubkey: string;
                marketId: string;
                isYes: boolean;
                contractsMicro: string;
                claimable: boolean;
                claimed: boolean;
              }[];
            }>(
              `/predict/jupiter/positions?owner=${encodeURIComponent(owner)}`,
              eligibilityHeaders(accepted),
            );
            for (const p of r.data)
              positions.push({
                asset: { kind, market: p.marketId, name: p.marketId, venue, position: p.pubkey },
                detail: `${Number(p.contractsMicro) / 1e6} contracts`,
                side: p.isYes ? 'YES' : 'NO',
                claimable: p.claimable && !p.claimed,
              });
          }
          return { venue, positions };
        } catch (e) {
          return {
            venue,
            positions: [],
            error: e instanceof Error ? e : new Error('Positions unavailable'),
          };
        }
      }),
    );
  }, [owner, kind, source, cluster, accepted]);
  return { owner, state };
}

export function TradePositions({
  kind,
  accepted = false,
  source = 'pmamm',
  cluster,
  title = 'Positions',
}: {
  kind: 'perps' | 'predict';
  accepted?: boolean;
  source?: string;
  cluster?: 'mainnet-beta' | 'devnet';
  title?: string;
}) {
  const { owner, state } = usePositionBook({ kind, accepted, source, cluster });
  const router = useRouter();
  const [order, setOrder] = useState<{ asset: Asset; action: Action }>();
  useFreshOnReturn(state);
  const rows = state.loading ? [] : (state.data?.flatMap((v) => v.positions) ?? []);
  // A venue that is not set up on this server says so once, on the list below; its positions line would only repeat it.
  const failed = state.loading ? [] : (state.data?.filter((v) => v.error && !setupRequired(v.error)) ?? []);
  const [open, setOpen] = useState<Position>();
  // An empty book takes no room: the list below is what the person came for.
  if (!owner || (!state.loading && !state.error && !rows.length && !failed.length)) return null;
  // Nothing open that could be read and only venues that would not answer: one line, not a section with no positions.
  if (!state.loading && !state.error && !rows.length && failed.length) {
    return (
      <InlineError
        error={new Error(`Positions at ${failed.map((v) => venueName(v.venue)).join(', ')} could not be read right now.`)}
        onRetry={state.reload}
      />
    );
  }
  return (
    <View style={{ gap: space.s10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text variant="cardTitle">{title}</Text>
        {rows.length ? (
          <Text variant="secondary" color={colors.ink45}>
            {rows.length}
          </Text>
        ) : null}
      </View>
      {state.loading ? <LoadingRows count={1} /> : null}
      {state.error ? <ErrorState error={state.error} onRetry={state.reload} /> : null}
      {/*
        One line per failed read, not the full error block: a venue that would not answer about positions should not
        push the markets the person came for below the fold, least of all on a 375pt phone.
      */}
      {failed.length ? (
        <InlineError
          label={failed.map((v) => venueName(v.venue)).join(', ')}
          error={new Error('Positions could not be read right now.')}
          onRetry={state.reload}
        />
      ) : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.s10 }}>
        {rows.map((p, i) => (
          <Press
            key={`${p.asset.venue}:${p.asset.market}:${i}`}
            accessibilityRole="button"
            accessibilityLabel={`${p.asset.name} ${p.side ?? ''}. ${p.detail}`}
            onPress={() =>
              kind === 'perps'
                ? router.push({
                    pathname: '/position/[id]',
                    params: { id: p.asset.market, kind: 'perp', venue: p.asset.venue,
                      ...(p.asset.position ? { position: p.asset.position } : {}),
                      ...(p.asset.subaccountIndex != null ? { sub: String(p.asset.subaccountIndex) } : {}),
                      ...(p.asset.traderPdaIndex != null ? { pda: String(p.asset.traderPdaIndex) } : {}),
                      ...(p.side ? { side: p.side } : {}) },
                  })
                : setOpen(p)
            }
          >
            <SheetCard padding={space.s14} style={{ width: 176, gap: space.s6 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s6 }}>
                <Text variant="rowPrimary" numberOfLines={1} style={{ flexShrink: 1 }}>
                  {p.asset.name}
                </Text>
                {p.side ? <MiniBadge label={p.side.toUpperCase()} /> : null}
              </View>
              {p.pnl !== undefined ? (
                p.pnl === null ? (
                  <Text variant="secondary" color={colors.ink45}>
                    P&L unavailable
                  </Text>
                ) : (
                  <Price variant="value" tone={pnlTone(p.pnl)}>
                    {price(p.pnl)}
                  </Price>
                )
              ) : p.claimable ? (
                <Text variant="value">Claimable</Text>
              ) : null}
              <Text variant="secondarySm" color={colors.ink45} numberOfLines={1}>
                {p.detail}
              </Text>
            </SheetCard>
          </Press>
        ))}
      </ScrollView>
      {open ? (
        <Sheet
          title={open.asset.name}
          subtitle={[open.side?.toUpperCase(), open.detail].filter(Boolean).join(' · ')}
          onClose={() => setOpen(undefined)}
        >
          {kind === 'perps' ? (
            <>
              <View style={{ flexDirection: 'row', gap: space.s10 }}>
                <Button
                  style={{ flex: 1 }}
                  label="Close"
                  variant="secondary"
                  onPress={() => {
                    setOpen(undefined);
                    setOrder({ asset: open.asset, action: 'close' });
                  }}
                />
                <Button
                  style={{ flex: 1 }}
                  label="TP / SL"
                  variant="secondary"
                  onPress={() => {
                    setOpen(undefined);
                    setOrder({ asset: open.asset, action: 'tpsl' });
                  }}
                />
              </View>
              <Hedge
                asset={open.asset}
                onBuy={(asset, action) => {
                  setOpen(undefined);
                  setOrder({ asset, action });
                }}
              />
            </>
          ) : open.claimable ? (
            <Button
              label="Claim winnings"
              onPress={() => {
                setOpen(undefined);
                setOrder({ asset: open.asset, action: 'claim' });
              }}
            />
          ) : (
            <Text variant="body" color={colors.ink55}>
              Nothing to claim yet. Winnings appear here once the market resolves.
            </Text>
          )}
        </Sheet>
      ) : null}
      {order ? (
        <OrderSheet
          asset={order.asset}
          action={order.action}
          accepted={accepted}
          onClose={() => {
            setOrder(undefined);
            state.reload();
          }}
        />
      ) : null}
    </View>
  );
}
