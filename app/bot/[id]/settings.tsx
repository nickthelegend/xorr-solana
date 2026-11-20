/**
 * Screen 4 — Trade settings. screens.md Group C. Since 2026-11-20 (v10): a back disc and the title "Limits", the two
 * controls as rows on black under it rather than a grey card, and the cap rail a plain track (it ran lavender to red).
 *
 * Card: 34pt violet orb, "Limits". Two 56pt rows —
 *   Run For (pill, cycles 1/3/7/30 Days)
 *   Daily Spend Cap (stepper $200–$5,000 by $200)
 * Under the cap: a 6pt green→amber→red rail with a white marker at (cap−200)/4800,
 * endpoints "$200 · conservative" / "$5,000 · max".
 *
 * PLAN.md 6.7: after the pivot these controls are NOT preferences — they are the delegation
 * policy. The CTA signs a transaction, it does not save a setting.
 *
 * The design had two more rows, and both are gone because nothing stood behind them:
 *
 *   Trade Autonomously — a switch captioned "Every trade waits for your approval" when off. It lived in
 *   local storage and `commit()` never read it, and nothing else could have: the permission has no such
 *   field, and `PATCH /agents/:id` takes a tone and two dollar limits. Asking first belongs to the
 *   strategy kind — tiers 6 and 7 always ask (`APPROVAL_FIRST_KINDS` in server/src/executor/run.ts) —
 *   not to a switch.
 *
 *   Risk Level — Low / Medium / High, also local and never signed. The nearest real thing is an agent's
 *   own dollar limits, and those bind only strategies attached to that agent. Nothing in the app
 *   attaches one, so a level written there would still have changed no trade.
 */
import React, { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useGoBack } from '@/nav/useGoBack';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import {
  Panel,
  Button,
  Fill,
  HeaderBar,
  Pill,
  Row,
  Screen,
  SignInButton,
  Stepper,
  Text,
  colors,
  duration,
  money,
  radius,
  size,
  space,
  timing,
  useReducedMotion,
} from '@/ui';
import { useGrantDelegation } from '@/auth/useGrantDelegation';
import { useSignedOut } from '@/auth/useSignedOut';
import { CAP_MAX, CAP_MIN, RUN_FOR, capLabel, capMarkerPct, runForMs } from '@/state/derived';
import { useStore } from '@/state/store';
import { readDelegationIntoStore } from '@/wallet/readDelegation';
import { errorText } from '@/data/apiError';

const RAIL_H = 6;
const MARKER_W = 3;
const MARKER_H = 10;

export default function TradeSettings() {
  const goBack = useGoBack();
  const reduced = useReducedMotion();
  const signedOut = useSignedOut();
  const [localError, setLocalError] = useState<string>();
  // These controls ARE the delegation policy, so saving them is a signature, not a
  // save — and it is the user's wallet that signs it, never the executor.
  const { grant: signGrant, busy, error: txError } = useGrantDelegation();
  const error = localError ?? txError;

  const runFor = useStore((s) => s.runFor);
  const cycleRunFor = useStore((s) => s.cycleRunFor);
  const cap = useStore((s) => s.cap);
  const bumpCap = useStore((s) => s.bumpCap);

  const target = capMarkerPct(cap);
  const pct = useSharedValue(target);
  useEffect(() => {
    pct.value = withTiming(target, timing(duration.base, reduced));
  }, [target, reduced, pct]);
  const marker = useAnimatedStyle(() => ({ left: `${pct.value}%` }));

  async function commit() {
    setLocalError(undefined);
    try {
      await signGrant(cap, runForMs(runFor));
      // Read it back from the chain rather than trusting what we just sent, and file it against
      // the address it was read for (`wallet/readDelegation.ts`).
      await readDelegationIntoStore();
      goBack();
    } catch (e) {
      setLocalError(errorText(e));
    }
  }

  return (
    <Screen>
      {/* The back disc and the title (2026-11-20, v10): this screen is pushed, and it had no way back but a swipe. */}
      <HeaderBar onBack={goBack} title={<Text variant="title">Limits</Text>} />
      {/*
        "The agent" read as the one you just tapped Get Started on, because this screen is reached at /bot/:id/settings.
        It is not. `commit()` calls `signGrant(cap, runFor)` with no agent in it, and `repos.wallet.delegation()` reads
        one policy back — there is a single on-chain permission per wallet, and every agent runs inside it. One dim line
        says so, where a paragraph used to.
      */}
      <Text variant="meta" style={{ marginTop: space.s8 }}>
        One permission for the whole wallet
      </Text>

      {/*
        Scrolls. A limits screen is exactly the surface that grows — another control, another
        explanation — and the failure mode is a user unable to reach the cap they came to change.
      */}
      <Fill style={{ marginTop: space.s12 }}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 16 }}>
        {/* Rows on black under one heading (Clashy's settings), not a grey card. */}
        <Panel plain>
          <Row
            title="Run for"
            right={<Pill label={RUN_FOR[runFor]!} selected onPress={cycleRunFor} />}
            height={size.row}
          />

          <Row
            title="Daily spend cap"
            divider={false}
            height={size.row}
            right={
              <Stepper
                value={capLabel(cap)}
                onDecrement={() => bumpCap(-1)}
                onIncrement={() => bumpCap(1)}
                canDecrement={cap > CAP_MIN}
                canIncrement={cap < CAP_MAX}
                valueMinWidth={size.stepperValueMinW}
              />
            }
          />

          {/*
            Where the cap sits between the least and the most. A plain track with the marker: the rail was lavender to
            amber to red, and red is a loss in this app, not a large number (2026-11-20).
          */}
          <View style={{ marginTop: space.s6 }}>
            <View style={{ height: RAIL_H, borderRadius: radius.full, backgroundColor: colors.control }}>
              <Animated.View
                style={[
                  {
                    position: 'absolute',
                    top: -2,
                    width: MARKER_W,
                    height: MARKER_H,
                    borderRadius: MARKER_W / 2,
                    backgroundColor: colors.ink,
                  },
                  marker,
                ]}
              />
            </View>
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                marginTop: space.s8,
              }}
            >
              <Text variant="footnoteSm" color={colors.ink55}>
                {money(CAP_MIN, { decimals: 0 })}
              </Text>
              <Text variant="footnoteSm" color={colors.ink55}>
                {money(CAP_MAX, { decimals: 0 })}
              </Text>
            </View>
          </View>
        </Panel>

        {error ? (
          <Text variant="secondarySm" color={colors.down} style={{ marginTop: space.s14 }}>
            {error}
          </Text>
        ) : null}
        </ScrollView>
      </Fill>

      {/* Signed out, the one step that is possible sits where the signature would. */}
      {signedOut ? (
        <SignInButton label="Sign in to set limits" />
      ) : (
        <Button label="Sign these limits" loading={busy} onPress={commit} />
      )}
      <Text
        variant="footnote"
        color={colors.ink55}
        align="center"
        style={{ marginTop: space.s12 }}
      >
        Signed by you. Revoke anytime in Safety.
      </Text>
    </Screen>
  );
}
