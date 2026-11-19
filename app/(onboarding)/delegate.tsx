/**
 * NEW — Grant delegation. PLAN.md 7.5, closing [G45].
 *
 * The single most consequential screen in the app, and it does not exist in the handoff:
 * this is where a user hands a bot authority over real money.
 *
 * Built from screen 20's consequence-card pattern — that layout already reads correctly for
 * "here is exactly what will and will not happen", which is the whole job here.
 *
 * Voice per copy.md: name the consequence, not the feature. Second person, present tense.
 */
import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useRouter } from 'expo-router';
import * as LocalAuthentication from 'expo-local-authentication';
import {
  BackButton,
  Button,
  Fill,
  NoteStrip,
  Pill,
  InfoButton,
  InfoSheet,
  Panel,
  PanelIcon,
  PanelRow,
  Screen,
  Stepper,
  Text,
  colors,
  divider,
  money,
  size,
  space,
  SignInButton,
} from '@/ui';
import { useSignedOut } from '@/auth/useSignedOut';
import { useGoBack } from '@/nav/useGoBack';
import { useAsync } from '@/data/useAsync';
import { api } from '@/data/api';
import { useGrantDelegation } from '@/auth/useGrantDelegation';
import { devAuthAvailable, useDevSession } from '@/auth/devSession';
import { CAP_MAX, CAP_MIN, RUN_FOR, capLabel, runForMs } from '@/state/derived';
import { useStore } from '@/state/store';
import { readDelegationIntoStore } from '@/wallet/readDelegation';
import { errorText } from '@/data/apiError';
import { isSolana } from '@/chain';
import { Rise } from '@/ui/Rise';

