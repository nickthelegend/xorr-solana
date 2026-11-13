/**
 * Safety on the desktop (2026-11-13): the kill switch as a page, reached from the XORR Agent page, Permission and the
 * command palette.
 *
 * Everything it says comes from `useKillSwitch`, the phone screen's own reads and states: the permission from the
 * executor, the chain asked in its place when the executor cannot answer, and what can trade counted by kind. The stop is
 * the phone's: held, never clicked (FEATURES.md #3), signing an on-chain revoke from the person's own wallet, with the
 * curtain that confirms it only once the chain does. Resume, reconnect and a new grant stay one click, as on the phone,
 * and every way in still meets the wallet's signature.
 *
 * Laid out as an exchange lays out its account security: the switch and its state on the left, the permission it acts on
 * and the locks that guard the wallet on the right, and leaving positions is a quiet link, never a second red button.
 */
import React from 'react';
import { View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { Icon } from '@/design/Icon';
import { shownHere } from '@/nav/solanaRoutes';
import { useGoBack } from '@/nav/useGoBack';
import { shortAddress, when } from '@/format';
import { isSolana } from '@/chain';
import { capUsedFigure, expiryNote, expiryState, killCta, killExplanation, killTitle } from '@/state/derived';
import { stoppedDetail, useKillSwitch, type KillSwitch } from '@/wallet/useKillSwitch';
import { HoldButton, Placeholder, StopCurtain, colors, quantity, signIn, size } from '@/ui';
import { Badge, Btn, Hoverable, Page, PageHead, Panel, SkeletonRows, WEmpty, WText } from '../kit';
import { WNote } from '../Dialog';
import { wcolor, wradius, wspace } from '../theme';

/** The state as one word, in the phone chip's order: "Unknown" outranks everything, never "Not granted" on a failed read. */
function stateOf(k: KillSwitch): { label: string; tone: 'neutral' | 'down' | 'up' } {
  if (k.signedOut) return { label: 'Not signed in', tone: 'neutral' };
  if (k.asking) return { label: 'Reading', tone: 'neutral' };
  if (k.unreadable) return { label: 'Unknown', tone: 'neutral' };
  if (k.unusable) return { label: 'Disconnected', tone: 'down' };
  if (!k.granted) return { label: 'Not granted', tone: 'neutral' };
  if (k.expired) return { label: 'Expired', tone: 'down' };
  if (k.killed) return { label: 'Stopped', tone: 'neutral' };
  return { label: 'Live', tone: 'up' };
}

export function WebSafety() {
  const router = useRouter();
  const back = useGoBack('/agent-home');
  const k = useKillSwitch();
  const state = stateOf(k);

  if (k.signedOut)
    return (
      <Page maxWidth={720}>
        <PageHead title="Safety" back={{ label: 'XORR Agent', onPress: back }} />
        <Panel>
          <WEmpty
            icon="shield"
            title="Sign in to see what can trade"
            body="Anything you granted stays in force. Sign in to read it, or to stop it."
            action={{ label: 'Sign in', onPress: signIn }}
          />
        </Panel>
      </Page>
    );

  return (
    <Page maxWidth={1180}>
      <PageHead
        title="Safety"
        sub="The kill switch, the permission it stops, and the locks on your wallet."
        back={{ label: 'XORR Agent', onPress: back }}
        right={
          k.granted && !k.unreadable ? (
            <Btn icon="shield" label="Permission details" onPress={() => router.push('/delegation')} />
          ) : undefined
        }
      />
      <View style={{ flexDirection: 'row', gap: wspace.x5, alignItems: 'flex-start' }}>
        <View style={{ flex: 1.35, minWidth: 0, gap: wspace.x5 }}>
          <SwitchPanel k={k} state={state} />
          <ApprovalsPanel k={k} />
        </View>
        <View style={{ flex: 1, minWidth: 320, gap: wspace.x5 }}>
          <PermissionPanel k={k} />
          <GuardsPanel k={k} />
          <ExitPanel />
        </View>
      </View>
      {/*
        The stop, while it happens and once it lands. Its detail line is the count this page read, and only when it was
        read: "0 agents were running" from a roster that failed to load would be the page guessing about what it did.
      */}
      <StopCurtain
        state={k.stopping}
        detail={k.running ? stoppedDetail(k.running) : undefined}
        signature={k.stopSignature}
        onDone={() => k.setStopping(undefined)}
      />
    </Page>
  );
}

/* ------------------------------------------------------------------ the switch */

function SwitchPanel({ k, state }: { k: KillSwitch; state: ReturnType<typeof stateOf> }) {
  const dot = state.tone === 'up' ? colors.up : state.tone === 'down' ? colors.down : colors.ink30;
  const resumes = k.killed || k.unusable || k.expired;
  return (
    <Panel
      title="Kill switch"
      right={
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x2 }} accessibilityLiveRegion="polite">
          <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: dot }} />
          <WText role="smallStrong" color={state.tone === 'neutral' ? colors.ink55 : dot}>
            {state.label}
          </WText>
        </View>
      }
      testID="web-safety-switch"
    >
      <View style={{ gap: wspace.x4 }}>
        <View style={{ gap: wspace.x2 }}>
          {k.asking ? (
            <Placeholder width={280} height={26} />
          ) : (
            <WText role="title" accessibilityRole="header">
              {k.unreadable ? 'Couldn’t read your permission' : killTitle(k.killed, k.unusable, k.granted, k.expired)}
            </WText>
          )}
          {k.asking || (k.needsCount && k.counting) ? (
            <Placeholder width={340} height={16} />
          ) : (
            <WText role="body" color={colors.ink55}>
              {k.unreadable
                ? 'Anything you granted stays in force.'
                : k.fromChain === 'live'
                  ? 'Our server isn’t answering. Stopping still works.'
                  : killExplanation(k.killed, k.running, k.unusable, k.granted, k.expired)}
            </WText>
          )}
        </View>

        {/* Today's cap used and the time left, while the permission can trade: a stopped or ended one has neither. */}
        {k.live ? (
          <View style={{ flexDirection: 'row', gap: wspace.x4 }}>
            <Meter
              label="Cap used today"
              fraction={k.spent}
              figure={capUsedFigure(k.spent)}
              words={k.spent === undefined ? 'Not reported by the chain read' : undefined}
            />
            <Meter label="Time left" fraction={k.term} figure={k.left.figure} words={k.left.words} />
          </View>
        ) : null}

        {expiryNote(k.expiresAt, k.now) ? (
          <WNote tone={expiryState(k.expiresAt, k.now) === 'expired' ? 'down' : 'warn'}>
            {expiryNote(k.expiresAt, k.now)!}
          </WNote>
        ) : null}

        {k.error ? (
          <WText role="small" color={colors.down} accessibilityRole="alert">
            {k.error}
          </WText>
        ) : null}

        {/* No permission, no kill switch: the permission panel offers the one action that makes sense. */}
        {k.granted && !k.unreadable ? (
          <View style={{ gap: wspace.x2, alignItems: 'flex-start' }}>
            {resumes ? (
              <Btn
                variant="primary"
                size="lg"
                label={killCta(k.killed, k.unusable, k.granted, k.expired)}
                // Held until the wallet can sign: on Solana it loads after the page does.
                loading={k.busy || !k.canSign}
                onPress={() => void k.toggle()}
                style={{ minWidth: 260 }}
              />
            ) : (
              /*
                The stop is held, not clicked (FEATURES.md #3): it signs a revoke, and a stray click should not. A
                screen reader or a key still commits with one activation, and the wallet's signature guards every way in.
              */
              <View style={{ width: '100%', maxWidth: 380 }}>
                <HoldButton
                  label={killCta(k.killed, k.unusable, k.granted, k.expired)}
                  accessibilityHint="Press and hold to stop"
                  height={size.buttonLg}
                  loading={k.busy || !k.canSign}
                  onCommit={k.toggle}
                  testID="web-safety-hold"
                />
              </View>
            )}
            <WText role="small" color={colors.ink55}>
              {resumes
                ? 'You’ll sign to confirm.'
                : /* A revoked policy refuses closePosition too (XorrDelegation.sol), so no stop-loss can fire after this. */
                  'Press and hold. Stops all trading, stop-losses too. Your funds stay in your wallet.'}
            </WText>
          </View>
        ) : null}
      </View>
    </Panel>
  );
}

