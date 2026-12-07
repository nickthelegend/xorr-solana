/**
 * A listing's Backtest tab as a full report (2026-11-22), as deep as the strategy-report sites a buyer compares us with
 * and stricter about what each number is:
 *
 *   the KPI grid, the equity curve with its drawdown strip, long vs short, the profit structure (sums of per-trade
 *   returns, never passed off as the account's return), the spread of returns per trade, why trades ended, the longest
 *   runs, the walk-forward (tuned vs unseen vs as written), the luck verdict with the raw Sharpe beside the deflated one
 *   and the tries it counted, costs and assumptions one tap away, and the trades themselves only when the rules are open.
 *
 * Every figure is the server's (`GET /market/strategies/:id`: `backtest.metrics`, `.tradeStats`, `.drawdown`,
 * `.walkForward`, `.costs`, `luck`, `backtestTrades`). A part it did not send is said missing, never drawn as a zero.
 */
import React, { useState } from 'react';
import { View } from 'react-native';
import { day } from '@/format';
import { Icon } from '@/design/Icon';
import { EmptyLine, InfoButton, InfoSheet, Press, Text, colors, divider, pnlTone, radius, space } from '@/ui';
import type { BacktestTrade, StrategyDetail } from './api';
import { VERDICT_LABEL, VERDICT_MEANING, plainPct, ratio, returnPct } from './format';
import { VerdictEmblem } from './parts';
import { KV } from './flow';
import { EquityWithDrawdown, Histogram, ShareRow, SignedBars } from './charts';
import {
  EXIT_LABEL,
  basisLine,
  exitRows,
  holdText,
  inSampleShare,
  periodLine,
  profitFactorText,
  sideCells,
  structureRows,
  walkForwardRows,
} from './report';

// ── KPI tiles ──────────────────────────────────────────────────────────────────────────────────────────────────────

type KpiProps = { label: string; value: string; tone?: number; sub?: React.ReactNode; testID?: string };

/** One KPI: a label, the figure, and one line under it that says what it is made of. Green and red only for a return. */
export function Kpi({ label, value, tone, sub, testID }: KpiProps) {
  const t = tone === undefined ? 'neutral' : pnlTone(tone, 1);
  return (
    <View
      testID={testID}
      style={{ flex: 1, minWidth: 0, backgroundColor: colors.surfaceAlt, borderRadius: radius.tile, paddingVertical: space.s12, paddingHorizontal: space.s12, gap: space.s4 }}
    >
      <Text variant="label" numberOfLines={1}>
        {label}
      </Text>
      <Text
        variant="rowValue"
        color={t === 'up' ? colors.up : t === 'down' ? colors.down : colors.ink}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.75}
        style={{ fontSize: 18, lineHeight: 22 }}
      >
        {value}
      </Text>
      {sub === undefined ? null : typeof sub === 'string' ? (
        <Text variant="label" numberOfLines={2}>
          {sub}
        </Text>
      ) : (
        sub
      )}
    </View>
  );
}

/** Tiles two or three to a row; an odd last row keeps its tiles the width of the others. */
export function KpiGrid({ items, columns = 2 }: { items: KpiProps[]; columns?: 2 | 3 }) {
  const rows: KpiProps[][] = [];
  for (let i = 0; i < items.length; i += columns) rows.push(items.slice(i, i + columns));
  return (
    <View style={{ gap: space.s8 }}>
      {rows.map((row, r) => (
        <View key={r} style={{ flexDirection: 'row', gap: space.s8 }}>
          {row.map((k) => (
            <Kpi key={k.label} {...k} />
          ))}
          {Array.from({ length: columns - row.length }, (_, i) => (
            <View key={`pad-${i}`} style={{ flex: 1 }} />
          ))}
        </View>
      ))}
    </View>
  );
}

/** "✔ 4 · ✘ 14", drawn with the app's own check and cross rather than emoji. */
function WinsLosses({ wins, losses }: { wins: number; losses: number }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s4 }} accessible accessibilityLabel={`${wins} won, ${losses} lost`}>
      <Icon name="check" size={11} color={colors.up} strokeWidth={2.6} />
      <Text variant="label" color={colors.ink70} style={{ fontVariant: ['tabular-nums'] }}>
        {`${wins} won`}
      </Text>
      <Icon name="close" size={11} color={colors.down} strokeWidth={2.6} />
      <Text variant="label" color={colors.ink70} style={{ fontVariant: ['tabular-nums'] }}>
        {`${losses} lost`}
      </Text>
    </View>
  );
}

