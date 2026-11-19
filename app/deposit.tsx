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
import { Image, ScrollView, View } from 'react-native';
import { useGoBack } from '@/nav/useGoBack';
import {
  AssetMark,
  Button,
  ErrorState,
  Fill,
  HeaderBar,
  InfoButton,
  InfoSheet,
  LoadingRows,
  Panel,
  PanelRow,
  Placeholder,
  Press,
  Price,
  Screen,
  Text,
  alpha,
  colors,
  quantity,
  radius,
  size,
  space,
  SignInPrompt,
} from '@/ui';
import { Icon } from '@/design/Icon';
import { AddressQR } from '@/ui/AddressQR';
import { RollingNumber } from '@/ui/RollingNumber';
import { Rise } from '@/ui/Rise';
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
import { useLogos } from '@/data/useLogos';
import { assetGradient } from '@/design/gradients';

const DEPOSIT_ART = require('../assets/art/scenes/deposit.png');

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
  const [info, setInfo] = useState(false);

  const header = (
    <View style={{ paddingHorizontal: space.gutter }}>
      <HeaderBar
        onBack={goBack}
        title={<Text variant="screenTitle">Add money</Text>}
        right={
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s10 }}>
            <NetworkChip />
            <InfoButton onPress={() => setInfo(true)} accessibilityLabel="About this network and adding money" />
          </View>
        }
      />
      {/* What sat under the card and at the foot as footnotes: which money this network takes, and the card route. */}
      <InfoSheet
        visible={info}
        title="Adding money"
        onClose={() => setInfo(false)}
        lines={[
          // On Solana the note also asks for SOL: without it no fee can be paid, and mainnet has no faucet.
          depositQrWorks && !isSolana ? `Send only USDC on ${chainLabel}.` : depositQrNote,
          address && !cardsReachHere
            ? 'A card pays in on the real network, not on this copy of it.'
            : address && moonPay.data && !moonPay.data.configured
              ? 'No card deposits here yet. Send USDC from any Solana wallet or exchange to this address.'
              : null,
        ]}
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

      <Fill style={{ marginTop: space.s8 }}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: space.gutter, paddingBottom: space.s30, gap: space.s14 }}
        >
          {/*
            Sanctum's add-money card (2026-11-19): the one filled colour block on the screen, holding the address and its
            code, with Copy as the pill on it. The address is in full and selectable: it is going to be pasted somewhere.
          */}
          <Rise index={0} style={{ backgroundColor: colors.brandCard, borderRadius: radius.sheet, padding: space.s20, gap: space.s14 }}>
            {address && depositQrWorks ? (
              <View style={{ alignSelf: 'center', padding: space.s10, borderRadius: radius.panel, backgroundColor: colors.scanBg }}>
                <AddressQR value={depositUri(address)} size={QR_SIZE} />
              </View>
            ) : (
              // Where no code is true (a fork build), the card carries the agent filling its wallet instead (2026-11-19).
              <Image source={DEPOSIT_ART} style={{ alignSelf: 'center', width: 132, height: 132 }} resizeMode="contain" accessibilityIgnoresInvertColors />
            )}
            <View style={{ gap: space.s4 }}>
              <Text variant="meta" color={alpha(colors.brandCardInk, 0.7)}>
                {`Your ${chainLabel} address`}
              </Text>
              <Text variant="rowTitle" color={colors.brandCardInk} selectable>
                {address ?? 'Setting up your wallet…'}
              </Text>
            </View>
            {address ? (
              <Press
                accessibilityRole="button"
                accessibilityLabel={copied ? 'Copied' : 'Copy address'}
                onPress={copy}
                style={{
                  height: size.button,
                  borderRadius: radius.full,
                  backgroundColor: colors.brandCardInk,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: space.s8,
                }}
              >
                <Icon name={copied ? 'check' : 'copy'} size={18} color={colors.brandCard} />
                <Text variant="button" color={colors.brandCard}>
                  {copied ? 'Copied' : 'Copy address'}
                </Text>
              </Press>
            ) : null}
          </Rise>

          {address && cardsReachHere && moonPay.data?.configured ? (
            <Button label="Buy with card · MoonPay Sandbox" variant="secondary" loading={openingMoonPay} onPress={buyWithMoonPay} />
          ) : null}
          {moonPayError ? (
            <Text variant="footnote" color={colors.down} align="center">
              {moonPayError}
            </Text>
          ) : null}

          <Rise index={2}>
            <Funds funds={funds} address={address} />
          </Rise>

          {/* Test funds only where this network has them; elsewhere the section is simply not there. */}
          {faucet.error && !status ? (
            <ErrorState error={faucet.error} onRetry={faucet.reload} />
          ) : !status ? (
            <Placeholder height={size.button} style={{ borderRadius: radius.card }} />
          ) : status.available && status.usdc !== null ? (
            <Rise index={3}>
              <Panel plain title="Test money">
                <Button
                  label={`Get ${quantity(status.usdc, 0)} test USDC`}
                  variant="secondary"
                  loading={asking}
                  disabled={!status.wallet?.canAsk}
                  onPress={ask}
                  style={{ marginTop: space.s6 }}
                />
                {/* A disabled button always says why: no wallet on file yet, or asked within the window. */}
                {status.wallet === null ? (
                  <Text variant="footnote" color={colors.ink55} align="center" style={{ marginTop: space.s8 }}>
                    Set up your wallet first
                  </Text>
                ) : status.wallet?.nextAt ? (
                  <Text variant="footnote" color={colors.ink55} align="center" style={{ marginTop: space.s8 }}>
                    {`Available again ${againIn(status.wallet.nextAt, now)}`}
                  </Text>
                ) : null}
                <Outcome outcome={outcome} />
              </Panel>
            </Rise>
          ) : null}

          {/* No card route here is not a fault (2026-09-25): it is said behind the (i) button. A failed read still shows. */}
          {address && cardsReachHere && moonPay.error ? (
            <Text variant="footnote" color={colors.ink40} align="center">
              {errorText(moonPay.error)}
            </Text>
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
    <Panel plain title="Balance" sub={error && data ? `Couldn’t refresh · last read ${clock(dataAt)}` : undefined}>
      {data ? (
        <View>
          <PanelRow label="USDC" mark={<TokenLogo symbol="USDC" />} value={<Holding figure={quantity(data.usdc.amount, USDC_DIGITS)} arrivals={arrivals.usdc} />} />
          <PanelRow
            label={data.sol ? 'SOL' : 'ETH'}
            mark={<TokenLogo symbol={data.sol ? 'SOL' : 'ETH'} />}
            value={
              <Holding
                figure={quantity(data.sol ? data.sol.amount : data.eth.amount, data.sol ? 4 : ETH_DIGITS)}
                arrivals={arrivals.eth}
              />
            }
          />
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
    </Panel>
  );
}

/** A token's real logo (the Jupiter token list, through `/market/logos`), on the balance rows. */
function TokenLogo({ symbol }: { symbol: string }) {
  const logo = useLogos([symbol])[symbol];
  return <AssetMark gradient={assetGradient(symbol)} uri={logo ?? null} pending={logo === undefined} size={24} />;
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
