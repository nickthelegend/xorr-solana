/**
 * The five tabs of a Strategy Market listing (2026-11-20): Overview, Backtest, Live record, Verify and Copiers.
 *
 * Each reads the executor's own answers: the listing (`GET /market/strategies/:id`), the verifier (`/verify`, which
 * recomputes the hash chain and reads each Solana anchor back) and who copies it (`/subscribers`). A part the server
 * did not send is said to be missing, never drawn as a zero.
 */
import React, { useState } from 'react';
import { Linking, View } from 'react-native';
import { activeChain } from '@/chain';
import { day, when } from '@/format';
import { Icon } from '@/design/Icon';
import { useAsync } from '@/data/useAsync';
import { NotSignedIn } from '@/data/apiError';
import {
  Button,
  EmptyLine,
  InlineError,
  MiniBadge,
  Placeholder,
  Press,
  Sheet,
  Text,
  WalletMark,
  colors,
  divider,
  money,
  signIn,
  space,
} from '@/ui';
import { strategyMarket, type StrategyDetail, type Verification } from './api';
import {
  explorerTx,
  priceLabel,
  priceSplit,
  returnPct,
  shortHash,
  signalLine,
} from './format';
import { RuleChips } from './parts';
import { KV } from './flow';
import { KpiGrid, overviewKpis } from './DetailTabsBacktest';

export type DetailTab = 'overview' | 'backtest' | 'record' | 'verify' | 'copiers';

const rpcUrl = () => activeChain.rpcUrls.default.http[0] ?? '';

/**
 * The backtest's six most telling KPIs, then the price, XORR's share of it and the creator's, then what it trades, then
 * its rules or their sealed commitment.
 */
export function OverviewTab({ s, leverage }: { s: StrategyDetail; leverage?: number }) {
  const split = priceSplit(s.price, s.marketFeePct);
  const kpis = overviewKpis(s);
  return (
    <View>
      {kpis.length > 0 ? (
        <View style={{ paddingTop: space.s4, paddingBottom: space.s12 }}>
          <KpiGrid items={kpis} columns={3} />
        </View>
      ) : null}
      <KV label="Price" value={priceLabel(s.price)} strong />
      {split?.kind === 'monthly' ? (
        <>
          <KV label={`XORR fee (${split.marketFeePct}%)`} value={`${money(split.marketFee)} a month`} />
          <KV label="Creator gets" value={`${money(split.creatorGets)} a month`} />
        </>
      ) : split?.kind === 'performance' ? (
        <>
          <KV label={`XORR fee (${split.marketFeePct}% of it)`} value={`${split.marketFeePctOfProfit}% of profit`} />
          <KV label="Creator gets" value={`${split.creatorGetsPct}% of profit`} />
        </>
      ) : null}
      <KV label="Trades" value={s.instrument.label} />
      <KV label="Side" value={`${s.side === 'short' ? 'Short' : 'Long'}${leverage && leverage > 1 ? ` · ${leverage}×` : ''}`} />
      <KV label="Bars" value={s.timeframe} />
      <KV label="Listed" value={s.firstListedAt ? day(Date.parse(s.firstListedAt)) : 'Not yet'} />
      <KV label="Made by" value={s.author.isYou ? 'You' : `${s.author.wallet ?? 'Unknown'}${s.author.agent ? ' · agent' : ''}`} last={!!s.rules} />
      {s.rules ? (
        <View style={{ paddingTop: space.s16, gap: space.s12 }}>
          <Text variant="section">{s.author.isYou && s.sealed ? 'Rules · only you see these' : 'Rules'}</Text>
          <RuleChips rules={s.rules} />
        </View>
      ) : (
        <>
          <KV label="Rules" value="Sealed" />
          <KV label="Rules commitment" value={shortHash(s.commitment, 8, 6)} last />
        </>
      )}
    </View>
  );
}

export { BacktestTab } from './DetailTabsBacktest';

type Proof = { data?: Verification; error?: Error; loading: boolean; reload: () => void };

/** The newest anchor the verifier read back and found matching: every signal up to it is on Solana. */
function anchoredUpTo(v: Verification | undefined): { seq: number; signature: string; cluster: string; url?: string } | null {
  const hit = v?.anchors.find((a) => a.status === 'match' || (a.status === undefined && a.ok));
  return hit ? { seq: hit.seq, signature: hit.signature, cluster: hit.cluster, url: hit.explorerUrl } : null;
}

