/**
 * The compact call row (LAYOUT-BLUEPRINT §10), for the asset, meme and prediction pages' Calls tab and a trader's
 * profile: the caller's mark, "LONG SOL 3×" over "caller · crew · 2h", and the move since the call as a filled pill.
 */
import React from 'react';
import { useRouter } from 'expo-router';
import { useCachedAsync } from '@/data/cache';
import { ListRow, WalletMark, percent, pnlTone } from '@/ui';
import { callTitle, crewApi, since, type FeedCall } from './api';
import { callMove } from './callMove';
import { useCallPrices } from './useCallPrices';

export function CallRow({ call: m, now }: { call: FeedCall; now: number | null }) {
  const router = useRouter();
  const move = m.call ? callMove(m.call, now) : null;
  return (
    <ListRow
      mark={<WalletMark address={m.author.wallet} size={32} />}
      title={m.call ? callTitle(m.call) : (m.text ?? '')}
      meta={`${m.author.walletShort} · ${m.crew.name} · ${since(m.createdAt)}`}
      change={move === null ? null : { label: percent(move), tone: pnlTone(move, 1) }}
      onPress={() => router.push({ pathname: '/crew/[id]', params: { id: m.crew.id } })}
      accessibilityLabel={`${m.call ? callTitle(m.call) : 'Call'} by ${m.author.walletShort} in ${m.crew.name}`}
    />
  );
}

/** The calls on one market in the person's crews, newest first, each priced now. */
export function useMarketCalls(kind: string, market: string) {
  const feed = useCachedAsync('home:crew-feed', () => crewApi.feed(), []);
  const price = useCallPrices();
  // A perp call names its base ("SOL") where a venue may list "SOL-PERP": they are the same market.
  const key = (k: string, m: string) => (k === 'perps' ? m.replace(/[-/].*$/, '').toUpperCase() : m);
  const calls = (feed.data?.calls ?? []).filter(
    (c) => c.call && c.call.kind === kind && key(kind, c.call.market) === key(kind, market),
  );
  return { calls, price, loading: feed.loading, error: feed.error, reload: feed.reload };
}
