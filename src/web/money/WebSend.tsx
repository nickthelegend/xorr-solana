/**
 * Send on the desktop (2026-11-13): a dialog. Money leaves only to an address on your allowlist, and a new address is
 * usable only after the executor's cooling-off (PLAN.md §3.4), so the destination is chosen from that list, never
 * typed, and a new one is added here with the wait it carries said beside it. You sign the transfer with your own
 * wallet. Every read and check is the phone screen's (`useSendForm`).
 */
import React, { useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSendForm } from '@/wallet/useSendForm';
import { isValidAddress, usableFromText, usableIn } from '@/wallet/allowlist';
import { isSolana, networkChip, testNetwork } from '@/chain';
import { shortAddress } from '@/format';
import { errorText } from '@/data/apiError';
import { colors, money, quantity, signIn } from '@/ui';
import { toast } from '@/ui/Toast';
import { Badge, Btn, Hoverable, WEmpty, WText } from '../kit';
import { WChoice, WDialog, WField, WInput, WNote } from '../Dialog';
import { wcolor, wradius, wspace } from '../theme';

export function WebSend() {
  const router = useRouter();
  const f = useSendForm();
  const [adding, setAdding] = useState(false);
  const chip = <Badge label={networkChip} tone={testNetwork ? 'warn' : 'live'} />;

  if (f.signedOut)
    return (
      <WDialog title="Send" right={chip}>
        <WEmpty
          icon="send"
          title="Sign in to send"
          body="Sends go from your own wallet to addresses on your allowlist."
          action={{ label: 'Sign in', onPress: signIn }}
        />
      </WDialog>
    );

  const showAdd = adding || (!f.listLoading && !f.listError && f.addresses.length === 0);

  return (
    <WDialog
      title="Send"
      sub="Only to addresses on your allowlist. You sign it with your wallet."
      right={chip}
      width={560}
      testID="web-send"
      footer={
        <>
          {f.problem && f.amount ? (
            <WText role="small" color={colors.down}>
              {f.problem}
            </WText>
          ) : null}
          {f.error ? (
            <WText role="small" color={colors.down}>
              {f.error}
            </WText>
          ) : null}
          {f.txHash ? (
            <WNote tone="ok">{`Sent. ${f.txHash.slice(0, 10)}…${f.txHash.slice(-8)}`}</WNote>
          ) : null}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x3 }}>
            <Btn
              variant="ghost"
              label="Withdraw everything"
              onPress={() => router.push('/withdraw-everything')}
            />
            <View style={{ flex: 1 }} />
            <Btn
              variant="primary"
              size="lg"
              icon="send"
              label={f.busy ? 'Signing…' : f.ready && f.entry ? `Send ${f.amount} ${f.symbol}` : 'Send'}
              disabled={!f.ready || f.busy}
              onPress={f.send}
              style={{ minWidth: 180 }}
            />
          </View>
        </>
      }
    >
      <WField
        label="To"
        right={
          f.addresses.length > 0 && !adding ? (
            <Btn size="sm" variant="ghost" icon="plus" label="Add address" onPress={() => setAdding(true)} />
          ) : null
        }
      >
        {f.listLoading ? (
          <WText role="small" color={colors.ink50}>
            Loading your allowlist…
          </WText>
        ) : f.listError && f.addresses.length === 0 ? (
          <WText role="small" color={colors.down}>
            {`Couldn’t load your allowlist: ${errorText(f.listError)}`}
          </WText>
        ) : (
          <View style={{ gap: wspace.x2 }}>
            {f.usable.map((a) => (
              <WChoice
                key={a.address}
                title={a.label}
                detail={a.address}
                selected={a.address === f.entry?.address}
                onPress={() => f.setChosen(a.address)}
              />
            ))}
            {f.linkedNotUsable && f.linkedTo ? (
              <WText role="small" color={colors.down}>
                {`${shortAddress(f.linkedTo)} is not a usable address on your allowlist yet. Add it, or choose one above.`}
              </WText>
            ) : null}
            {f.pending.map((a) => (
              <View
                key={a.address}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: wspace.x3,
                  padding: wspace.x3,
                  borderRadius: wradius.control,
                  borderWidth: 1,
                  borderStyle: 'dashed',
                  borderColor: wcolor.borderStrong,
                }}
              >
                <View style={{ flex: 1, minWidth: 0 }}>
                  <WText role="bodyStrong" color={colors.ink70} numberOfLines={1}>
                    {a.label}
                  </WText>
                  <WText role="small" color={colors.ink45} numberOfLines={1}>
                    {shortAddress(a.address)}
                  </WText>
                </View>
                <Badge
                  label={`Usable from ${usableFromText(a)}${f.serverTime !== undefined ? `, ${usableIn(a, f.serverTime)}` : ''}`}
                  tone="warn"
                />
              </View>
            ))}
          </View>
        )}
        {showAdd ? (
          <AddAddress
            first={f.addresses.length === 0}
            coolingOffHours={f.coolingOffHours}
            onAdd={f.addAddress}
            onCancel={f.addresses.length > 0 ? () => setAdding(false) : undefined}
          />
        ) : null}
      </WField>

      <WField label="Token">
        {f.listed.error ? (
          <WText role="small" color={colors.down}>
            Couldn’t load tokens.
          </WText>
        ) : f.listed.loading && !f.listed.data ? (
          <WText role="small" color={colors.ink50}>
            Loading…
          </WText>
        ) : f.sendable.length === 0 ? (
          <WText role="small" color={colors.ink50}>
            Nothing to send here.
          </WText>
        ) : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {f.sendable.map((t) => {
              const on = t.symbol === f.symbol;
              return (
                <Hoverable
                  key={t.symbol}
                  accessibilityRole="radio"
                  accessibilityLabel={t.symbol}
                  accessibilityState={{ checked: on }}
                  onPress={() => {
                    f.setSymbol(t.symbol);
                    // An amount of one token is not an amount of another.
                    f.setAmount('');
                  }}
                  hoverStyle={on ? null : { backgroundColor: wcolor.hover }}
                  style={{
                    height: 28,
                    paddingHorizontal: wspace.x3,
                    borderRadius: wradius.full,
                    justifyContent: 'center',
                    borderWidth: 1,
                    borderColor: on ? colors.ink70 : wcolor.borderStrong,
                    backgroundColor: on ? colors.control : 'transparent',
                  }}
                >
                  <WText role="smallStrong" color={on ? colors.ink : colors.ink65}>
                    {t.symbol}
                  </WText>
                </Hoverable>
              );
            })}
          </View>
        )}
      </WField>

      <WField label="Amount">
        <WInput
          large
          value={f.amount}
          onChangeText={f.setAmount}
          placeholder="0.00"
          inputMode="decimal"
          keyboardType="decimal-pad"
          accessibilityLabel={`Amount in ${f.symbol}`}
        />
        <View style={{ gap: 4 }}>
          <Line
            label="Balance"
            value={
              f.held !== undefined ? `${quantity(f.held)} ${f.symbol}` : f.heldLoading ? 'Reading…' : 'Unavailable'
            }
            figure="units"
          />
          <Line
            label="Network fee"
            value={f.feeUsd !== undefined ? `≈ ${money(f.feeUsd)}` : f.fee.loading ? 'Estimating…' : '—'}
            figure="market"
          />
        </View>
      </WField>
    </WDialog>
  );
}