/** Every signal on the forward record, newest first, each with its hash receipt and the Solana anchor that covers it. */
export function RecordTab({ s, proof }: { s: StrategyDetail; proof: Proof }) {
  const [open, setOpen] = useState<number | null>(null);
  const signals = [...s.signals].reverse();
  const anchor = anchoredUpTo(proof.data);
  const fwd = s.forward;
  const prevOf = new Map((proof.data?.signals ?? []).map((x) => [x.seq, x.prevHash]));
  const chosen = open === null ? undefined : s.signals.find((x) => x.seq === open);
  // An anchor was written over this signal but this cluster cannot read it back (reset or pruned): said so, not hidden.
  const written = chosen ? proof.data?.anchors.find((x) => x.seq >= chosen.seq) : undefined;
  return (
    <View>
      {fwd.open ? (
        <KV
          label={`Open ${fwd.open.side}`}
          value={fwd.open.unrealisedPct !== null ? `${returnPct(fwd.open.unrealisedPct)} on margin` : `in at ${money(fwd.open.entryPrice)}`}
          tone={fwd.open.unrealisedPct ?? undefined}
          strong
        />
      ) : null}
      {signals.length === 0 ? (
        <EmptyLine title="Nothing on the record yet" />
      ) : (
        signals.map((sig, i) => {
          const covered = anchor !== null && sig.seq <= anchor.seq;
          return (
            <Press
              key={sig.seq}
              accessibilityRole="button"
              accessibilityLabel={`Signal ${sig.seq}: ${signalLine(sig.kind, sig.body)}. Open its receipt.`}
              onPress={() => setOpen(sig.seq)}
              style={[{ flexDirection: 'row', alignItems: 'center', gap: space.s12, minHeight: 64, paddingVertical: space.s10 }, i === signals.length - 1 ? null : divider]}
            >
              <Text variant="label" style={{ width: 30 }}>
                {`#${sig.seq}`}
              </Text>
              <View style={{ flex: 1, minWidth: 0, gap: space.s2 }}>
                <Text variant="rowTitle" numberOfLines={1}>
                  {signalLine(sig.kind, sig.body)}
                </Text>
                <Text variant="meta" numberOfLines={1}>
                  {when(Date.parse(sig.at))}
                </Text>
              </View>
              <MiniBadge
                label={
                  covered
                    ? 'On Solana'
                    : !proof.data
                      ? 'Checking'
                      : proof.data.anchors.some((x) => x.seq >= sig.seq)
                        ? 'Unreadable here'
                        : 'Not anchored yet'
                }
              />
            </Press>
          );
        })
      )}
      {chosen ? (
        <Sheet title={`Receipt · signal ${chosen.seq}`} subtitle={signalLine(chosen.kind, chosen.body)} onClose={() => setOpen(null)}>
          <View>
            <KV label="Time" value={new Date(chosen.at).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })} />
            {typeof chosen.body.price === 'number' ? <KV label="Price" value={money(chosen.body.price)} /> : null}
            {typeof chosen.body.priceSource === 'string' ? <KV label="Price from" value={chosen.body.priceSource} /> : null}
            {typeof chosen.body.netPct === 'number' ? <KV label="Result on margin" value={returnPct(chosen.body.netPct, 2)} tone={chosen.body.netPct} /> : null}
            <KV label="Hash" value={shortHash(chosen.hash, 10, 8)} />
            <KV label="Previous hash" value={prevOf.has(chosen.seq) ? shortHash(prevOf.get(chosen.seq), 10, 8) : '—'} />
            <KV
              label="Anchor"
              value={
                anchor && chosen.seq <= anchor.seq
                  ? `${shortHash(anchor.signature, 6, 6)} · signal ${anchor.seq}`
                  : written
                    ? `${shortHash(written.signature, 6, 6)} · unreadable here`
                    : 'Not anchored yet'
              }
              last
            />
          </View>
          {anchor && chosen.seq <= anchor.seq ? (
            <Button
              label="Open the anchor on Explorer"
              variant="secondary"
              style={{ marginTop: space.s16 }}
              onPress={() => void Linking.openURL(anchor.url ?? explorerTx(anchor.signature, anchor.cluster, rpcUrl()))}
            />
          ) : null}
        </Sheet>
      ) : null}
    </View>
  );
}

const ANCHOR_WORD: Record<string, string> = { match: 'Matches', not_found: 'Not readable here', mismatch: 'Does not match' };

