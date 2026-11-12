import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { shellApi } from '@/shell/api';
import { api } from '@/data/api';
import { useAsync } from '@/data/useAsync';
import { useFreshOnReturn } from '@/data/useFreshOnReturn';
import { useStore } from '@/state/store';
import { Button, ErrorState, Text, colors, space, price } from '@/ui';
import { OrderSheet } from './OrderSheet';
import { venueName, type Asset, type Action } from './model';
import { eligibilityHeaders } from './api';
import { Hedge } from './Hedge';
type Position = { asset: Asset; detail: string; claimable?: boolean };
export function TradePositions({
  kind,
  accepted = false,
  source = 'pmamm',
  title = 'Positions',
}: {
  kind: 'perps' | 'predict';
  accepted?: boolean;
  source?: string;
  title?: string;
}) {
  const owner = useStore((s) => s.wallet?.address);
  const [order, setOrder] = useState<{ asset: Asset; action: Action }>();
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
                detail: `${p.side} · ${venueName(venue)} · ${p.unrealizedPnlUsd == null ? 'P&L unavailable' : price(p.unrealizedPnlUsd)}`,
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
            }>(`/predict/pmamm/positions?owner=${encodeURIComponent(owner)}`);
            for (const p of r.data)
              positions.push({
                asset: { kind, market: p.market, name: p.name, venue },
                detail: `YES ${Number(p.yesRaw) / 1e6} · NO ${Number(p.noRaw) / 1e6}`,
                claimable: BigInt(p.claimableUsdcRaw) > 0n,
              });
          } else {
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
                detail: `${p.isYes ? 'YES' : 'NO'} · ${Number(p.contractsMicro) / 1e6} contracts`,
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
  }, [owner, kind, source, accepted]);
  useFreshOnReturn(state);
  const rows = state.loading ? [] : (state.data?.flatMap((v) => v.positions) ?? []);
  return (
    <View style={{ gap: space.s8 }}>
      <Text variant="cardTitle">{title}</Text>
      {state.loading ? (
        <Text variant="secondary">Reading positions…</Text>
      ) : !owner ? (
        <Text variant="secondary" color={colors.ink55}>
          Connect a wallet to see positions.
        </Text>
      ) : !state.error && !rows.length && !state.data?.some((v) => v.error) ? (
        <Text variant="secondary" color={colors.ink55}>
          No positions reported.
        </Text>
      ) : null}
      {state.error ? <ErrorState error={state.error} onRetry={state.reload} /> : null}
      {!state.loading
        ? state.data
            ?.filter((v) => v.error)
            .map((v) => (
              <View key={v.venue}>
                <Text variant="secondary">{venueName(v.venue)} positions</Text>
                <ErrorState error={v.error!} onRetry={state.reload} />
              </View>
            ))
        : null}
      <ScrollView horizontal contentContainerStyle={{ gap: space.s20 }}>
        {rows.map((p, i) => (
          <View
            key={`${p.asset.venue}:${p.asset.market}:${i}`}
            style={{ maxWidth: 285, gap: space.s8 }}
          >
            <Text variant="rowPrimary" numberOfLines={2}>
              {p.asset.name}
            </Text>
            <Text variant="secondarySm">{p.detail}</Text>
            {kind === 'perps' ? (
              <>
                <Button
                  label="Close position"
                  variant="ghost"
                  onPress={() => setOrder({ asset: p.asset, action: 'close' })}
                />
                <Button
                  label="Manage TP / SL"
                  variant="ghost"
                  onPress={() => setOrder({ asset: p.asset, action: 'tpsl' })}
                />
                <Hedge asset={p.asset} onBuy={(asset, action) => setOrder({ asset, action })} />
              </>
            ) : p.claimable ? (
              <Button label="Claim" onPress={() => setOrder({ asset: p.asset, action: 'claim' })} />
            ) : (
              <Text variant="secondarySm">Nothing claimable yet.</Text>
            )}
          </View>
        ))}
      </ScrollView>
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