function Line({ label, value, figure }: { label: string; value: string; figure: 'units' | 'market' }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <WText role="small" color={colors.ink50}>
        {label}
      </WText>
      <WText role="num" color={colors.ink70} figure={figure}>
        {value}
      </WText>
    </View>
  );
}

/** A new destination: a name and the address, checked here and again by the executor, which starts its cooling-off. */
function AddAddress({
  first,
  coolingOffHours,
  onAdd,
  onCancel,
}: {
  first: boolean;
  coolingOffHours: number | undefined;
  onAdd: (label: string, address: string) => Promise<unknown>;
  onCancel?: () => void;
}) {
  const [label, setLabel] = useState('');
  const [address, setAddress] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const trimmed = address.trim();
  const valid = label.trim().length > 0 && isValidAddress(trimmed);
  return (
    <View
      style={{
        gap: wspace.x3,
        padding: wspace.x3,
        borderRadius: wradius.control,
        borderWidth: 1,
        borderColor: wcolor.border,
        backgroundColor: colors.surfaceAlt,
      }}
    >
      <WText role="bodyStrong">{first ? 'Add your first address' : 'Add an address'}</WText>
      <View style={{ flexDirection: 'row', gap: wspace.x2 }}>
        <WInput
          value={label}
          onChangeText={setLabel}
          placeholder="Name, e.g. My Phantom"
          maxLength={40}
          accessibilityLabel="Address name"
          style={{ width: 170 }}
        />
        <WInput
          value={address}
          onChangeText={(t) => {
            setAddress(t);
            setProblem('');
          }}
          placeholder={isSolana ? 'Solana address' : 'Address'}
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel="Address"
          style={{ flex: 1 }}
        />
      </View>
      <WText role="micro" color={colors.ink45}>
        {coolingOffHours !== undefined
          ? `A new address can receive after ${coolingOffHours} h. Nothing can be sent anywhere else.`
          : 'A new address unlocks after a cooling-off period. Nothing can be sent anywhere else.'}
      </WText>
      {trimmed && !isValidAddress(trimmed) ? (
        <WText role="small" color={colors.down}>
          {isSolana ? 'That is not a Solana address.' : 'That is not a valid address.'}
        </WText>
      ) : null}
      {problem ? (
        <WText role="small" color={colors.down}>
          {problem}
        </WText>
      ) : null}
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: wspace.x2 }}>
        {onCancel ? <Btn size="sm" variant="ghost" label="Cancel" onPress={onCancel} /> : null}
        <Btn
          size="sm"
          label="Add to allowlist"
          disabled={!valid}
          loading={busy}
          onPress={async () => {
            setBusy(true);
            setProblem('');
            try {
              await onAdd(label.trim(), trimmed);
              toast.success('Address added', 'It becomes usable after the cooling-off.');
              setLabel('');
              setAddress('');
              onCancel?.();
            } catch (e) {
              setProblem(errorText(e));
            } finally {
              setBusy(false);
            }
          }}
        />
      </View>
    </View>
  );
}
