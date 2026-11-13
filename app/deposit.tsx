/**
 * Deposit — money in (PLAN.md 4.5), distilled 2026-09-14.
 *
 * The address, with a code where a code is true; the balance, read from the chain every few seconds so a deposit is
 * seen landing; and test funds where this network has them. The network is named here, in a chip, because this is
 * where money moves. A fork build shows no code: a fork shares Base's chain id, so a phone wallet would open on real Base.
 *
 * Money landing is a moment (FEATURES.md #21): the balance it lands in rolls to its new figure, with one success tap.
 */
import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useGoBack } from '@/nav/useGoBack';
import {
  Button,
  ErrorState,
  Eyebrow,
  Fill,
  HeaderBar,
  LoadingRows,
  Placeholder,
  Price,
  Row,
  Screen,
  SheetCard,
  Text,
  colors,
  quantity,
  radius,
  size,
  space,
  SignInPrompt,
} from '@/ui';
import { AddressQR } from '@/ui/AddressQR';
import { RollingNumber } from '@/ui/RollingNumber';
import { successTap } from '@/ui/haptics';
import { shortAddress } from '@/format';
import { chainLabel, depositQrNote, depositQrWorks, depositUri, isSolana } from '@/chain';
import { NetworkChip } from '@/networks/NetworkChip';
import { ETH_DIGITS, NO_ARRIVALS, USDC_DIGITS, noteFunds } from '@/state/moneyIn';
import type { PollState } from '@/data/pollState';
import { errorText } from '@/data/apiError';
import type { FaucetOutcome, WalletFunds } from '@/data/deposit';
import { againIn, depositClock as clock, useDeposit } from '@/deposit/useDeposit';
import { useDesktop } from '@/desktop/useDesktop';
import { WebDeposit } from '@/web/money/WebDeposit';

const QR_SIZE = 168;

export default function DepositRoute() {
  return useDesktop() ? <WebDeposit /> : <Deposit />;
}

function Deposit() {
  const goBack = useGoBack();
  const {
    signedOut,
    address,
    funds,
    faucet,
    cardsReachHere,
    moonPay,
    now,
    copied,
    copy,
    asking,
    ask,
    outcome,
    openingMoonPay,
    moonPayError,
    buyWithMoonPay,
  } = useDeposit();

  const status = faucet.data;

  const header = (
    <View style={{ paddingHorizontal: space.gutter }}>
      <HeaderBar
        onBack={goBack}
        title={<Text variant="screenTitle">Deposit</Text>}
        right={<NetworkChip />}
      />
    </View>
  );

  // Signed out there is no address to show, so no balance or test funds to read for it: one way in.
  if (signedOut) {
    return (
      <Screen gutter="none">
        {header}
        <View style={{ paddingHorizontal: space.gutter }}>
          <SignInPrompt text="Sign in to see your address." />
        </View>
      </Screen>
    );
  }

  return (
    <Screen gutter="none">
      {header}

      <Fill style={{ marginTop: space.s16 }}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: space.gutter, paddingBottom: space.s30, gap: space.s22 }}
        >
          <SheetCard bordered borderRadius={radius.panel} padding={space.s16}>
            {address && depositQrWorks ? (
              <View style={{ alignItems: 'center', paddingBottom: space.s12 }}>
                <AddressQR value={depositUri(address)} size={QR_SIZE} />
              </View>
            ) : null}
            {/* In full and selectable rather than shortened: it is going to be pasted somewhere. */}
            <Text variant="body" selectable>
              {address ?? 'Setting up your wallet…'}
            </Text>
            {address ? (
              <View style={{ marginTop: space.s12, gap: space.s10 }}>
                {!cardsReachHere ? (
                  <Text variant="footnote" color={colors.ink50} align="center">
                    A card pays in on the real network, not on this copy of it. Use the test USDC below.
                  </Text>
                ) : moonPay.data?.configured ? (
                  <Button
                    label="Buy with Card · MoonPay Sandbox"
                    variant="secondary"
                    loading={openingMoonPay}
                    onPress={buyWithMoonPay}
                  />
                ) : moonPay.data && !moonPay.data.configured ? (
                  // Not a fault to report (2026-09-25): there is simply no card route, and the address above is the way in.
                  <Text variant="footnote" color={colors.ink50} align="center">
                    No card deposits here yet — send USDC from any Solana wallet or exchange to this address.
                  </Text>
                ) : moonPay.error ? (
                  <Text variant="footnote" color={colors.ink50} align="center">
                    {errorText(moonPay.error)}
                  </Text>
                ) : null}
                {moonPayError ? (
                  <Text variant="footnote" color={colors.down} align="center">
                    {moonPayError}
                  </Text>
                ) : null}
                <Button
                  label={copied ? 'Copied' : 'Copy address'}
                  variant="ghost"
                  onPress={copy}
                />
              </View>
            ) : null}
            <Text variant="footnote" color={colors.ink55} style={{ marginTop: space.s10 }}>
              {/* On Solana the note also asks for SOL: without it no fee can be paid, and mainnet has no faucet. */}
              {depositQrWorks && !isSolana ? `Send only USDC on ${chainLabel}.` : depositQrNote}
            </Text>
          </SheetCard>

          <Funds funds={funds} address={address} />

          {/* Test funds only where this network has them; elsewhere the section is simply not there. */}
          {faucet.error && !status ? (
            <ErrorState error={faucet.error} onRetry={faucet.reload} />
          ) : !status ? (
            <Placeholder height={size.button} style={{ borderRadius: radius.card }} />
          ) : status.available && status.usdc !== null ? (
            <View>
              <Button
                label={`Get ${quantity(status.usdc, 0)} test USDC`}
                variant="secondary"
                loading={asking}
                disabled={!status.wallet?.canAsk}
                onPress={ask}
              />
              {/* A disabled button always says why: no wallet on file yet, or asked within the window. */}
              {status.wallet === null ? (
                <Text variant="footnote" color={colors.ink55} align="center" style={{ marginTop: space.s8 }}>
                  Set up your wallet first.
                </Text>
              ) : status.wallet?.nextAt ? (
                <Text variant="footnote" color={colors.ink55} align="center" style={{ marginTop: space.s8 }}>
                  {`Available again ${againIn(status.wallet.nextAt, now)}`}
                </Text>
              ) : null}
              <Outcome outcome={outcome} />
            </View>
          ) : null}
        </ScrollView>
      </Fill>
    </Screen>
  );
}