const known = (n: number | null | undefined): n is number => n !== null && n !== undefined && Number.isFinite(n);

const usdc = (n: number) => `${Math.round(n).toLocaleString('en-US')} USDC`;

/** The six KPIs a buyer reads first, for the Overview tab: the ones the stat tiles above it do not already show. */
export function overviewKpis(s: StrategyDetail): KpiProps[] {
  const b = s.backtest;
  if (!b) return [];
  const m = b.metrics;
  const ts = b.tradeStats ?? null;
  const wf = b.walkForward;
  const share = inSampleShare(b.range, wf?.splitAt);
  return [
    { label: 'Profit factor', value: profitFactorText(ts?.profitFactor, ts?.trades ?? m.trades, true), sub: known(ts?.expectancyPct) ? `${returnPct(ts?.expectancyPct, 2)} a trade` : undefined },
    { label: 'Sharpe', value: ratio(m.sharpe), sub: s.luck ? `${ratio(s.luck.deflatedSharpe)} deflated` : 'annualised' },
    { label: 'Trades', value: String(ts?.trades ?? m.trades), sub: ts ? <WinsLosses wins={ts.wins} losses={ts.losses} /> : `${plainPct(m.winRatePct, 0)} won` },
    ...(wf
      ? [{ label: share === null ? 'Unseen part' : `Unseen ${100 - share}%`, value: returnPct(wf.outOfSample.totalReturnPct), tone: wf.outOfSample.totalReturnPct, sub: 'not tuned on' }]
      : s.luck
        ? [{ label: 'Unseen part', value: returnPct(s.luck.oosReturn), tone: s.luck.oosReturn, sub: 'not tuned on' }]
        : []),
    { label: 'A year', value: returnPct(m.cagrPct), tone: m.cagrPct, sub: 'compounded' },
    { label: 'Time in market', value: plainPct(m.exposurePct, 0), sub: 'of the period' },
  ];
}

// ── The report ─────────────────────────────────────────────────────────────────────────────────────────────────────

function Section({ title, info, onInfo, children, line }: { title: string; info?: string; onInfo?: () => void; line?: string | null; children: React.ReactNode }) {
  return (
    <View style={{ gap: space.s10 }}>
      <View style={{ gap: space.s2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 32, gap: space.s8 }}>
          <Text variant="section" style={{ flex: 1 }}>
            {title}
          </Text>
          {onInfo ? <InfoButton onPress={onInfo} accessibilityLabel={info ?? `About ${title}`} /> : null}
        </View>
        {line ? (
          <Text variant="meta" numberOfLines={2}>
            {line}
          </Text>
        ) : null}
      </View>
      {children}
    </View>
  );
}

const SHOWN_TRADES = 12;

