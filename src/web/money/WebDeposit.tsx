/**
 * Deposit on the desktop (2026-11-13): a dialog over the page it was opened from. The address with its code on the
 * left, the ways in on the right, the wallet's balances read every few seconds underneath so a deposit is seen landing,
 * and test funds where this network has a faucet. Every read and action is the phone screen's (`useDeposit`).
 */
import React from 'react';
import { View } from 'react-native';
import { Icon } from '@/design/Icon';
import { useDeposit, againIn, depositClock } from '@/deposit/useDeposit';
import { chainLabel, depositQrNote, depositQrWorks, depositUri, isSolana, networkChip, testNetwork } from '@/chain';
import { shortAddress } from '@/format';
import { errorText } from '@/data/apiError';
import { ETH_DIGITS, USDC_DIGITS } from '@/state/moneyIn';
import { AddressQR } from '@/ui/AddressQR';
import { Placeholder, colors, quantity, signIn } from '@/ui';
import { Badge, Btn, WEmpty, WError, WText } from '../kit';
import { WDialog, WField } from '../Dialog';
import { wcolor, wradius, wspace } from '../theme';

const QR = 152;

export function WebDeposit() {
  const d = useDeposit();
  const chip = <Badge label={networkChip} tone={testNetwork ? 'warn' : 'live'} />;

  if (d.signedOut)
    return (
      <WDialog title="Deposit" right={chip}>
        <WEmpty
          icon="plus"
          title="Sign in to see your address"
          body="Your wallet is made when you sign in. Money you send to it is yours alone."
          action={{ label: 'Sign in', onPress: signIn }}
        />
      </WDialog>
    );

  return (
    <WDialog
      title="Deposit"
      sub={`Send USDC${isSolana ? ' and a little SOL for fees' : ''} to your wallet on ${chainLabel}.`}
      right={chip}
      width={640}
      testID="web-deposit"
    >
      <View style={{ flexDirection: 'row', gap: wspace.x5, alignItems: 'flex-start' }}>
        {d.address && depositQrWorks ? (
          <View
            style={{
              padding: wspace.x2,
              borderRadius: wradius.panel,
              borderWidth: 1,
              borderColor: wcolor.border,
              backgroundColor: colors.surfaceAlt,
            }}
          >
            <AddressQR value={depositUri(d.address)} size={QR} />
          </View>
        ) : null}
        <View style={{ flex: 1, minWidth: 0, gap: wspace.x3 }}>
          <WField label="Your address">
            <View
              style={{
                padding: wspace.x3,
                borderRadius: wradius.control,
                backgroundColor: colors.inputBg,
                borderWidth: 1,
                borderColor: colors.inputBorder,
              }}
            >
              {/* In full and selectable rather than shortened: it is going to be pasted somewhere. */}
              <WText role="num" selectable style={{ wordBreak: 'break-all' } as never}>
                {d.address ?? 'Setting up your wallet…'}
              </WText>
            </View>
          </WField>
          {d.address ? (
            <View style={{ flexDirection: 'row', gap: wspace.x2, flexWrap: 'wrap' }}>
              <Btn
                variant="primary"
                icon={d.copied ? 'check' : 'copy'}
                label={d.copied ? 'Copied' : 'Copy address'}
                onPress={() => void d.copy()}
              />
              {d.cardsReachHere && d.moonPay.data?.configured ? (
                <Btn
                  label="Buy with card · MoonPay sandbox"
                  loading={d.openingMoonPay}
                  onPress={() => void d.buyWithMoonPay()}
                />
              ) : null}
            </View>
          ) : null}
          <WText role="small" color={colors.ink55}>
            {depositQrWorks && !isSolana ? `Send only USDC on ${chainLabel}.` : depositQrNote}
          </WText>
          {!d.cardsReachHere ? (
            <WText role="small" color={colors.ink50}>
              A card pays in on the real network, not on this copy of it. Use the test USDC below.
            </WText>
          ) : d.moonPay.data && !d.moonPay.data.configured ? (
            <WText role="small" color={colors.ink50}>
              No card deposits here yet. Send USDC from any Solana wallet or exchange to this address.
            </WText>
          ) : d.moonPay.error ? (
            <WText role="small" color={colors.ink50}>
              {errorText(d.moonPay.error)}
            </WText>
          ) : null}
          {d.moonPayError ? (
            <WText role="small" color={colors.down}>
              {d.moonPayError}
            </WText>
          ) : null}
        </View>
      </View>

      <Balances d={d} />
      <Faucet d={d} />
    </WDialog>
  );
}