/** A share of something as a bar, with its figure and, where it helps, the words for it. */
function Meter({
  label,
  fraction,
  figure,
  words,
}: {
  label: string;
  fraction: number | undefined;
  figure: string;
  words?: string;
}) {
  const f = fraction === undefined ? 0 : Math.max(0, Math.min(1, fraction));
  return (
    <View
      style={{
        flex: 1,
        minWidth: 0,
        gap: wspace.x2,
        padding: wspace.x3,
        borderRadius: wradius.control,
        borderWidth: 1,
        borderColor: wcolor.border,
        backgroundColor: colors.surfaceAlt,
      }}
      accessibilityLabel={`${label}, ${fraction === undefined ? 'unknown' : (words ?? figure)}`}
    >
      <WText role="label" color={colors.ink45}>
        {label}
      </WText>
      <WText role="numLg">{fraction === undefined ? '—' : figure}</WText>
      <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.control, overflow: 'hidden' }}>
        <View
          style={{
            width: `${f * 100}%`,
            height: '100%',
            borderRadius: 3,
            backgroundColor: f >= 1 ? colors.down : colors.ink,
          }}
        />
      </View>
      {words ? (
        <WText role="micro" color={colors.ink45} numberOfLines={1}>
          {words}
        </WText>
      ) : null}
    </View>
  );
}

