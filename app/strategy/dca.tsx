/**
 * DCA setup — PLAN.md 9.4. The headline feature of the pivot, and tier 1 of the ladder.
 *
 * White sheet, built from screen 14's ticket pattern (amount keypad + segmented controls)
 * plus a "next 3 runs" preview. One primary CTA.
 *
 * §1.2: "Buy $50 of WETH every Monday is verifiable by a user with no trading knowledge."
 * The next-runs preview exists so that verification is possible at the moment of setup,
 * not after the fact.
 */
import React from 'react';
import { ScrollView, View } from 'react-native';
import { useGoBack } from '@/nav/useGoBack';
import {
  Button,
  CloseButton,
  Eyebrow,
  FailureNote,
  Fill,
  Keypad,
  Price,
  Screen,
  Segmented,
  Pill,
  PillRow,
  Text,
  colors,
  money,
  radius,
  size,
  space,
  SignInButton,
} from '@/ui';
import { keypadPress } from '@/state/derived';
import { AMOUNT_DECIMALS } from '@/markets/amount';
import { CADENCES, phrase, useRecurringBuy } from '@/strategies/useRecurringBuy';
import { useDesktop } from '@/desktop/useDesktop';
import { WebRecurringBuy } from '@/web/agent/WebRecurringBuy';

/** A desktop window opens it as a dialog (`src/web/agent`); a phone keeps this sheet. */
export default function DcaRoute() {
  return useDesktop() ? <WebRecurringBuy /> : <DcaSetup />;
}

/** The form and the create live in `useRecurringBuy`, shared with the desktop dialog. */
function DcaSetup() {
  const goBack = useGoBack();
  const { amount, setAmount, cadence, setCadence, options, symbol, symbolNote, setSymbol, busy, error, signedOut, usd, bad, runs, sentence, create } =
    useRecurringBuy(goBack);

  return (
    <Screen light gutter="gutter">
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text variant="sheetTitle" color={colors.sheet.ink}>
          Recurring buy
        </Text>
        <CloseButton onPress={() => goBack()} light />
      </View>

      {/*
        A row that scrolls, not a segmented control (2026-09-23): eight symbols in one segmented bar truncated every
        label to "NVD…" and "T-O…", so nobody could read which stock they were about to buy every week.
      */}
      <PillRow style={{ marginTop: space.s16 }} testID="dca-symbols">
        {options.map((o) => (
          <Pill key={o.value} label={o.label} light selected={o.value === symbol} onPress={() => setSymbol(o.value)} testID={`dca-symbol-${o.value}`} />
        ))}
      </PillRow>

      <View style={{ alignItems: 'center', marginTop: space.s22, gap: space.s6 }}>
        {/*
          Being typed, so never masked while balances are hidden. What it commits to — the runs below and the sentence on
          the button — is the person's money, and hides.
        */}
        <Price variant="heroAmount" color={colors.sheet.ink} figure="input">
          ${amount}
        </Price>
        <Text variant="body" color={colors.sheet.muted}>
          {symbol ? `of ${symbol}, ${phrase(cadence)}` : (symbolNote ?? phrase(cadence))}
        </Text>
      </View>

      <Segmented
        options={CADENCES}
        value={cadence}
        onChange={setCadence}
        light
        height={size.segThumbSm}
        style={{ marginTop: space.s18 }}
      />

      <Fill style={{ marginTop: space.s8 }}>
        <ScrollView showsVerticalScrollIndicator={false}>
          <Keypad light onPress={(k) => setAmount((a) => keypadPress(a, k, { decimals: AMOUNT_DECIMALS }))} />

          {/* The whole point of tier 1: you can check the schedule before you agree to it. */}
          <View
            style={{
              backgroundColor: colors.sheet.fill,
              borderRadius: radius.tile,
              padding: space.s14,
              marginTop: space.s12,
              gap: space.s8,
            }}
          >
            <Eyebrow small color={colors.sheet.muted}>
              Next three runs
            </Eyebrow>
            {/*
              A schedule of nothing is not a schedule.

              With the amount cleared this listed three dated rows at $0 — a confident preview of
              three buys that would never happen, under a heading promising the opposite. The
              button is correctly disabled at that point; the panel above it was still making a
              claim. It asks for the amount instead.
            */}
            {bad.state !== 'ok' ? (
              <Text variant="body" color={colors.sheet.muted}>
                Enter an amount to see the schedule.
              </Text>
            ) : null}
            {bad.state === 'ok' && runs.map((d) => (
              <View
                key={d.toISOString()}
                style={{ flexDirection: 'row', justifyContent: 'space-between' }}
              >
                <Text variant="body" color={colors.sheet.ink}>
                  {d.toLocaleDateString('en-US', {
                    weekday: 'short',
                    month: 'short',
                    day: 'numeric',
                  })}
                </Text>
                <Price variant="body" color={colors.sheet.muted}>
                  {money(usd, { decimals: 0 })}
                </Price>
              </View>
            ))}
          </View>

        </ScrollView>
      </Fill>

      {/*
        The refusal has to be where the button is.

        It used to render inside the ScrollView, below a panel tall enough to push it off the
        screen, while the button that triggers it is pinned outside the scroll area. So tapping
        "Buy $9,000 of WETH, weekly" over the daily cap looked like nothing happened at all: the
        executor answered `400` in 304ms with a perfectly good sentence, and the user never saw it.
        Above the button, it is on screen whenever it exists.
      */}
      {/*
        The amount's own refusal first: it is about what is in the field right now, and the executor's answer
        below it is about the last thing that was sent. Showing both at once would put two red sentences under
        one button, one of them stale.
      */}
      {bad.state === 'refused' ? (
        <Text
          variant="secondarySm"
          color={colors.candleDown}
          style={{ marginBottom: space.s12 }}
          accessibilityLiveRegion="polite"
        >
          {bad.reason}
        </Text>
      ) : error !== undefined ? (
        <FailureNote error={error} light style={{ marginBottom: space.s12 }} />
      ) : null}

      {signedOut ? (
        <SignInButton label="Sign in to start" backgroundColor={colors.accent} color={colors.accentInk} />
      ) : (
        <Button
          // With nothing to buy here the button says so, never "Buy $50 of , weekly" (2026-11-19).
          label={symbol ? `Buy ${sentence}` : 'Nothing to buy here yet'}
          figure="own"
          backgroundColor={colors.accent}
          color={colors.ink}
          disabled={bad.state !== 'ok' || !symbol}
          loading={busy}
          onPress={create}
        />
      )}
      <Text
        variant="footnote"
        color={colors.sheet.dim}
        align="center"
        style={{ marginTop: space.s12 }}
      >
        Within your daily cap. Pause anytime.
      </Text>
    </Screen>
  );
}
