/**
 * Withdraw everything — PLAN.md 4.9.
 *
 * Every position sold into USDC through the executor, the USDC taken out of Aave, and all of it sent
 * to one usable address on the allowlist — in that order, each step waiting for the one before it,
 * and the first thing that fails stopping everything after it, with the reason.
 *
 * What each step will touch is said before the button, and what each step did is shown after it,
 * per transaction. Two of the three steps are the owner's own signatures: the executor sells because
 * it holds the permission to, and it cannot take anything out of Aave or send anything anywhere, so
 * nothing here asks it to.
 *
 * Confirmed in two presses, as a limit order is: the first says exactly what the second does. And the
 * destination is chosen by a tap, never by default — this moves everything, and where it goes is not
 * a guess to make on someone's behalf.
 */
import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useGoBack } from '@/nav/useGoBack';
import {
  BackButton,
  Button,
  Fill,
  InfoButton,
  InfoSheet,
  NoteStrip,
  Panel,
  PanelRow,
  Press,
  Screen,
  Tag,
  Text,
  colors,
  divider,
  money,
  size,
  space,
  SignInPrompt,
  type FigureKind,
  type TagTone,
} from '@/ui';
import { shortAddress } from '@/format';
import { Icon } from '@/design/Icon';
import { errorText } from '@/data/apiError';
import { usableFromText, usableIn } from '@/wallet/allowlist';
import { isSolana } from '@/chain';
import { type Step } from '@/wallet/withdrawEverything';
import { useWithdrawPlan } from '@/wallet/useWithdrawPlan';
import { useDesktop } from '@/desktop/useDesktop';
import { WebWithdrawEverything } from '@/web/money/WebWithdrawEverything';

const STATUS: Readonly<Record<Step['status'], { label: string; tone: TagTone }>> = {
  waiting: { label: 'Not started', tone: 'neutral' },
  running: { label: 'Working', tone: 'warn' },
  done: { label: 'Done', tone: 'up' },
  failed: { label: 'Stopped', tone: 'down' },
};

/** A desktop window gets the page in the desktop app's parts (`src/web/money`); a phone keeps this screen. */
export default function WithdrawEverythingRoute() {
  return useDesktop() ? <WebWithdrawEverything /> : <WithdrawEverything />;
}