/* ------------------------------------------------------------------ approvals */

/** What the contract can still pull after a stop, and the way to take it back. Only when something is approved. */
function ApprovalsPanel({ k }: { k: KillSwitch }) {
  if (!k.approvals || k.heldApprovals.length === 0) return null;
  const spender = k.approvals.spender;
  return (
    <Panel
      title="Token approvals"
      right={
        <WText role="micro" color={colors.ink45}>
          A stop leaves these in place
        </WText>
      }
      flush
    >
      {k.heldApprovals.map((t, i) => (
        <View
          key={t.address}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: wspace.x3,
            minHeight: 52,
            paddingHorizontal: wspace.x4,
            borderTopWidth: i === 0 ? 0 : 1,
            borderTopColor: colors.hairline,
          }}
        >
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <WText role="bodyStrong">{t.symbol}</WText>
            {/*
              The number, not the word: "Limited" tells nobody whether they are comfortable with it. Only a number the
              executor actually sent — `Number(null)` is 0, which read "Up to 0.0000".
            */}
            <WText role="small" color={colors.ink55}>
              {t.unlimited
                ? 'No limit'
                : typeof t.display === 'string' && t.display.trim() !== '' && Number.isFinite(Number(t.display))
                  ? `Up to ${quantity(Number(t.display), Number(t.display) >= 1 ? 2 : 4)}`
                  : 'Limited'}
            </WText>
          </View>
          <Btn
            size="sm"
            label="Revoke"
            loading={k.revoking === `${spender}:${t.symbol}`}
            onPress={() => void k.revokeApproval(t, spender)}
          />
        </View>
      ))}
    </Panel>
  );
}

/* ------------------------------------------------------------------ permission */

function PermissionPanel({ k }: { k: KillSwitch }) {
  const router = useRouter();
  return (
    <Panel title="The permission" testID="web-safety-permission">
      {k.asking ? (
        <SkeletonRows count={3} height={40} />
      ) : k.record || k.chainPolicy ? (
        <View>
          <Fact label="Your wallet" value={k.ownerShown ? shortAddress(k.ownerShown) : '—'} />
          <Fact
            label="Agent key"
            /*
             * On Solana the key holds an SPL approval: it can move the approved USDC, and only that. Two lines, so the
             * half of the sentence that says what the key may sell is never the half that is cut.
             */
            detail={isSolana ? 'Can spend your approved USDC and sell your stock tokens' : 'Can’t withdraw'}
            value={k.delegateShown ? shortAddress(k.delegateShown) : '—'}
          />
          {k.expiresAt !== undefined ? (
            <Fact label={k.expired ? 'Ended' : 'Ends'} value={when(k.expiresAt, k.now)} last />
          ) : null}
          {k.fromChain ? (
            <WText role="micro" color={colors.ink45} style={{ marginTop: wspace.x2 }}>
              Read from the chain: our server isn’t answering.
            </WText>
          ) : null}
        </View>
      ) : k.unreadable ? (
        <WText role="small" color={colors.ink55}>
          Neither our server nor the chain answered for your wallet. Nothing is assumed: anything you granted stays in
          force until a read says otherwise.
        </WText>
      ) : (
        <View style={{ gap: wspace.x3, alignItems: 'flex-start' }}>
          <WText role="bodyStrong">Nothing granted yet</WText>
          <WText role="small" color={colors.ink55}>
            No agent can place an order for you. Set a daily cap and a length to let one trade inside them.
          </WText>
          <Btn label="Set limits" onPress={() => router.push('/delegate')} />
        </View>
      )}
    </Panel>
  );
}