export function BacktestTab({ s }: { s: StrategyDetail }) {
  const [sheet, setSheet] = useState<'costs' | 'luck' | null>(null);
  const [allTrades, setAllTrades] = useState(false);
  const b = s.backtest;
  if (!b) return <EmptyLine title="No backtest of these rules" />;
  const m = b.metrics;
  const ts = b.tradeStats ?? null;
  const wf = b.walkForward;
  const luck = s.luck;
  const share = inSampleShare(b.range, wf?.splitAt);
  const startEq = b.equity[0]?.[1];
  const endEq = b.equity[b.equity.length - 1]?.[1];
  const hold = holdText(ts?.avgBars, b.timeframe);
  const basis = basisLine(ts, m.trades);
  const trades = s.backtestTrades;
  const shownTrades = trades ? [...trades].reverse().slice(0, allTrades ? trades.length : SHOWN_TRADES) : [];
  const winRateSub =
    ts && (ts.avgWinPct !== null || ts.avgLossPct !== null) ? `${returnPct(ts.avgWinPct, 1)} win · ${returnPct(ts.avgLossPct, 1)} loss` : 'of closed trades';

  return (
    <View style={{ gap: space.s24, paddingTop: space.s4 }}>
      {/* What it ran on, with the costs and the assumptions one tap away. */}
      <Press
        accessibilityRole="button"
        accessibilityLabel="Costs and assumptions"
        onPress={() => setSheet('costs')}
        style={{ flexDirection: 'row', alignItems: 'center', gap: space.s8, minHeight: 44 }}
      >
        <View style={{ flex: 1, minWidth: 0, gap: space.s2 }}>
          <Text variant="rowTitle" numberOfLines={1}>
            {`${b.range.bars.toLocaleString('en-US')} × ${b.timeframe} bars`}
          </Text>
          <Text variant="meta" numberOfLines={1}>
            {`${day(b.range.from)} – ${day(b.range.to)} · ${b.instrument}${b.closeOnly ? ' · closes only' : ''}`}
          </Text>
        </View>
        <Text variant="label" color={colors.ink70}>
          Costs
        </Text>
        <InfoButton onPress={() => setSheet('costs')} accessibilityLabel="Costs and assumptions" />
      </Press>

      <View style={{ gap: space.s8 }}>
        <KpiGrid
          items={[
            {
              label: 'Net return',
              value: returnPct(m.totalReturnPct, 2),
              tone: m.totalReturnPct,
              sub: startEq !== undefined && endEq !== undefined ? `${usdc(startEq)} → ${Math.round(endEq).toLocaleString('en-US')}` : 'of the account',
              testID: 'report-net',
            },
            { label: 'A year, compounded', value: returnPct(m.cagrPct, 1), tone: m.cagrPct, sub: 'CAGR' },
            { label: 'Max drawdown', value: plainPct(m.maxDrawdownPct), sub: 'below the high' },
            {
              label: 'Trades',
              value: `${ts?.trades ?? m.trades} trade${(ts?.trades ?? m.trades) === 1 ? '' : 's'}`,
              sub: ts ? <WinsLosses wins={ts.wins} losses={ts.losses} /> : undefined,
            },
            { label: 'Win rate', value: plainPct(m.winRatePct, 1), sub: winRateSub },
            {
              label: 'Profit factor',
              value: profitFactorText(ts?.profitFactor, ts?.trades ?? m.trades),
              sub: known(ts?.expectancyPct) ? `${returnPct(ts?.expectancyPct, 2)} a trade on margin` : undefined,
            },
            { label: 'Sharpe', value: ratio(m.sharpe), sub: 'annualised' },
            { label: 'Sortino', value: ratio(m.sortino), sub: 'downside only' },
            { label: 'Exposure', value: plainPct(m.exposurePct, 1), sub: 'of the period in a trade' },
            { label: 'Avg hold', value: hold.bars, sub: hold.time ?? undefined },
          ]}
        />
        {basis ? <Text variant="meta">{basis}</Text> : null}
      </View>

      {b.equity.length > 1 ? (
        <Section title="Equity and drawdown">
          <EquityWithDrawdown equity={b.equity} drawdown={b.drawdown} />
        </Section>
      ) : null}

      {ts ? (
        <Section title="Long vs short" line="Returns per trade, on margin. A sum adds them up; it is not the account’s return.">
          <SideTable s={s} />
        </Section>
      ) : null}

      {ts ? (
        <Section title="Profit structure" line={`Sums of trade returns, on margin. The account itself returned ${returnPct(m.totalReturnPct, 2)}.`}>
          <SignedBars rows={structureRows(ts.structure)} />
        </Section>
      ) : null}

      {ts && ts.distribution.length > 0 ? (
        <Section
          title="Return per trade"
          line={`${ts.trades} trade${ts.trades === 1 ? '' : 's'}${ts.basis === 'latest' ? ', the latest' : ''} · best ${returnPct(ts.bestPct, 2)} · worst ${returnPct(ts.worstPct, 2)}`}
        >
          <Histogram distribution={ts.distribution} />
        </Section>
      ) : null}

      {ts ? (
        <Section title="Why trades ended">
          <View>
            {exitRows(ts.exits).map((r, i, all) => (
              <ShareRow key={r.kind} label={r.label} value={`${r.count} trade${r.count === 1 ? '' : 's'}`} share={r.share} last={i === all.length - 1} />
            ))}
          </View>
        </Section>
      ) : null}

      {ts ? (
        <Section title="Streaks">
          <View>
            <KV label="Longest winning run" value={`${ts.maxWinStreak} trade${ts.maxWinStreak === 1 ? '' : 's'}`} />
            <KV label="Longest losing run" value={`${ts.maxLossStreak} trade${ts.maxLossStreak === 1 ? '' : 's'}`} last />
          </View>
        </Section>
      ) : null}

      {wf ? (
        <Section
          title="Walk-forward"
          line={`${wf.variantsSwept} variant${wf.variantsSwept === 1 ? '' : 's'} swept on the tuned part · ${wf.chosenIsAsWritten ? 'tuning kept the rules as written' : 'tuning picked another version'}`}
        >
          <View>
            {walkForwardRows(wf, share).map((r, i, all) => (
              <View
                key={r.key}
                style={[{ flexDirection: 'row', alignItems: 'center', gap: space.s12, minHeight: 64, paddingVertical: space.s10 }, i === all.length - 1 ? null : divider]}
              >
                <View style={{ flex: 1, minWidth: 0, gap: space.s2 }}>
                  <Text variant="rowTitle" numberOfLines={1}>
                    {r.label}
                  </Text>
                  <Text variant="meta" numberOfLines={1}>
                    {`${day(r.m.from)} – ${day(r.m.to)}`}
                  </Text>
                  <Text variant="meta" numberOfLines={1}>
                    {periodLine(r.m)}
                  </Text>
                </View>
                <Text variant="rowValue" color={pnlTone(r.m.totalReturnPct, 1) === 'up' ? colors.up : pnlTone(r.m.totalReturnPct, 1) === 'down' ? colors.down : colors.ink}>
                  {returnPct(r.m.totalReturnPct, 2)}
                </Text>
              </View>
            ))}
          </View>
        </Section>
      ) : null}

      {luck ? (
        <Section title="Luck" onInfo={() => setSheet('luck')} info="What the luck verdict means">
          <View style={{ gap: space.s14 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s12 }}>
              <VerdictEmblem verdict={luck.verdict} size={48} />
              <View style={{ flex: 1, minWidth: 0, gap: space.s2 }}>
                <Text variant="rowTitle" color={luck.verdict === 'likely luck' ? colors.warn : colors.ink}>
                  {VERDICT_LABEL[luck.verdict]}
                </Text>
                <Text variant="meta" numberOfLines={3}>
                  {luck.why.replace('{n}', String(luck.variantsTried))}
                </Text>
              </View>
            </View>
            <View style={{ flexDirection: 'row', gap: space.s8 }}>
              <Kpi label="Raw Sharpe" value={ratio(m.sharpe)} sub="as backtested" />
              <Kpi label="Deflated" value={ratio(luck.deflatedSharpe)} sub="after the tries" />
              <Kpi label="Tries" value={`${luck.variantsTried}`} sub={`version${luck.variantsTried === 1 ? '' : 's'} counted`} />
            </View>
          </View>
        </Section>
      ) : null}

      <Section title="Trades" line={trades && trades.length < m.trades ? `The latest ${trades.length} of ${m.trades}` : null}>
        {trades && trades.length > 0 ? (
          <View>
            {shownTrades.map((t, i) => (
              <TradeRow key={`${t.entryT}-${i}`} t={t} last={i === shownTrades.length - 1} />
            ))}
            {trades.length > SHOWN_TRADES ? (
              <Press
                accessibilityRole="button"
                accessibilityLabel={allTrades ? 'Show fewer trades' : `Show all ${trades.length} trades`}
                onPress={() => setAllTrades((x) => !x)}
                style={{ minHeight: 48, justifyContent: 'center' }}
              >
                <Text variant="button" color={colors.accent}>
                  {allTrades ? 'Show fewer' : `Show all ${trades.length}`}
                </Text>
              </Press>
            ) : null}
          </View>
        ) : trades ? (
          <EmptyLine title="No trade in the backtest" />
        ) : (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s10, minHeight: 52 }} accessible accessibilityLabel={`The ${m.trades} trades are sealed`}>
            <Icon name="key" size={16} color={colors.ink70} strokeWidth={2.2} />
            <Text variant="body" color={colors.ink55} style={{ flex: 1 }}>
              Sealed with the rules
            </Text>
            <Text variant="rowValue">{`${m.trades} trade${m.trades === 1 ? '' : 's'}`}</Text>
          </View>
        )}
      </Section>

      {sheet === 'costs' ? (
        <InfoSheet title="Costs and assumptions" onClose={() => setSheet(null)} lines={b.costs.assumptions}>
          <View>
            <KV label="Fee, each side" value={plainPct(b.costs.feePct, 3)} />
            <KV label="Slippage, each side" value={plainPct(b.costs.slippagePct, 2)} />
            <KV label="Funding" value={b.costs.fundingSource ? 'Venue’s hourly rate' : 'None (spot)'} last={!b.costs.liquidation} />
          </View>
          {b.costs.liquidation ? <Text variant="meta">{b.costs.liquidation}</Text> : null}
          <Text variant="meta">{`${b.source}${b.costs.fundingSource ? ` · ${b.costs.fundingSource}` : ''}`}</Text>
        </InfoSheet>
      ) : null}
      {sheet === 'luck' && luck ? (
        <InfoSheet
          title={VERDICT_LABEL[luck.verdict]}
          lines={[
            VERDICT_MEANING[luck.verdict],
            'The deflated Sharpe is the chance the true Sharpe is above zero once every version tried is counted.',
            `Sharpe luck alone could reach here: ${ratio(luck.luckBenchmarkSharpe, 3)}.`,
            'Past performance says nothing about tomorrow.',
          ]}
          onClose={() => setSheet(null)}
        />
      ) : null}
    </View>
  );
}