/** The verifier's answer: the chain recomputed from genesis, and each Solana anchor read back and compared. */
export function VerifyTab({ proof }: { proof: Proof }) {
  const v = proof.data;
  return (
    <View style={{ gap: space.s4 }}>
      {proof.error && !v ? (
        <InlineError error={proof.error} onRetry={proof.reload} label="The verifier" />
      ) : !v || proof.loading ? (
        <View style={{ gap: space.s8 }}>
          <Placeholder height={52} />
          <Placeholder height={52} />
          <Placeholder height={52} />
        </View>
      ) : (
        <>
          <View style={{ flexDirection: 'row', gap: space.s10, alignItems: 'flex-start', paddingVertical: space.s8 }}>
            <View style={{ paddingTop: space.s2 }}>
              <Icon name={v.ok ? 'check' : 'warning'} size={16} color={v.ok ? colors.ink : colors.warn} strokeWidth={2.4} />
            </View>
            <Text variant="body" style={{ flex: 1 }} numberOfLines={4}>
              {v.verdict}
            </Text>
          </View>
          <KV
            label="Chain from genesis"
            value={v.chain.ok ? `${v.chain.length} hash${v.chain.length === 1 ? ' checks' : 'es check'}` : `Broken at ${v.chain.brokenAt ?? '?'}`}
          />
          <KV label="Head" value={shortHash(v.chain.head, 8, 6)} />
          <KV label="Rules commitment" value={shortHash(v.rulesCommitment, 8, 6)} />
          {v.cluster ? <KV label="Read from" value={`${v.cluster.key.replace('solana-', '')} · ${v.cluster.rpcHost}`} last={v.anchors.length === 0} /> : null}
          {v.anchors.length === 0 ? (
            <EmptyLine title="No anchor written yet" />
          ) : (
            v.anchors.map((a, i) => {
              const status = a.status ?? (a.ok ? 'match' : 'not_found');
              return (
                <Press
                  key={`${a.signature}-${i}`}
                  accessibilityRole="link"
                  accessibilityLabel={`Anchor at signal ${a.seq}: ${ANCHOR_WORD[status]}. Open on Solana Explorer.`}
                  onPress={() => void Linking.openURL(a.explorerUrl ?? explorerTx(a.signature, a.cluster, rpcUrl()))}
                  style={[{ paddingVertical: space.s12, gap: space.s4 }, i === v.anchors.length - 1 ? null : divider]}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s8 }}>
                    <Icon name={status === 'match' ? 'check' : 'warning'} size={14} color={status === 'match' ? colors.ink : colors.warn} strokeWidth={2.4} />
                    <Text variant="rowTitle" style={{ flex: 1 }} numberOfLines={1}>
                      {`Signal ${a.seq}${a.slot !== null ? ` · slot ${a.slot.toLocaleString('en-US')}` : ''}`}
                    </Text>
                    <Text variant="meta" color={status === 'match' ? colors.ink : colors.ink55}>
                      {ANCHOR_WORD[status]}
                    </Text>
                    <Icon name="external" size={13} color={colors.ink55} />
                  </View>
                  {/* The verdict above already says why an anchor cannot be read here; a mismatch is evidence, so it shows its own. */}
                  {status !== 'mismatch' ? null : (
                    <Text variant="meta" numberOfLines={3}>
                      {a.detail}
                    </Text>
                  )}
                  <Text variant="meta" color={colors.ink45} numberOfLines={1}>
                    {`${shortHash(a.signature, 10, 8)} · ${when(Date.parse(a.recordedAt))}`}
                  </Text>
                </Press>
              );
            })
          )}
          <Button label="Check again" variant="secondary" onPress={proof.reload} style={{ marginTop: space.s12 }} />
        </>
      )}
    </View>
  );
}

/** Who copies it: short wallets and agent names, never budgets. */
export function CopiersTab({ id }: { id: string }) {
  const subs = useAsync(() => strategyMarket.subscribers(id), [id]);
  if (subs.error instanceof NotSignedIn) return <EmptyLine title="Sign in to see who copies it" action="Sign in" onAction={signIn} />;
  if (subs.error && !subs.data) return <InlineError error={subs.error} onRetry={subs.reload} label="Copiers" />;
  if (!subs.data) return <Placeholder height={64} />;
  const d = subs.data;
  if (d.total === 0) return <EmptyLine title="No one copies it yet" />;
  return (
    <View>
      <Text variant="meta" style={{ paddingVertical: space.s8 }}>
        {`${d.total} copying · ${d.agents} by agent${d.agents === 1 ? '' : 's'}`}
      </Text>
      {d.subscribers.map((x, i) => (
        <View
          key={`${x.wallet}-${x.since}-${i}`}
          style={[{ flexDirection: 'row', alignItems: 'center', gap: space.s12, minHeight: 60, paddingVertical: space.s8 }, i === d.subscribers.length - 1 ? null : divider]}
        >
          <WalletMark address={x.wallet ?? `copier-${i}`} size={36} />
          <View style={{ flex: 1, minWidth: 0, gap: space.s2 }}>
            <Text variant="rowTitle" numberOfLines={1}>
              {`${x.wallet ?? 'A wallet'}${x.isYou ? ' · you' : ''}`}
            </Text>
            <Text variant="meta" numberOfLines={1}>
              {x.agent ? `Agent · ${x.agent}` : 'Person'}
            </Text>
          </View>
          <Text variant="meta">{`since ${day(Date.parse(x.since))}`}</Text>
        </View>
      ))}
    </View>
  );
}
