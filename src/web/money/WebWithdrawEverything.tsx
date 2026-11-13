/**
 * Withdraw everything on the desktop (2026-11-13): a page, not a dialog. It moves everything and runs for minutes, and a
 * dialog closes on a stray click on its scrim or on Escape; a page stays put while the steps run.
 *
 * The phone's reads, plan and run (`useWithdrawPlan`): every position sold into USDC, the USDC taken out of savings (or,
 * on Solana, each agent's USDC brought home), and all of it sent to one unlocked address on the allowlist, each step
 * waiting for the one before it. The destination is chosen by a click, never defaulted, and the confirm takes two
 * presses, the first saying exactly what the second does. What each step did is shown per transaction as it happens.
 */
import React from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { useGoBack } from '@/nav/useGoBack';
import { shortAddress } from '@/format';
import { errorText } from '@/data/apiError';
import { isSolana } from '@/chain';
import { usableFromText, usableIn } from '@/wallet/allowlist';
import type { Step } from '@/wallet/withdrawEverything';
import { useWithdrawPlan, type WithdrawPlan } from '@/wallet/useWithdrawPlan';
import { colors, money, signIn, type FigureKind } from '@/ui';
import { Badge, Btn, Page, PageHead, Panel, SkeletonRows, WEmpty, WText } from '../kit';
import { WChoice, WNote } from '../Dialog';
import { wspace } from '../theme';

const STATUS: Readonly<Record<Step['status'], { label: string; tone: 'neutral' | 'warn' | 'up' | 'down' }>> = {
  waiting: { label: 'Not started', tone: 'neutral' },
  running: { label: 'Working', tone: 'warn' },
  done: { label: 'Done', tone: 'up' },
  failed: { label: 'Stopped', tone: 'down' },
};

export function WebWithdrawEverything() {
  const back = useGoBack('/safety');
  const plan = useWithdrawPlan();

  const head = (
    <PageHead
      title="Withdraw everything"
      sub="Sell everything, then send it all to one saved address."
      back={{ label: 'Back', onPress: back }}
    />
  );

  // Signed out, each of the three steps would print its own "not signed in". There is one thing to do first.
  if (plan.signedOut)
    return (
      <Page maxWidth={720}>
        {head}
        <Panel>
          <WEmpty icon="shield" title="Sign in to withdraw" action={{ label: 'Sign in', onPress: signIn }} />
        </Panel>
      </Page>
    );

  return (
    <Page maxWidth={1080}>
      {head}
      <View style={{ flexDirection: 'row', gap: wspace.x5, alignItems: 'flex-start' }}>
        <View style={{ flex: 1.4, minWidth: 0, gap: wspace.x5 }}>
          {plan.started ? (
            <ProgressPanel steps={plan.steps} />
          ) : (
            <>
              <DestinationPanel plan={plan} />
              <PlanPanel plan={plan} />
            </>
          )}
        </View>
        <View style={{ flex: 1, minWidth: 300 }}>
          <ConfirmPanel plan={plan} onDone={back} />
        </View>
      </View>
    </Page>
  );
}

function DestinationPanel({ plan }: { plan: WithdrawPlan }) {
  const router = useRouter();
  const { allowlist, destination } = plan;
  return (
    <Panel
      title="Where it goes"
      right={<Btn size="sm" variant="ghost" label="Manage allowlist" onPress={() => router.push('/allowlist')} />}
      bodyStyle={{ gap: wspace.x2 }}
      testID="web-withdraw-to"
    >
      {allowlist.loading ? (
        <SkeletonRows count={2} height={56} />
      ) : allowlist.error && allowlist.addresses.length === 0 ? (
        <WText role="small" color={colors.down}>
          {`Your allowlist could not be read: ${errorText(allowlist.error)}`}
        </WText>
      ) : allowlist.addresses.length === 0 ? (
        <WEmpty
          compact
          icon="shield"
          title="No saved addresses yet"
          body="Everything can only go to an address on your allowlist, after its cooling-off."
          action={{ label: 'Add an address', onPress: () => router.push('/allowlist') }}
        />
      ) : (
        <>
          {allowlist.usable.map((a) => (
            <View key={a.address} style={{ flexDirection: 'row' }}>
              <WChoice
                title={a.label}
                detail={a.address}
                selected={a.address === destination?.address}
                onPress={() => {
                  plan.setChosen(a.address);
                  plan.setConfirming(false);
                }}
              />
            </View>
          ))}
          {allowlist.pending.map((a) => (
            <WText key={a.address} role="small" color={colors.ink55}>
              {`${a.label} · ${shortAddress(a.address)}, usable from ${usableFromText(a)}${allowlist.serverTime !== undefined ? `, ${usableIn(a, allowlist.serverTime)}` : ''}`}
            </WText>
          ))}
          {allowlist.usable.length === 0 ? (
            <WText role="small" color={colors.warn}>
              None is unlocked yet.
            </WText>
          ) : null}
        </>
      )}
    </Panel>
  );
}