/** A dollar figure, whole or with cents as it comes. */
const usd = (n: number) => `$${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;


/** Goals' drawdown answers (Steady / Balanced / Aggressive) as the executor's risk profiles, by position. */
const RISK_PROFILE_FOR = ['conservative', 'balanced', 'aggressive'] as const;

export default function GrantDelegation() {
  const router = useRouter();
  const goBack = useGoBack();
  const signedOut = useSignedOut();
  const cap = useStore((s) => s.cap);
  const riskQ = useStore((s) => s.riskQ);
  const bumpCap = useStore((s) => s.bumpCap);
  const runFor = useStore((s) => s.runFor);
  /** Days the grant runs — on Solana the chain approves the daily cap for each of them (`src/wallet/solanaGrant.ts`). */
  const grantDays = Math.max(1, Math.ceil(runForMs(runFor) / 86_400_000));
  const cycleRunFor = useStore((s) => s.cycleRunFor);
  const [localError, setLocalError] = useState<string>();
  // The grant is signed by the USER's own wallet. The executor cannot grant itself
  // permission — that is the whole point of the delegation being on-chain.
  const { grant: signGrant, busy, error: grantError, ready: canSign, walletStatus, walletError } = useGrantDelegation();
  // A developer session holds an address, not a key (src/auth/devSession.ts): it can read this permission but never sign
  // it, so the button says so instead of spinning on a wallet that will not come (2026-11-19, as the order sheet does).
  const devOnly = useDevSession((s) => devAuthAvailable && !!s.address) && !canSign;
  /*
   * How many signatures this is actually going to ask for.
   *
   * The grant is one transaction, and it is preceded by an ERC-20 approval for every token the
   * delegation may need to pull — which on a chain where the tokenized equities exist is eleven.
   * Eleven wallet prompts with no warning reads as the app having broken, and a user who stops
   * half way has approvals but no permission. Saying the number first costs one sentence.
   *
   * Counted the way the grant counts them (`useGrantDelegation`): one approval per token the
   * executor names, or USDC alone when it names none, then the grant. And a count that could not be
   * read does not take the warning with it — a failed read is no evidence of a single signature — so
   * the sentence then states the rule instead of the number.
   */
  const params = useAsync(
    () => api.get<{ tokens?: { symbol: string }[] }>('/delegation/params'),
    [],
  );
  const signatures = params.data ? Math.max(params.data.tokens?.length ?? 0, 1) + 1 : undefined;
  const error = localError ?? grantError;

  async function grant() {
    setLocalError(undefined);
    try {
      const hasHw = await LocalAuthentication.hasHardwareAsync().catch(() => false);
      if (hasHw && (await LocalAuthentication.isEnrolledAsync().catch(() => false))) {
        const res = await LocalAuthentication.authenticateAsync({
          promptMessage: 'Let the bot trade inside your limits',
        });
        if (!res.success) {
          setLocalError('Not confirmed. Nothing was granted.');
          return;
        }
      }
      await signGrant(cap, runForMs(runFor));
      // Read it back from the chain rather than trusting what we just sent, and file it against
      // the address it was read for (`wallet/readDelegation.ts`).
      await readDelegationIntoStore();
      /*
       * The drawdown answer from Goals, now that there is a wallet to file it against (2026-09-19): it becomes the agents'
       * risk profile — how early they enter, how much, how long they wait. It was kept on the phone and read by nothing,
       * so every new user's agent traded as "balanced" whatever they chose. Failing to save it does not undo the grant;
       * the profile can be set again from the agent screen.
       */
      await api.post('/agents/risk-profile', { profile: RISK_PROFILE_FOR[riskQ] ?? 'balanced' }).catch(() => undefined);
      // The draft portfolio is the Base build's sleeves of WETH, cbBTC and Ondo equities (2026-09-19). On Solana the
      // agent trades xStocks and its basket is set from the agent screens, so the grant lands on Home.
      router.replace(isSolana ? '/(tabs)' : '/proposal');
    } catch (e) {
      setLocalError(errorText(e));
    }
  }

  // What each promise means, in full, behind the (i) button (2026-11-20): the screen keeps the promise and its figure.
  const [info, setInfo] = useState(false);
  const runForWords = RUN_FOR[runFor]!.toLowerCase();

  return (
    <Screen>
      {/*
        A way back. This was the one onboarding step without one — and it is also reached from Safety, where the only
        other exit was "Not yet", which replaces the whole stack with Home.
      */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s8 }}>
        <BackButton onPress={() => goBack()} />
        <Text variant="screenTitle" style={{ flex: 1 }}>
          Let the agent trade
        </Text>
        <InfoButton onPress={() => setInfo(true)} accessibilityLabel="What the agent can and can’t do, in full" />
      </View>
      <InfoSheet
        visible={info}
        title="What it can do"
        onClose={() => setInfo(false)}
        lines={
          /*
            On Solana the permission is an SPL token approval (2026-09-19), and these promises are said as the chain keeps
            them. An approval does not choose where the tokens go and has no end date: what the chain enforces is the total
            approved, on the USDC account alone; the daily cap, the venue and the end date are xorr's own rules.
          */
          isSolana
            ? [
                `It can place trades up to ${capLabel(cap)}. XORR counts every trade against it.`,
                `It can spend only the USDC you approve: at most ${usd(cap * grantDays)} in all, and XORR only spends it on xStock and pre-IPO token buys through Jupiter.`,
                'It can sell the stock tokens you hold (xStocks and pre-IPO tokens), so a stop-loss or take-profit can fire while you are away. XORR only moves them into a sale that pays you USDC. Nothing else in your wallet is reachable.',
                'xStocks are issued by Backed, which does not offer them to US persons. The issuer can pause or freeze the token. Settings → Risk disclosure has the rest.',
                `XORR stops using it after ${runForWords}. The approval itself stays on your USDC until you take it back.`,
                'You can take it back in one tap, from Safety, anytime.',
                'Trading can lose money within these limits.',
              ]
            : [
                `It can place trades up to ${capLabel(cap)}.`,
                'It cannot move your money out: no transfers or withdrawals, ever.',
                `It expires on its own after ${runForWords}.`,
                'You can take it back in one tap, from Safety, anytime.',
                'Trading can lose money within these limits.',
              ]
        }
      />
      <Text variant="body" color={colors.ink55} style={{ marginTop: space.s6 }}>
        What it can and can’t do
      </Text>

      {/*
        Scrolls, so the risk line and the signature count are reachable on an iPhone SE (375×667) as well: a consent
        screen whose warning cannot be read is not consent.
      */}
      <Fill style={{ marginTop: space.s8 }}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: space.s16 }}>
        <Rise index={0}>
          <Panel plain>
            <ConsentRow kind="can" label="It can place trades" value={capLabel(cap)} />
            {isSolana ? (
              <>
                <ConsentRow kind="limit" label="Spends only approved USDC" value={`${usd(cap * grantDays)} max`} />
                {/* The grant also approves the bot on your xStock accounts (2026-09-19), so a stop-loss can sell while you are away. */}
                <ConsentRow kind="limit" label="Can sell your stock tokens" value="Into USDC" />
                {/* The one disclosure a new holder must see before granting (2026-09-19), in one line; the rest is behind (i). */}
                <ConsentRow kind="warn" label="xStocks are not for US persons" />
              </>
            ) : (
              <ConsentRow kind="limit" label="It cannot move money out" value="Never" />
            )}
            <ConsentRow kind="time" label={isSolana ? 'XORR stops using it' : 'It expires'} value={`After ${runForWords}`} />
            <ConsentRow kind="stop" label="Take it back in one tap" value="Safety" />
          </Panel>
        </Rise>

        <Rise index={1}>
          <Panel plain title="Your limits" style={{ marginTop: space.s14 }}>
            <PanelRow
              label="Daily limit"
              value={
                <Stepper
                  value={money(cap, { decimals: 0 })}
                  onDecrement={() => bumpCap(-1)}
                  onIncrement={() => bumpCap(1)}
                  canDecrement={cap > CAP_MIN}
                  canIncrement={cap < CAP_MAX}
                  valueMinWidth={size.stepperValueMinW}
                />
              }
            />
            <PanelRow label="For how long" value={<Pill label={RUN_FOR[runFor]!} selected onPress={cycleRunFor} />} />
          </Panel>
        </Rise>

        <Rise index={2}>
          <NoteStrip kind="risk" style={{ marginTop: space.s16 }}>
            Trading can lose money within these limits.
          </NoteStrip>
        </Rise>

        {/*
          How many signatures the grant will ask for, said first: a dozen wallet prompts with no warning reads as the app
          having broken. A count that could not be read keeps the warning, as the rule.
        */}
        {signatures !== undefined ? (
          signatures > 2 ? (
            <NoteStrip kind="risk" style={{ marginTop: space.s10 }}>
              {`You’ll sign ${signatures} times`}
            </NoteStrip>
          ) : null
        ) : params.error ? (
          <NoteStrip kind="risk" style={{ marginTop: space.s10 }}>
            One signature per token, plus one
          </NoteStrip>
        ) : null}

        </ScrollView>
        {/* The list fades out above the button rather than being cut mid-line under the note (2026-11-19). */}
        <Svg pointerEvents="none" width="100%" height={28} style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}>
          <Defs>
            <LinearGradient id="delegateFade" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={colors.bg} stopOpacity={0} />
              <Stop offset="1" stopColor={colors.bg} stopOpacity={1} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height={28} fill="url(#delegateFade)" />
        </Svg>
      </Fill>

      {/*
       * Beside the button, not at the foot of the scroll (2026-09-25): a grant Solana refused as too large said so below
       * the fold, and the button looked as if it had done nothing.
       */}
      {error ? (
        <Text variant="secondarySm" color={colors.down} align="center" style={{ marginBottom: space.s8 }}>
          {error}
        </Text>
      ) : null}
      {signedOut ? (
        <SignInButton label="Sign in first" />
      ) : (
        <>
          {/*
           * What the wait is waiting on (2026-09-25), in a line: a wallet Privy could not connect must not look like a slow
           * one. A developer sign-in says so on the button itself.
           */}
          {!devOnly && !canSign && walletStatus && walletStatus !== 'connected' ? (
            <Text variant="footnote" color={colors.ink55} align="center" style={{ marginBottom: space.s8 }}>
              {walletStatus === 'needs-recovery'
                ? 'Recover your wallet on this device first'
                : walletStatus === 'error'
                  ? `Wallet didn’t load: ${walletError ?? 'no reason given'}`
                  : `Wallet ${walletStatus.replace(/-/g, ' ')} · signs once connected`}
            </Text>
          ) : null}
          <Button
            label={devOnly ? 'Developer sign-in cannot sign' : 'Sign this permission'}
            // Loading until the wallet can sign — a tap before then has nothing to sign with.
            loading={!devOnly && (busy || !canSign)}
            disabled={devOnly}
            onPress={grant}
          />
        </>
      )}
      <Button
        label="Not yet, look around"
        variant="ghost"
        style={{ marginTop: space.s10 }}
        onPress={() => router.replace('/(tabs)')}
      />
    </Screen>
  );
}

/**
 * One thing the permission does or does not let the agent do (2026-11-20, Home's rows): a mark for its kind, the
 * promise in a line, and its figure on the right. How the chain or xorr keeps it is behind the (i) button.
 */
function ConsentRow({ kind, label, value }: { kind: 'can' | 'limit' | 'warn' | 'time' | 'stop'; label: string; value?: string }) {
  const icon = kind === 'can' ? 'check' : kind === 'limit' ? 'shield' : kind === 'warn' ? 'warning' : kind === 'time' ? 'history' : 'close';
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap: space.s12, minHeight: 56 }, divider]}>
      <PanelIcon name={icon} tone={kind === 'warn' ? 'muted' : kind === 'can' ? 'accent' : 'ink'} />
      <Text variant="rowTitle" color={kind === 'warn' ? colors.warn : colors.ink} numberOfLines={1} style={{ flex: 1 }}>
        {label}
      </Text>
      {value ? (
        <Text variant="rowValue" color={colors.ink55} numberOfLines={1}>
          {value}
        </Text>
      ) : null}
    </View>
  );
}