const COL = { flex: 1, textAlign: 'right' as const, fontVariant: ['tabular-nums' as const] };

/** All, long and short in four columns: trades, win rate, the average trade and the sum of trade returns. */
function SideTable({ s }: { s: StrategyDetail }) {
  const ts = s.backtest?.tradeStats;
  if (!ts) return null;
  const all = {
    trades: String(ts.trades),
    winRate: ts.trades ? plainPct((ts.wins / ts.trades) * 100, 0) : '—',
    avg: returnPct(ts.expectancyPct, 2),
    sum: returnPct(ts.structure.netSumPct, 1),
  };
  const rows = [
    { key: 'All', cells: all, tone: ts.structure.netSumPct },
    { key: 'Long', cells: sideCells(ts.long), tone: ts.long.trades ? ts.long.netSumPct : undefined },
    { key: 'Short', cells: sideCells(ts.short), tone: ts.short.trades ? ts.short.netSumPct : undefined },
  ];
  const toneOf = (n: number | undefined) => (n === undefined ? colors.ink55 : pnlTone(n, 1) === 'up' ? colors.up : pnlTone(n, 1) === 'down' ? colors.down : colors.ink);
  return (
    <View>
      <View style={[{ flexDirection: 'row', alignItems: 'center', minHeight: 28 }, divider]}>
        <View style={{ width: 52 }} />
        <Text variant="label" style={COL}>
          Trades
        </Text>
        <Text variant="label" style={COL}>
          Win rate
        </Text>
        <Text variant="label" style={COL}>
          Avg trade
        </Text>
        <Text variant="label" style={COL}>
          Sum
        </Text>
      </View>
      {rows.map((r, i) => (
        <View
          key={r.key}
          accessible
          accessibilityLabel={`${r.key}: ${r.cells.trades} trades, win rate ${r.cells.winRate}, average ${r.cells.avg}, sum ${r.cells.sum}`}
          style={[{ flexDirection: 'row', alignItems: 'center', minHeight: 48 }, i === rows.length - 1 ? null : divider]}
        >
          <Text variant="rowTitle" style={{ width: 52 }} color={r.cells.trades === '0' ? colors.ink55 : colors.ink}>
            {r.key}
          </Text>
          <Text variant="rowValue" style={COL} color={r.cells.trades === '0' ? colors.ink55 : colors.ink}>
            {r.cells.trades}
          </Text>
          <Text variant="rowValue" style={COL} color={r.cells.winRate === '—' ? colors.ink55 : colors.ink}>
            {r.cells.winRate}
          </Text>
          <Text variant="rowValue" style={COL} color={toneOf(r.cells.avg === '—' ? undefined : r.tone)}>
            {r.cells.avg}
          </Text>
          <Text variant="rowValue" style={COL} color={toneOf(r.cells.sum === '—' ? undefined : r.tone)}>
            {r.cells.sum}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** One backtest trade: the side and why it ended, when it ran and how long, and its return on margin. */
function TradeRow({ t, last }: { t: BacktestTrade; last: boolean }) {
  const tone = pnlTone(t.netPct, 1);
  return (
    <View
      accessible
      accessibilityLabel={`${t.side === 'long' ? 'Long' : 'Short'}, ${EXIT_LABEL[t.exit]}, ${returnPct(t.netPct, 2)} on margin`}
      style={[{ flexDirection: 'row', alignItems: 'center', gap: space.s12, minHeight: 60, paddingVertical: space.s8 }, last ? null : divider]}
    >
      <View style={{ flex: 1, minWidth: 0, gap: space.s2 }}>
        <Text variant="rowTitle" numberOfLines={1}>
          {`${t.side === 'long' ? 'Long' : 'Short'} · ${EXIT_LABEL[t.exit]}`}
        </Text>
        <Text variant="meta" numberOfLines={1}>
          {`${day(t.entryT)} – ${day(t.exitT)} · ${t.bars} bar${t.bars === 1 ? '' : 's'}`}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end', gap: space.s2 }}>
        <Text variant="rowValue" color={tone === 'up' ? colors.up : tone === 'down' ? colors.down : colors.ink}>
          {returnPct(t.netPct, 2)}
        </Text>
        <Text variant="meta">{`fees ${plainPct(t.feesPct, 2)}`}</Text>
      </View>
    </View>
  );
}
