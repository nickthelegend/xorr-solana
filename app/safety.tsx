/**
 * Safety — the kill switch. screens.md Group C, distilled 2026-09-14.
 *
 * A state chip, a title and one line, all from the chain's answer; two rings, today's cap and the time left; the two
 * parties to the permission; the approvals that outlive a stop; the rows that guard the wallet; one button. PLAN.md 6.10
 * / 12.5: the button SIGNS AN ON-CHAIN REVOKE from the user's own wallet, so a stop needs no server to reach every
 * device — and, since FEATURES.md #1, none to be offered: when the executor cannot be read, the chain is asked directly.
 * The stop is held, not tapped (FEATURES.md #3).
 */
import React from 'react';
import { shownHere } from '@/nav/solanaRoutes';
import { Image, ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useGoBack } from '@/nav/useGoBack';
import {
  BackButton,
  Button,
  signIn,
  Fill,
  HoldButton,
  NoteStrip,
  Panel,
  PanelIcon,
  PanelRow,
  Placeholder,
  Press,
  Ring,
  Screen,
  StopCurtain,
  Text,
  colors,
  quantity,
  radius,
  size,
  space,
} from '@/ui';
import { shortAddress } from '@/format';
import { capUsedFigure, expiryNote, expiryState, killCta, killExplanation, killTitle } from '@/state/derived';
import { isSolana } from '@/chain';
import { stoppedDetail, useKillSwitch } from '@/wallet/useKillSwitch';
import { useDesktop } from '@/desktop/useDesktop';
import { WebSafety } from '@/web/safety/WebSafety';
import { Rise } from '@/ui/Rise';

const KILL_SWITCH_ART = require('../assets/art/scenes/kill-switch.png');

/** The state chip's dot. 7pt — screens.md gives this one exactly. */
const DOT = 7;

/** A desktop window gets the Safety page in the desktop app's parts (`src/web/safety`); a phone keeps this screen. */
export default function SafetyRoute() {
  return useDesktop() ? <WebSafety /> : <Safety />;
}

