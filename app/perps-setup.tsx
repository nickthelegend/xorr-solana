/**
 * Set up a perps venue (2026-11-13): the guided path the order sheet opens when the venue a trade is headed for is not
 * ready for this wallet.
 *
 * At the top, the venue this wallet can trade on right now, one tap from the same order. Below, the venue's own steps
 * in order, each read live from the server: the ones done are ticked, the one to do now is open with its way forward,
 * and the rest wait their turn. A balance step opens Deposit; a step only the venue does opens the venue's page; a step
 * XORR can build is built and simulated by the server, then held to sign. Nothing here is a dead end, and nothing is
 * marked done that the chain has not said is done: after every step the path is read again.
 *
 * Signing is mainnet-only, like every trade: on a test build the built transaction is shown and the hold says why it
 * cannot sign.
 */
import React, { useState } from 'react';
import { Linking, ScrollView, View } from 'react-native';
import { Buffer } from 'buffer';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { CHAIN_KEY } from '@/chain';
import { api, apiReason } from '@/data/api';
import { useAsync } from '@/data/useAsync';
import { Icon } from '@/design/Icon';
import { useGoBack } from '@/nav/useGoBack';
import { devAuthAvailable, useDevSession } from '@/auth/devSession';
import { useSolanaSigner } from '@/wallet/solanaSigner';
import { broadcastSigned, solanaConnection } from '@/wallet/solanaTx';
import { venueName, type Action } from '@/trade/model';
import type { Comparison } from '@/trade/api';
import {
  onboardingApi,
  stepAction,
  stepState,
  stepsLeft,
  type BuiltStep,
  type OnboardingStep,
} from '@/trade/onboarding';
import {
  Button,
  ErrorState,
  HeaderBar,
  HoldButton,
  LoadingRows,
  NoticeCard,
  Screen,
  SheetCard,
  SignInPrompt,
  Text,
  colors,
  price,
  radius,
  space,
  toast,
} from '@/ui';

export default function PerpsSetup() {
  const params = useLocalSearchParams<{ venue?: string; market?: string; side?: string; usd?: string }>();
  const venue = params.venue ?? 'phoenix';
  const market = params.market;
  const side: Action = params.side === 'short' ? 'short' : 'long';
  const usd = params.usd && /^\d+(\.\d+)?$/.test(params.usd) ? params.usd : '25';
  const router = useRouter();
  const goBack = useGoBack('/trade?kind=perps');
  const signer = useSolanaSigner();
  const devAddress = useDevSession((s) => (devAuthAvailable ? s.address : undefined));
  const owner = signer.address ?? devAddress;

  const path = useAsync(
    () => (owner ? onboardingApi.venue(venue, owner, Number(usd)) : Promise.resolve(null)),
    [venue, owner, usd],
  );
  const ready = useAsync(
    () =>
      owner && market
        ? api.get<Comparison>(
            `/perps/quote?${new URLSearchParams({ market, side, usd, leverage: '2', owner })}`,
          )
        : Promise.resolve(null),
    [owner, market, side, usd],
  );
  const now = ready.data?.bestReady && ready.data.bestReady.venue !== venue ? ready.data.bestReady : null;
  const steps = path.data?.steps ?? [];
  const done = steps.length > 0 && steps.every((s) => s.done);

  return (
    <Screen>
      <HeaderBar onBack={goBack} title={<Text variant="screenTitle">{`Set up ${venueName(venue)}`}</Text>} />
      {!owner ? (
        <SignInPrompt text="Sign in to set up a venue for your wallet." />
      ) : (
        <ScrollView contentContainerStyle={{ gap: space.s16, paddingTop: space.s16, paddingBottom: space.s30 }}>
          {now && market ? (
            <SheetCard padding={space.s16} style={{ gap: space.s10 }} testID="perps-setup-ready">
              <Text variant="secondarySm" color={colors.ink55}>
                Ready now, no setup
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Text variant="cardTitle">{venueName(now.venue)}</Text>
                <Text variant="rowPrimary" figure="market">
                  {price(now.quote.entryPrice)}
                </Text>
              </View>
              <Button
                variant={side === 'short' ? 'sell' : 'buy'}
                label={`${side === 'short' ? 'Sell' : 'Buy'} ${market} on ${venueName(now.venue)}`}
                onPress={() =>
                  router.replace({
                    pathname: '/venue-market',
                    params: { kind: 'perps', venue: now.venue, market, action: side },
                  })
                }
              />
            </SheetCard>
          ) : null}
          {path.error ? (
            <ErrorState error={path.error} onRetry={path.reload} />
          ) : path.loading && !path.data ? (
            <LoadingRows count={4} height={64} />
          ) : done ? (
            <NoticeCard
              title={`${venueName(venue)} is ready`}
              body="Every step is done for this wallet. Your order can go there now."
              action={
                market
                  ? {
                      label: 'Back to the order',
                      onPress: () =>
                        router.replace({
                          pathname: '/venue-market',
                          params: { kind: 'perps', venue, market, action: side },
                        }),
                    }
                  : undefined
              }
            />
          ) : (
            <>
              <Text variant="body" color={colors.ink70}>
                {`${venueName(venue)} needs ${stepsLeft(steps)} before this wallet can trade there. Each is checked on the venue itself, in order.`}
              </Text>
              <View>
                {steps.map((step, i) => (
                  <StepRow
                    key={step.id}
                    index={i}
                    last={i === steps.length - 1}
                    step={step}
                    state={stepState(steps, step)}
                    venue={venue}
                    onDone={() => {
                      path.reload();
                      ready.reload();
                    }}
                  />
                ))}
              </View>
            </>
          )}
        </ScrollView>
      )}
    </Screen>
  );
}