type D = ReturnType<typeof useDeposit>;

/** What the wallet holds, as the chain last said: kept through a failed read with when it was read, never a guessed zero. */
function Balances({ d }: { d: D }) {
  const { data, dataAt, error } = d.funds;
  const elsewhere =
    data !== undefined && d.address !== undefined && data.owner.toLowerCase() !== d.address.toLowerCase();
  return (
    <WField
      label="Balance"
      right={
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View
            style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: error ? colors.warn : colors.brandMint }}
          />
          <WText role="micro" color={colors.ink45}>
            {error && data ? `Couldn’t refresh · last read ${depositClock(dataAt)}` : 'Read from the chain every 5 s'}
          </WText>
        </View>
      }
    >
      {data ? (
        <View style={{ flexDirection: 'row', gap: wspace.x3 }}>
          <Tile label="USDC" figure={quantity(data.usdc.amount, USDC_DIGITS)} />
          <Tile
            label={data.sol ? 'SOL' : 'ETH'}
            figure={quantity(data.sol ? data.sol.amount : data.eth.amount, data.sol ? 4 : ETH_DIGITS)}
          />
        </View>
      ) : error ? (
        <WError error={error} onRetry={() => void d.funds.refresh()} compact />
      ) : (
        <View style={{ flexDirection: 'row', gap: wspace.x3 }}>
          <Placeholder height={62} style={{ flex: 1, borderRadius: wradius.control }} />
          <Placeholder height={62} style={{ flex: 1, borderRadius: wradius.control }} />
        </View>
      )}
      {elsewhere && data ? (
        <WText role="small" color={colors.down}>
          {`Showing ${shortAddress(data.owner)}, not this address.`}
        </WText>
      ) : null}
    </WField>
  );
}

function Tile({ label, figure }: { label: string; figure: string }) {
  return (
    <View
      style={{
        flex: 1,
        gap: 2,
        padding: wspace.x3,
        borderRadius: wradius.control,
        borderWidth: 1,
        borderColor: wcolor.border,
        backgroundColor: colors.surfaceAlt,
      }}
    >
      <WText role="micro" color={colors.ink45}>
        {label}
      </WText>
      <WText role="numLg" figure="units">
        {figure}
      </WText>
    </View>
  );
}

/** Test funds, only where this network has a faucet; elsewhere the section is simply not there. */
function Faucet({ d }: { d: D }) {
  const status = d.faucet.data;
  if (d.faucet.error && !status) return <WError error={d.faucet.error} onRetry={d.faucet.reload} compact />;
  if (!status) return <Placeholder height={64} style={{ borderRadius: wradius.control }} />;
  if (!status.available || status.usdc === null) return null;
  const o = d.outcome;
  const gasFailed = o?.status === 'sent' && o.eth !== null && 'failed' in o.eth;
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: wspace.x3,
        padding: wspace.x3,
        borderRadius: wradius.control,
        borderWidth: 1,
        borderColor: wcolor.border,
      }}
    >
      <Icon name="sparkle" size={15} color={colors.brandLavender} />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <WText role="bodyStrong">Test funds</WText>
        <WText
          role="small"
          color={o && o.status !== 'sent' ? colors.down : gasFailed ? colors.down : colors.ink50}
          figure="units"
        >
          {o
            ? o.status === 'sent'
              ? `Added ${quantity(o.usdc.amount, 2)} USDC.${gasFailed ? ' Gas top-up failed.' : ''}`
              : o.status === 'blocked'
                ? o.detail
                : o.error
            : status.wallet === null
              ? 'Set up your wallet first.'
              : status.wallet?.nextAt
                ? `Available again ${againIn(status.wallet.nextAt, d.now)}`
                : 'USDC from this test network’s faucet, to try a trade.'}
        </WText>
      </View>
      <Btn
        label={`Get ${quantity(status.usdc, 0)} test USDC`}
        loading={d.asking}
        disabled={!status.wallet?.canAsk}
        onPress={() => void d.ask()}
      />
    </View>
  );
}