function PlanPanel({ plan }: { plan: WithdrawPlan }) {
  const { preview, agentFunds, agentHeld, destination } = plan;
  return (
    <Panel title="In this order" bodyStyle={{ gap: wspace.x4 }}>
      <PlanLine n={1} title="Sell every position" detail={plan.sells} figure={plan.sellsFigure} />
      {isSolana ? (
        <PlanLine
          n={2}
          title="Bring your agents’ USDC home"
          detail={
            agentFunds.error
              ? 'Could not read your agents’ wallets.'
              : agentFunds.data === undefined
                ? 'Reading your agents’ wallets…'
                : agentHeld.length === 0
                  ? 'No agent holds any USDC.'
                  : `${agentHeld.map((w) => `${money(w.usdc)} from ${w.name}`).join(', ')}. You sign each.`
          }
          figure={agentHeld.length > 0 ? 'own' : undefined}
        />
      ) : (
        <PlanLine n={2} title="Take your USDC out of savings" detail={plan.exits} figure={plan.exitsFigure} />
      )}
      <PlanLine
        n={3}
        title="Send your USDC"
        detail={`All of it, to ${destination ? destination.label : 'the address you choose'}. You sign it.`}
      />
      <WText role="micro" color={colors.ink45}>
        {preview.data?.skipped && preview.data.skipped.length > 0 && preview.data.dustBelowUsd !== undefined
          ? `${preview.data.skipped.join(', ')} ${preview.data.skipped.length === 1 ? 'stays' : 'stay'}: under ${money(preview.data.dustBelowUsd)}. `
          : ''}
        {isSolana ? 'SOL stays, for network fees.' : 'ETH stays, for network fees.'}
      </WText>
    </Panel>
  );
}

function PlanLine({ n, title, detail, figure }: { n: number; title: string; detail: string; figure?: FigureKind }) {
  return (
    <View style={{ flexDirection: 'row', gap: wspace.x3 }}>
      <View
        style={{
          width: 22,
          height: 22,
          borderRadius: 11,
          backgroundColor: colors.control,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <WText role="smallStrong">{String(n)}</WText>
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <WText role="bodyStrong">{title}</WText>
        <WText role="small" color={colors.ink55} figure={figure}>
          {detail}
        </WText>
      </View>
    </View>
  );
}

/** Each step as it stands: what it did, transaction by transaction, and where the run stopped if it did. */
function ProgressPanel({ steps }: { steps: Step[] }) {
  return (
    <Panel title="Progress" flush testID="web-withdraw-progress">
      {steps.map((step, i) => (
        <View
          key={step.key}
          style={{
            padding: wspace.x4,
            gap: wspace.x2,
            borderTopWidth: i === 0 ? 0 : 1,
            borderTopColor: colors.hairline,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x3 }}>
            <WText role="bodyStrong" style={{ flex: 1 }}>
              {`${i + 1}. ${step.title}`}
            </WText>
            <Badge label={STATUS[step.status].label} tone={STATUS[step.status].tone} />
          </View>
          {step.lines.map((line, j) => (
            <View key={`${step.key}-${j}`} style={{ gap: 2 }}>
              {/* A finished line says what moved, which hides while balances are hidden; a reason is drawn as it came. */}
              <WText
                role="small"
                color={line.tone === 'failed' ? colors.down : line.tone === 'left' ? colors.ink45 : colors.ink}
                figure={line.tone === 'done' ? 'units' : undefined}
              >
                {line.text}
              </WText>
              {line.txHash ? (
                <WText role="micro" color={colors.ink55} selectable>
                  {line.txHash}
                </WText>
              ) : null}
            </View>
          ))}
          {step.detail ? (
            <WText role="small" color={step.status === 'failed' ? colors.down : colors.ink45}>
              {step.detail}
            </WText>
          ) : null}
        </View>
      ))}
    </Panel>
  );
}

function ConfirmPanel({ plan, onDone }: { plan: WithdrawPlan; onDone: () => void }) {
  const { destination, running, started, confirming, cannotSell, finished } = plan;
  return (
    <Panel title={finished !== undefined ? 'Finished' : running ? 'Withdrawing' : 'Confirm'} bodyStyle={{ gap: wspace.x3 }}>
      {finished !== undefined ? (
        <>
          <WText role="small" color={colors.ink55}>
            Each step’s outcome is on the left, with its transactions. Balances were read again from the chain.
          </WText>
          <Btn variant="primary" size="lg" label="Done" onPress={onDone} />
        </>
      ) : (
        <>
          <View style={{ gap: 2 }}>
            <WText role="label" color={colors.ink45}>
              Everything goes to
            </WText>
            <WText role="h2" color={destination ? colors.ink : colors.ink45}>
              {destination ? destination.label : 'Choose an address'}
            </WText>
            {destination ? (
              <WText role="micro" color={colors.ink45} selectable>
                {destination.address}
              </WText>
            ) : null}
          </View>
          {confirming && destination ? (
            <WNote tone="warn">{`Everything goes to ${destination.label}. A finished step can’t be undone.`}</WNote>
          ) : null}
          {/* The one line that explains why the button below is off, said before anyone presses it. */}
          {!started && cannotSell ? (
            <WText role="small" color={colors.warn}>
              {plan.blocked}
            </WText>
          ) : null}
          {plan.error ? (
            <WText role="small" color={colors.down} accessibilityRole="alert">
              {plan.error}
            </WText>
          ) : null}
          <Btn
            variant="short"
            size="lg"
            label={
              running
                ? 'Withdrawing…'
                : !destination
                  ? 'Choose where it goes'
                  : confirming
                    ? `Confirm: everything to ${destination.label}`
                    : `Withdraw everything to ${destination.label}`
            }
            disabled={!destination || (!started && cannotSell)}
            loading={running}
            onPress={() => void plan.press()}
            testID="web-withdraw-go"
          />
          {confirming && !running ? (
            <Btn variant="ghost" label="Cancel" onPress={() => plan.setConfirming(false)} />
          ) : null}
        </>
      )}
      <WText role="micro" color={colors.ink45}>
        {isSolana ? 'You sign each sale and the send.' : 'The bot sells. Only you can send.'}
      </WText>
    </Panel>
  );
}