/** One step of the path: a ring or a tick on the rail, its title and detail, and, for the step to do now, its way forward. */
function StepRow({
  index,
  last,
  step,
  state,
  venue,
  onDone,
}: {
  index: number;
  last: boolean;
  step: OnboardingStep;
  state: 'done' | 'now' | 'later';
  venue: string;
  onDone: () => void;
}) {
  return (
    <View style={{ flexDirection: 'row', gap: space.s14 }} testID={`perps-setup-step-${step.id}`}>
      <View style={{ alignItems: 'center', width: 28 }}>
        <View
          style={{
            width: 28,
            height: 28,
            borderRadius: radius.full,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: state === 'done' ? colors.accent : state === 'now' ? colors.ink : 'transparent',
            borderWidth: state === 'later' ? 2 : 0,
            borderColor: colors.pending,
          }}
        >
          {state === 'done' ? (
            <Icon name="check" size={15} color={colors.ink} strokeWidth={2.8} />
          ) : (
            <Text variant="control" color={state === 'now' ? colors.bg : colors.ink45}>
              {String(index + 1)}
            </Text>
          )}
        </View>
        {!last ? <View style={{ flex: 1, width: 2, backgroundColor: state === 'done' ? colors.accent : colors.pending, marginVertical: space.s4 }} /> : null}
      </View>
      <View style={{ flex: 1, paddingBottom: space.s22, gap: space.s4 }}>
        <Text variant="rowPrimary" color={state === 'later' ? colors.ink45 : colors.ink}>
          {step.title}
        </Text>
        {state !== 'done' ? (
          <Text variant="secondarySm" color={state === 'now' ? colors.ink55 : colors.ink38}>
            {step.detail}
          </Text>
        ) : null}
        {state === 'now' ? <StepAction step={step} venue={venue} onDone={onDone} /> : null}
      </View>
    </View>
  );
}

function StepAction({ step, venue, onDone }: { step: OnboardingStep; venue: string; onDone: () => void }) {
  const router = useRouter();
  const signer = useSolanaSigner();
  const [built, setBuilt] = useState<BuiltStep>();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const label = stepAction(step, venueName(venue));

  if (step.kind === 'wallet')
    return <Button variant="secondary" label={label} onPress={() => router.push('/deposit')} style={{ marginTop: space.s8 }} />;
  if (step.kind === 'venue')
    return step.url ? (
      <Button
        variant="secondary"
        label={label}
        onPress={() => {
          void Linking.openURL(step.url!);
        }}
        style={{ marginTop: space.s8 }}
      />
    ) : (
      <Text variant="secondarySm" color={colors.ink45}>
        {`${venueName(venue)} does this step in its own app.`}
      </Text>
    );

  const prepare = async () => {
    setBusy(true);
    setProblem('');
    try {
      setBuilt(await onboardingApi.build(step));
    } catch (e) {
      setProblem(apiReason(e) ?? (e instanceof Error ? e.message : 'The venue could not build this step.'));
    } finally {
      setBusy(false);
    }
  };
  const sign = async () => {
    if (!built) return;
    setProblem('');
    try {
      if (CHAIN_KEY !== 'solana-mainnet') throw new Error('Switch to Solana Mainnet to sign.');
      const tx = built.transaction ?? built.unsignedTx;
      if (!tx) throw new Error('The venue sent nothing to sign. Prepare it again.');
      if (built.signing === 'cosigned') {
        if (!built.tradeId) throw new Error('This venue review has no id. Prepare it again.');
        const sent = await onboardingApi.sendCosigned(built.tradeId, await signer.signCosigned(tx));
        if (sent.status !== 'submitted') throw new Error(sent.message);
        toast.success(`${venueName(venue)}: ${step.title}`, sent.message);
      } else {
        const signed = await signer.signPrepared(tx);
        const prepared = built as BuiltStep & { blockhash?: string; lastValidBlockHeight?: number };
        if (!prepared.blockhash || prepared.lastValidBlockHeight == null)
          throw new Error('The build did not say which blockhash it used. Prepare it again.');
        await broadcastSigned(solanaConnection(), Buffer.from(signed, 'base64'), {
          blockhash: prepared.blockhash,
          lastValidBlockHeight: prepared.lastValidBlockHeight,
        });
        toast.success(`${venueName(venue)}: ${step.title}`, 'Confirmed on Solana.');
      }
      setBuilt(undefined);
      onDone();
    } catch (e) {
      setProblem(apiReason(e) ?? (e instanceof Error ? e.message : 'Signing failed.'));
    }
  };

  return (
    <View style={{ gap: space.s8, marginTop: space.s8 }}>
      {built ? (
        <>
          <Text variant="secondarySm" color={colors.ink55}>
            {`Built and simulated by ${venueName(venue)}${built.computeUnits ? ` · ${built.computeUnits.toLocaleString('en-US')} compute units` : ''}. Your wallet shows it in full before you sign.`}
          </Text>
          <HoldButton
            label="Hold to sign"
            ramp
            disabled={!signer.ready}
            accessibilityHint="Hold to review this transaction in your wallet and sign"
            onCommit={sign}
            style={{ backgroundColor: colors.accent }}
          />
          {!signer.ready ? (
            <Text variant="secondarySm" color={colors.ink45}>
              Signing needs your wallet. A developer sign-in can read the steps but cannot sign them.
            </Text>
          ) : null}
        </>
      ) : (
        <Button variant="secondary" label={label} loading={busy} onPress={prepare} />
      )}
      {problem ? (
        <Text variant="secondarySm" color={colors.down} accessibilityRole="alert">
          {problem}
        </Text>
      ) : null}
    </View>
  );
}