function Fact({ label, value, detail, last }: { label: string; value: string; detail?: string; last?: boolean }) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: wspace.x3,
        minHeight: 44,
        paddingVertical: wspace.x2,
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: colors.hairline,
      }}
    >
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <WText role="body">{label}</WText>
        {detail ? (
          <WText role="micro" color={colors.ink45}>
            {detail}
          </WText>
        ) : null}
      </View>
      <WText role="body" color={colors.ink55} selectable numberOfLines={1}>
        {value}
      </WText>
    </View>
  );
}

/* ------------------------------------------------------------------ guards */

function GuardsPanel({ k }: { k: KillSwitch }) {
  const { addresses, loading, error } = k.allowlist;
  return (
    <Panel title="What guards your wallet" flush>
      {/* The Privy wallet policy is the Base build's; Solana has no policy row (`src/nav/solanaRoutes.ts`). */}
      {shownHere('/policy') ? (
        <LinkRow
          label="Wallet policy"
          // A policy nobody could read is not a policy that is off, and not a row to leave out.
          value={k.privy.error ? '—' : k.privy.data ? (k.privy.data.enforced ? 'On' : 'Off') : '· · ·'}
          href="/policy"
        />
      ) : null}
      <LinkRow
        label="Allowlist"
        // A count the executor has not given is not zero addresses.
        value={error ? '—' : loading ? '· · ·' : addresses.length === 1 ? '1 address' : `${addresses.length} addresses`}
        href="/allowlist"
      />
      <LinkRow
        label="Recovery"
        value={k.recoveryBackedUp ? 'Done' : 'Review'}
        tone={k.recoveryBackedUp ? undefined : colors.warn}
        href="/recovery"
        last
      />
    </Panel>
  );
}

function LinkRow({
  label,
  value,
  href,
  tone,
  last,
}: {
  label: string;
  value: string;
  href: Href;
  tone?: string;
  last?: boolean;
}) {
  const router = useRouter();
  return (
    <Hoverable
      accessibilityRole="link"
      accessibilityLabel={`${label}, ${value}`}
      onPress={() => router.push(href)}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: wspace.x3,
        height: 48,
        paddingHorizontal: wspace.x4,
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: colors.hairline,
      }}
    >
      <WText role="body" style={{ flex: 1 }}>
        {label}
      </WText>
      <WText role="body" color={tone ?? colors.ink55}>
        {value}
      </WText>
      <Icon name="chevron" size={11} color={colors.ink38} strokeWidth={2.2} />
    </Hoverable>
  );
}

/* ------------------------------------------------------------------ leaving */

/** Stopping and exiting are different needs: exiting is a quiet link, never a second red button. */
function ExitPanel() {
  const router = useRouter();
  const flatten = shownHere('/flatten');
  return (
    <Panel title="Leaving positions" bodyStyle={{ gap: wspace.x3 }}>
      <WText role="small" color={colors.ink55}>
        The switch stops trading and leaves what you hold as it is. To leave positions too, sell them to cash or take
        everything out to a saved address.
      </WText>
      <View style={{ flexDirection: 'row', gap: wspace.x2, flexWrap: 'wrap' }}>
        {flatten ? <Btn variant="ghost" label="Sell everything to cash" onPress={() => router.push('/flatten')} /> : null}
        <Btn variant="ghost" label="Withdraw everything" onPress={() => router.push('/withdraw-everything')} />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x2 }}>
        <Badge label="Your wallet signs" />
        <WText role="micro" color={colors.ink45}>
          Nothing leaves your wallet without your signature.
        </WText>
      </View>
    </Panel>
  );
}