/** The reads, the states and the stop itself live in `useKillSwitch`, shared with the desktop page. */
function Safety() {
  const router = useRouter();
  const goBack = useGoBack();
  const {
    running,
    counting,
    signedOut,
    asking,
    unreadable,
    unusable,
    expired,
    killed,
    granted,
    needsCount,
    live,
    fromChain,
    record,
    chainPolicy,
    expiresAt,
    now,
    spent,
    term,
    left,
    ownerShown,
    delegateShown,
    approvals,
    heldApprovals,
    revokeApproval,
    revoking,
    privy,
    allowlist: { addresses, loading: allowlistLoading, error: allowlistError },
    recoveryBackedUp,
    error,
    busy,
    canSign,
    toggle,
    stopping,
    setStopping,
    stopSignature,
  } = useKillSwitch();

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s8 }}>
        <BackButton onPress={() => goBack()} />
        <Text variant="screenTitle">Safety</Text>
      </View>

      {/* Scrolls on a short phone; the stop button stays pinned below rather than scrolling away. */}
      <Fill style={{ marginTop: space.s8 }}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: space.s16, gap: space.s12 }}
        >
          {/* Sanctum's security sheet (2026-11-19): the shield, the state and what it means, centred, before any detail. */}
          <Rise index={0} style={{ alignItems: 'center', paddingTop: space.s12 }}>
            {/* The agent at its stop button (2026-11-19 ChatGPT scene); dimmed while there is no live permission to stop. */}
            <Image
              source={KILL_SWITCH_ART}
              style={{ width: 140, height: 140, opacity: live ? 1 : 0.7 }}
              resizeMode="contain"
              accessibilityIgnoresInvertColors
            />
          </Rise>
          <Rise index={1}>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: space.s8,
              alignSelf: 'center',
              marginTop: space.s14,
              backgroundColor: colors.control,
              borderRadius: radius.full,
              paddingHorizontal: space.s12,
              paddingVertical: space.s6,
            }}
          >
            <View
              style={{
                width: DOT,
                height: DOT,
                borderRadius: radius.full,
                backgroundColor:
                  asking || unreadable
                    ? colors.ink30
                    : unusable || expired
                      ? colors.down
                      : killed || !granted
                        ? colors.ink30
                        : colors.accent,
              }}
            />
            {/* "Unknown" outranks everything: saying "Not granted" because a read failed is the one claim this must never make. */}
            <Text
              variant="tagSm"
              color={
                asking || unreadable
                  ? colors.ink55
                  : unusable || expired
                    ? colors.down
                    : killed || !granted
                      ? colors.ink55
                      : colors.up
              }
            >
              {signedOut
                ? 'Not signed in'
                : asking
                  ? '· · ·'
                  : unreadable
                    ? 'Unknown'
                    : unusable
                      ? 'Disconnected'
                      : !granted
                        ? 'Not granted'
                        : expired
                          ? 'Expired'
                          : killed
                            ? 'Stopped'
                            : 'Live'}
            </Text>
          </View>

          {!signedOut && asking ? (
            <Placeholder width={240} height={30} style={{ marginTop: space.s16, alignSelf: 'center' }} />
          ) : (
            <Text variant="title" align="center" style={{ marginTop: space.s14 }}>
              {signedOut
                ? 'Sign in to see what can trade'
                : unreadable
                  ? 'Couldn’t read your permission'
                  : killTitle(killed, unusable, granted, expired)}
            </Text>
          )}
          {!signedOut && (asking || (needsCount && counting)) ? (
            <Placeholder width={220} height={18} style={{ marginTop: space.s8, alignSelf: 'center' }} />
          ) : (
            <Text variant="body" color={colors.ink55} align="center" style={{ marginTop: space.s8, paddingHorizontal: space.s12 }}>
              {signedOut || unreadable
                ? 'Anything you granted stays in force.'
                : fromChain === 'live'
                  ? 'Our server isn’t answering. Stopping still works.'
                  : killExplanation(killed, running, unusable, granted, expired)}
            </Text>
          )}
          </Rise>
          {/* Today's cap used and the time left, while the permission can trade: a stopped or ended one has neither. */}
          {live ? (
            <Rise index={2}>
              <Panel>
                <View style={{ flexDirection: 'row', justifyContent: 'space-around' }}>
                  <Ring
                    fraction={spent}
                    value={capUsedFigure(spent)}
                    label="Cap used"
                    accessibilityLabel={`Cap used, ${spent === undefined ? 'unknown' : capUsedFigure(spent)}`}
                  />
                  <Ring
                    fraction={term}
                    value={left.figure}
                    label="Time left"
                    accessibilityLabel={`Time left, ${left.words}`}
                  />
                </View>
              </Panel>
            </Rise>
          ) : null}

          {/*
            Signed out, nobody's permission has been read: a sign-in, not a claim about a wallet nobody named. And a read
            that failed is not "Nothing granted yet": that card is for a wallet something actually answered for.
          */}
          {signedOut ? (
            <Button label="Sign in" onPress={signIn} />
          ) : asking ? (
            <Placeholder height={110} style={{ borderRadius: radius.panel }} />
          ) : record || chainPolicy ? (
            <Rise index={3}>
              <Panel title="Permission" sub="As the chain holds it" mark={<PanelIcon name="key" />}>
                <PanelRow
                  label="Your wallet"
                  value={
                    <Text variant="rowValue" color={colors.ink55} selectable>
                      {ownerShown ? shortAddress(ownerShown) : '—'}
                    </Text>
                  }
                />
                <PanelRow
                  label="Agent key"
                  value={
                    <Text variant="rowValue" color={colors.ink55} selectable>
                      {delegateShown ? shortAddress(delegateShown) : '—'}
                    </Text>
                  }
                />
                {/*
                  On Solana the key holds an SPL approval: it can move the approved USDC, and only that (2026-09-19). Its own
                  line in full (2026-09-25): cut to one line it lost the half that says what the key may sell.
                */}
                <Text variant="meta" color={colors.ink40}>
                  {isSolana ? 'The agent key can spend your approved USDC and sell your stock tokens.' : 'The agent key can’t withdraw.'}
                </Text>
              </Panel>
            </Rise>
          ) : unreadable ? null : (
            <Rise index={3}>
              <Panel title="Permission" sub="Choose what your agent may spend, and for how long" mark={<PanelIcon name="key" />}>
                <Button label="Set limits" variant="secondary" onPress={() => router.push('/delegate')} style={{ marginTop: space.s6 }} />
              </Panel>
            </Rise>
          )}

          {/* The deadline the contract enforces whether or not anyone is watching — only when it is close. */}
          {expiryNote(expiresAt, now) ? (
            <NoteStrip kind={expiryState(expiresAt, now) === 'expired' ? 'blocked' : 'risk'}>
              {expiryNote(expiresAt, now)!}
            </NoteStrip>
          ) : null}

          {/* What the contract can still pull, and the way to take it back. Only when something is approved. */}
          {approvals && heldApprovals.length > 0 ? (
            <Rise index={4}>
              <Panel title="Token approvals" mark={<PanelIcon name="receipt" />}>
                <View style={{ gap: space.s10, marginTop: space.s4 }}>
                  {heldApprovals.map((t) => (
                    <View
                      key={t.address}
                      style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.s10 }}
                    >
                      <View style={{ flexShrink: 1 }}>
                        <Text variant="rowPrimary">{t.symbol}</Text>
                        {/*
                          The number, not the word: "Limited" tells nobody whether they are comfortable with it. Only a
                          number the executor actually sent — `Number(null)` is 0, which read "Up to 0.0000".
                        */}
                        <Text variant="footnote" color={colors.ink55}>
                          {t.unlimited
                            ? 'No limit'
                            : typeof t.display === 'string' && t.display.trim() !== '' && Number.isFinite(Number(t.display))
                              ? `Up to ${quantity(Number(t.display), Number(t.display) >= 1 ? 2 : 4)}`
                              : 'Limited'}
                        </Text>
                      </View>
                      <Button
                        label="Revoke"
                        variant="ghost"
                        loading={revoking === `${approvals.spender}:${t.symbol}`}
                        onPress={() => revokeApproval(t, approvals.spender)}
                      />
                    </View>
                  ))}
                </View>
              </Panel>
            </Rise>
          ) : null}

          {signedOut ? null : (
            <Rise index={5}>
              <Panel padding={space.s8} style={{ paddingHorizontal: space.s16 }}>
                {/* The Privy wallet policy is the Base build's; Solana has no policy row (`src/nav/solanaRoutes.ts`). */}
                {shownHere('/policy') ? (
                  <PanelRow
                    icon="shield"
                    label="Wallet policy"
                    // A policy nobody could read is not a policy that is off, and not a row to leave out.
                    value={privy.error ? '—' : privy.data ? (privy.data.enforced ? 'On' : 'Off') : '· · ·'}
                    tone="muted"
                    onPress={() => router.push('/policy')}
                  />
                ) : null}
                <PanelRow
                  icon="send"
                  label="Allowlist"
                  // A count the executor has not given is not zero addresses.
                  value={
                    allowlistError
                      ? '—'
                      : allowlistLoading
                        ? '· · ·'
                        : addresses.length === 1
                          ? '1 address'
                          : `${addresses.length} addresses`
                  }
                  tone="muted"
                  onPress={() => router.push('/allowlist')}
                />
                <PanelRow
                  icon="eye"
                  label="Recovery"
                  value={
                    <Text variant="rowValue" color={recoveryBackedUp ? colors.ink55 : colors.warn}>
                      {recoveryBackedUp ? 'Done' : 'Review'}
                    </Text>
                  }
                  onPress={() => router.push('/recovery')}
                />
              </Panel>
            </Rise>
          )}
        </ScrollView>
      </Fill>

      {error ? (
        <Text variant="secondarySm" color={colors.down} style={{ marginBottom: space.s10 }}>
          {error}
        </Text>
      ) : null}

      {/* No permission, no kill switch: the card above offers the one action that makes sense. */}
      {granted && !unreadable ? (
        <>
          {/*
            The stop is held, not tapped (FEATURES.md #3): it signs a revoke, and a stray touch should not. A screen
            reader, a key or a switch still commits with one activation, and the biometric prompt guards every way in.
            A resume, a reconnect and a new grant stay taps.
          */}
          {killed || unusable || expired ? (
            <Button
              label={killCta(killed, unusable, granted, expired)}
              variant="primary"
              height={size.buttonLg}
              // Held until the wallet can sign: on Solana it loads after the screen does.
              loading={busy || !canSign}
              onPress={toggle}
            />
          ) : (
            <HoldButton
              label={killCta(killed, unusable, granted, expired)}
              accessibilityHint="Hold to stop"
              height={size.buttonLg}
              loading={busy || !canSign}
              onCommit={toggle}
            />
          )}
          <Text variant="footnote" color={colors.ink55} align="center" style={{ marginTop: space.s12 }}>
            {killed || unusable || expired
              ? 'You’ll sign to confirm.'
              : /* A revoked policy refuses closePosition too (XorrDelegation.sol), so no stop-loss can fire after this. */
                'Stops all trading, stop-losses too. Your funds stay in your wallet.'}
          </Text>
        </>
      ) : null}
      {/*
        The stop, while it happens and once it lands (FEATURES.md, animations.md "The stop's curtain"). Its detail line
        is the count this screen already read, and only when it was actually read — a stop that says "0 agents were
        running" because a roster failed to load would be the screen guessing about the thing it just did.
      */}
      <StopCurtain
        state={stopping}
        detail={running ? stoppedDetail(running) : undefined}
        signature={stopSignature}
        onDone={() => setStopping(undefined)}
      />

      {/* Stopping and exiting are different needs: exiting is a quiet link, never a second red button. */}
      {signedOut || !shownHere('/flatten') ? null : (
        <Press
          onPress={() => router.push('/flatten')}
          accessibilityRole="button"
          accessibilityLabel="Sell every position into USDC"
          hitHeight={size.hit}
          style={{ marginTop: space.s14, alignItems: 'center' }}
        >
          <Text variant="footnote" color={colors.ink55}>
            Sell everything to cash ›
          </Text>
        </Press>
      )}
    </Screen>
  );
}