/** The reads, the plan's words and the run live in `useWithdrawPlan`, shared with the desktop page. */
function WithdrawEverything() {
  const goBack = useGoBack();
  const router = useRouter();
  const {
    allowlist,
    steps,
    running,
    finished,
    setChosen,
    confirming,
    setConfirming,
    error,
    signedOut,
    destination,
    started,
    preview,
    agentFunds,
    agentHeld,
    blocked,
    cannotSell,
    press,
    sells,
    exits,
    sellsFigure,
    exitsFigure,
  } = useWithdrawPlan();

  const [info, setInfo] = useState(false);
  const header = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s8 }}>
      <BackButton onPress={() => goBack()} />
      <Text variant="screenTitle" style={{ flex: 1 }} numberOfLines={1}>
        Withdraw everything
      </Text>
      <InfoButton onPress={() => setInfo(true)} accessibilityLabel="How withdrawing everything works" />
      {/* How it works, which used to sit on the screen as a subtitle and footnotes. */}
      <InfoSheet
        visible={info}
        title="How it works"
        onClose={() => setInfo(false)}
        lines={[
          'Sell everything, then send it all to one saved address on your allowlist.',
          isSolana ? 'You sign each sale, each agent wallet’s return, and the send.' : 'The bot sells. Only you can send.',
          isSolana ? 'SOL stays, for network fees.' : 'ETH stays, for network fees.',
          'A finished step can’t be undone.',
        ]}
      />
    </View>
  );

  // Signed out, each of the three steps would print its own "not signed in". There is one thing to do first.
  if (signedOut) {
    return (
      <Screen>
        {header}
        <SignInPrompt text="Sign in to withdraw." />
      </Screen>
    );
  }

  return (
    <Screen>
      {header}

      <Text variant="meta" style={{ marginTop: space.s6 }}>
        Sells all, sends to one address
      </Text>

      <Fill style={{ marginTop: space.s14 }}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: space.s20 }}>
          {started ? (
            <Progress steps={steps} />
          ) : (
            <View style={{ gap: space.s14 }}>
              {/* Send's layout (2026-11-19): where it goes as one grey card of choices, Manage on it. */}
              <Panel plain title="To" action={{ label: 'Manage', onPress: () => router.push('/allowlist') }}>
                {allowlist.loading ? (
                  <Text variant="meta">Reading your allowlist…</Text>
                ) : allowlist.error && allowlist.addresses.length === 0 ? (
                  <Text variant="meta" color={colors.down}>
                    {`Couldn’t read your allowlist: ${errorText(allowlist.error)}`}
                  </Text>
                ) : allowlist.addresses.length === 0 ? (
                  <PanelRow label="No saved addresses yet" value="Add one" tone="accent" onPress={() => router.push('/allowlist')} />
                ) : (
                  <View>
                    {allowlist.usable.map((a) => {
                      const on = a.address === destination?.address;
                      return (
                        <Press
                          key={a.address}
                          accessibilityRole="radio"
                          accessibilityState={{ selected: on }}
                          accessibilityLabel={`${a.label}, ${a.address}`}
                          onPress={() => {
                            setChosen(a.address);
                            setConfirming(false);
                          }}
                          style={[{ minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: space.s10 }, divider]}
                        >
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <Text variant="rowTitle" numberOfLines={1}>
                              {a.label}
                            </Text>
                            <Text variant="meta" numberOfLines={1}>
                              {shortAddress(a.address)}
                            </Text>
                          </View>
                          <View
                            style={{
                              width: 22,
                              height: 22,
                              borderRadius: 11,
                              backgroundColor: on ? colors.accent : colors.control,
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            {on ? <Icon name="check" size={13} color={colors.accentInk} strokeWidth={3} /> : null}
                          </View>
                        </Press>
                      );
                    })}
                    {allowlist.pending.map((a) => (
                      <PanelRow
                        key={a.address}
                        label={`${a.label} · ${shortAddress(a.address)}`}
                        value={allowlist.serverTime !== undefined ? usableIn(a, allowlist.serverTime) : usableFromText(a)}
                        tone="muted"
                      />
                    ))}
                    {allowlist.usable.length === 0 ? (
                      <Text variant="meta" color={colors.warn}>
                        None unlocked yet
                      </Text>
                    ) : null}
                  </View>
                )}
              </Panel>

              <Panel plain title="In this order">
                <View>
                  <PlanLine n={1} title="Sell every position" detail={sells} figure={sellsFigure} />
                  {isSolana ? (
                    <PlanLine
                      n={2}
                      title="Bring your agents’ USDC home"
                      detail={
                        agentFunds.error
                          ? 'Couldn’t read your agents’ wallets'
                          : agentFunds.data === undefined
                            ? 'Reading your agents’ wallets…'
                            : agentHeld.length === 0
                              ? 'No agent holds any USDC'
                              : agentHeld.map((w) => `${money(w.usdc)} from ${w.name}`).join(', ')
                      }
                    />
                  ) : (
                    <PlanLine n={2} title="Take your USDC out of savings" detail={exits} figure={exitsFigure} />
                  )}
                  <PlanLine
                    n={3}
                    title="Send your USDC"
                    detail={destination ? `To ${destination.label}` : 'Choose an address above'}
                  />
                </View>
              </Panel>
              {/* What the plan leaves behind as dust is data, so it stays; the fee token's note is behind (i). */}
              {preview.data?.skipped && preview.data.skipped.length > 0 && preview.data.dustBelowUsd !== undefined ? (
                <Text variant="meta" style={{ paddingHorizontal: space.s4 }}>
                  {`${preview.data.skipped.join(', ')} ${preview.data.skipped.length === 1 ? 'stays' : 'stay'}: under ${money(preview.data.dustBelowUsd)}`}
                </Text>
              ) : null}

              {confirming && destination ? (
                <NoteStrip kind="risk">A finished step can’t be undone</NoteStrip>
              ) : null}
            </View>
          )}

          {error ? (
            <Text variant="secondarySm" color={colors.down} style={{ marginTop: space.s12 }}>
              {error}
            </Text>
          ) : null}
        </ScrollView>
      </Fill>

      {finished !== undefined ? (
        <Button label="Done" height={size.buttonLg} onPress={() => goBack()} />
      ) : (
        <>
          {/* The one line that explains why the button below is off, said before anyone presses it. */}
          {!started && cannotSell ? (
            <Text variant="secondarySm" color={colors.warn} style={{ marginBottom: space.s10 }}>
              {blocked}
            </Text>
          ) : null}
          <Button
            label={
              running
                ? 'Withdrawing…'
                : !destination
                  ? 'Choose where it goes'
                  : confirming
                    ? `Confirm: everything to ${destination.label}`
                    : `Withdraw everything to ${destination.label}`
            }
            variant="destructive"
            height={size.buttonLg}
            disabled={!destination || (!started && cannotSell)}
            loading={running}
            onPress={press}
          />
        </>
      )}
    </Screen>
  );
}

function PlanLine({ n, title, detail, figure }: { n: number; title: string; detail: string; figure?: FigureKind }) {
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap: space.s12, minHeight: 60, paddingVertical: space.s8 }, divider]}>
      <View
        style={{
          width: 24,
          height: 24,
          borderRadius: 12,
          backgroundColor: colors.control,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text variant="pill">{n}</Text>
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="rowTitle">{title}</Text>
        <Text variant="meta" style={{ marginTop: space.s2 }} figure={figure}>
          {detail}
        </Text>
      </View>
    </View>
  );
}

/** Each step as it stands: what it did, transaction by transaction, and where the run stopped if it did. */
function Progress({ steps }: { steps: Step[] }) {
  return (
    <>
      {steps.map((step, i) => (
        <Panel key={step.key} style={{ marginTop: i === 0 ? 0 : space.s10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.s10 }}>
            <Text variant="rowTitle" style={{ flexShrink: 1 }}>
              {i + 1}. {step.title}
            </Text>
            <Tag label={STATUS[step.status].label} small tone={STATUS[step.status].tone} />
          </View>
          {step.lines.map((line, j) => (
            <View key={`${step.key}-${j}`} style={{ marginTop: space.s8 }}>
              {/*
                A finished line says what moved — "Sold 0.5000 WETH for $1,200.00" — which hides while balances are
                hidden. A line left or failed is the reason, drawn as it came.
              */}
              <Text
                variant="secondarySm"
                color={line.tone === 'failed' ? colors.down : line.tone === 'left' ? colors.ink45 : colors.ink}
                figure={line.tone === 'done' ? 'units' : undefined}
              >
                {line.text}
              </Text>
              {line.txHash ? (
                <Text variant="footnote" color={colors.ink55} style={{ marginTop: space.s2 }} selectable>
                  {line.txHash}
                </Text>
              ) : null}
            </View>
          ))}
          {step.detail ? (
            <Text
              variant="secondarySm"
              color={step.status === 'failed' ? colors.down : colors.ink45}
              style={{ marginTop: space.s8 }}
            >
              {step.detail}
            </Text>
          ) : null}
        </Panel>
      ))}
    </>
  );
}