/**
 * What the wallet holds, as the chain last said.
 *
 * A placeholder before the first answer; a first read that fails, the failure. After that the last answer stays through
 * a failed read, with when it was read. A balance that could not be read is never shown as a number.
 *
 * Each answer is set beside the one before it (`src/state/moneyIn.ts`). A balance that rose rolls in at its new figure
 * and the phone taps once — for that arrival, and never for the first answer, which is what the wallet held when the
 * screen opened.
 */
function Funds({
  funds,
  address,
}: {
  funds: PollState<WalletFunds> & { refresh: () => Promise<void> };
  address: string | undefined;
}) {
  const { data, dataAt, error } = funds;
  // The balances are of the wallet the executor has on file. If that is not this address, say so.
  const elsewhere = data !== undefined && address !== undefined && data.owner.toLowerCase() !== address.toLowerCase();

  /*
   * Noted while rendering, the way React has state follow a prop, so a figure and the arrivals it rolls for always come
   * from the same answer. Noted in an effect, one render would draw the new balance before its arrival was counted, and
   * the roll would start on a figure that had already changed in place.
   */
  const [arrivals, setArrivals] = useState(NO_ARRIVALS);
  if (data !== undefined && data !== arrivals.last) setArrivals(noteFunds(arrivals, data));

  // One tap for each arrival. A render that repeats the count taps for nothing.
  const tapped = useRef(0);
  useEffect(() => {
    if (arrivals.count <= tapped.current) return;
    tapped.current = arrivals.count;
    successTap();
  }, [arrivals.count]);

  return (
    <View>
      <Eyebrow small>Balance</Eyebrow>
      {data ? (
        <View style={{ marginTop: space.s6 }}>
          <Row
            title="USDC"
            value={<Holding figure={quantity(data.usdc.amount, USDC_DIGITS)} arrivals={arrivals.usdc} />}
            height={size.rowSm}
          />
          <Row
            title={data.sol ? 'SOL' : 'ETH'}
            value={
              <Holding
                figure={quantity(data.sol ? data.sol.amount : data.eth.amount, data.sol ? 4 : ETH_DIGITS)}
                arrivals={arrivals.eth}
              />
            }
            height={size.rowSm}
            divider={false}
          />
          {error ? (
            <Text variant="footnote" color={colors.down} style={{ marginTop: space.s8 }}>
              {`Couldn’t refresh · last read ${clock(dataAt)}`}
            </Text>
          ) : null}
          {elsewhere ? (
            <Text variant="footnote" color={colors.down} style={{ marginTop: space.s6 }}>
              {`Showing ${shortAddress(data.owner)}, not this address.`}
            </Text>
          ) : null}
        </View>
      ) : error ? (
        <ErrorState error={error} onRetry={() => void funds.refresh()} />
      ) : (
        <LoadingRows count={2} height={size.rowSm} />
      )}
    </View>
  );
}

/**
 * One balance's figure: still until money lands in it, then rolled in at its true value, once for each arrival — each
 * is a new `key`, and `RollingNumber` rolls a figure as it mounts. Reduced motion lands it without the roll. USDC and
 * ETH are money written in their units, without a dollar sign, so the figure says so and hides while balances are hidden.
 */
function Holding({ figure, arrivals }: { figure: string; arrivals: number }) {
  if (arrivals === 0) return <Price figure="units">{figure}</Price>;
  return <RollingNumber key={arrivals} value={figure} figure="units" />;
}

/** What asking for test funds did: what arrived, or the executor's reason nothing was sent. */
function Outcome({ outcome }: { outcome: FaucetOutcome | undefined }) {
  if (!outcome) return null;
  if (outcome.status !== 'sent') {
    return (
      <Text variant="footnote" color={colors.down} align="center" numberOfLines={2} style={{ marginTop: space.s10 }}>
        {outcome.status === 'blocked' ? outcome.detail : outcome.error}
      </Text>
    );
  }
  // Gas that could not be topped up is the one detail that changes what the wallet can do next.
  const gasFailed = outcome.eth !== null && 'failed' in outcome.eth;
  return (
    <Text
      variant="footnote"
      color={gasFailed ? colors.down : colors.ink}
      align="center"
      style={{ marginTop: space.s10 }}
      figure="units"
    >
      {`Added ${quantity(outcome.usdc.amount, 2)} USDC.${gasFailed ? ' Gas top-up failed.' : ''}`}
    </Text>
  );
}
