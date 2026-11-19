/**
 * Send / withdraw — PLAN.md 10.6 [G14].
 *
 * PLAN.md §3.4: withdrawals may go ONLY to a user-allowlisted destination. This screen cannot
 * enter a free-form address on purpose — that constraint is the product, not a limitation.
 *
 * It used to say withdrawals were "not enabled in this build", for two reasons, one of which was
 * wrong: that the executor has no transfer-out path (true, and deliberate — an executor that can
 * move funds out is a custodian) and that "the wallet is a devnet wallet whose key the executor
 * holds" (false since the Privy pivot, and the opposite of the product's central claim).
 *
 * The withdrawal was never the executor's to make. The owner signs it with their own embedded
 * wallet, the same way they sign the grant. Since PLAN.md 4.9 the list is the executor's: only the
 * addresses its clock says are usable can be chosen here, a pending one says when it will be, and
 * `useWithdraw` asks the executor again immediately before a signature is requested.
 */
import React from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useGoBack } from '@/nav/useGoBack';
import {
  BackButton,
  Button,
  Fill,
  NoteStrip,
  Panel,
  PanelIcon,
  PanelRow,
  Pill,
  Press,
  Price,
  Screen,
  Text,
  colors,
  money,
  quantity,
  size,
  space,
  typeScale,
  SignInPrompt,
} from '@/ui';
import { Icon } from '@/design/Icon';
import { usableFromText, usableIn } from '@/wallet/allowlist';
import { useSendForm } from '@/wallet/useSendForm';
import { useDesktop } from '@/desktop/useDesktop';
import { WebSend } from '@/web/money/WebSend';
import { shortAddress } from '@/format';
import { NetworkChip } from '@/networks/NetworkChip';
import { ListRise } from '@/ui/ListRise';
import { Rise } from '@/ui/Rise';

export default function SendRoute() {
  return useDesktop() ? <WebSend /> : <Send />;
}

function Send() {
  const router = useRouter();
  const goBack = useGoBack();
  const {
    addresses,
    usable,
    pending,
    serverTime,
    listLoading,
    listError,
    linkedTo,
    linkedNotUsable,
    setChosen,
    entry,
    amount,
    setAmount,
    symbol,
    setSymbol,
    sendable,
    listed,
    held,
    heldLoading,
    problem,
    fee,
    feeUsd,
    ready,
    busy,
    error,
    txHash,
    signedOut,
    send,
  } = useSendForm();

  const header = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s8 }}>
      <BackButton onPress={() => goBack()} />
      <Text variant="screenTitle" style={{ flex: 1 }}>
        Send
      </Text>
      <NetworkChip />
    </View>
  );

  // Signed out there is no allowlist, balance or wallet to send from: one way in, not three dashes and an error.
  if (signedOut) {
    return (
      <Screen>
        {header}
        <SignInPrompt text="Sign in to send." />
      </Screen>
    );
  }

  return (
    <Screen>
      {header}

      <Fill style={{ marginTop: space.s8 }}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: space.s24, gap: space.s14 }}
        >
          {/* Sanctum's withdraw screen (2026-11-19): the amount, big and centred, over what it is in and what is held. */}
          <Rise index={0} style={{ alignItems: 'center', paddingTop: space.s20, paddingBottom: space.s8, gap: space.s6 }}>
            <TextInput
              value={amount}
              onChangeText={setAmount}
              placeholder="0.00"
              placeholderTextColor={colors.ink30}
              keyboardType="decimal-pad"
              inputMode="decimal"
              accessibilityLabel={`Amount in ${symbol}`}
              style={[typeScale.amount, { color: colors.ink, padding: 0, textAlign: 'center', minWidth: 160 }]}
            />
            {/*
              A dash, never a confident 0.00, when the balance could not be read, and never a dash for one that simply
              has not arrived yet (measured at twenty-five seconds on the simulator once).
            */}
            <Price variant="meta" figure="units" color={colors.ink55}>
              {held !== undefined
                ? `${symbol} · ${quantity(held)} available`
                : heldLoading
                  ? `${symbol} · · · ·`
                  : `${symbol} · balance unknown`}
            </Price>
          </Rise>

          {/*
            No pills is not a list of nothing: a token list that failed, is loading or is empty each says so.
          */}
          {listed.error ? (
            <Text variant="meta" color={colors.down} align="center">
              Couldn’t load tokens.
            </Text>
          ) : listed.loading && !listed.data ? (
            <Text variant="meta" align="center">
              Loading tokens…
            </Text>
          ) : sendable.length === 0 ? (
            <Text variant="meta" align="center">
              Nothing to send here.
            </Text>
          ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.s8 }}>
              {sendable.map((t, i) => (
                <ListRise key={t.symbol} index={i} from={1}>
                  <Pill
                    label={t.symbol}
                    selected={t.symbol === symbol}
                    onPress={() => {
                      setSymbol(t.symbol);
                      // An amount of one token is not an amount of another.
                      setAmount('');
                    }}
                  />
                </ListRise>
              ))}
            </ScrollView>
          )}

          <Rise index={2}>
            <Panel
              title="To"
              sub="Only addresses on your allowlist"
              mark={<PanelIcon name="send" />}
              action={{ label: 'Manage', onPress: () => router.push('/allowlist') }}
            >
              {listLoading ? (
                <Text variant="meta">Loading…</Text>
              ) : listError && addresses.length === 0 ? (
                // A list that could not be read is not an empty list, and must not look like one.
                <Text variant="meta" color={colors.down}>
                  Couldn’t load your allowlist.
                </Text>
              ) : addresses.length === 0 ? (
                <PanelRow label="No addresses yet" value="Add one" tone="accent" onPress={() => router.push('/allowlist')} />
              ) : (
                <View>
                  {usable.map((a) => {
                    const on = a.address === entry?.address;
                    return (
                      <Press
                        key={a.address}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: on }}
                        accessibilityLabel={`${a.label}, ${a.address}`}
                        onPress={() => setChosen(a.address)}
                        style={{ minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: space.s10 }}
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
                  {/* A linked destination that cannot be sent to yet is named, never swapped for another (2026-09-26). */}
                  {linkedNotUsable && linkedTo ? (
                    <Text variant="meta" color={colors.down} style={{ marginTop: space.s6 }}>
                      {shortAddress(linkedTo)} is not usable on your allowlist yet. Add it, or choose one above.
                    </Text>
                  ) : null}
                  {/* Pending addresses are shown and cannot be chosen: when each becomes usable is the executor's answer. */}
                  {pending.map((a) => (
                    <PanelRow
                      key={a.address}
                      label={`${a.label} · ${shortAddress(a.address)}`}
                      value={serverTime !== undefined ? usableIn(a, serverTime) : usableFromText(a)}
                      tone="muted"
                    />
                  ))}
                </View>
              )}
            </Panel>
          </Rise>

          <Rise index={3}>
            <Panel>
              {/* The network's price for sending, not the person's money: it stays while balances are hidden. */}
              <PanelRow
                label="Network fee"
                value={
                  <Price variant="rowValue" figure="market">
                    {feeUsd !== undefined ? `≈ ${money(feeUsd)}` : fee.loading ? '· · ·' : '—'}
                  </Price>
                }
              />
              <PanelRow label="New addresses" value="Usable after a wait" tone="muted" />
            </Panel>
          </Rise>

          {/* A problem is said once there is an amount to say it about. A list that failed says so in the list. */}
          {problem && amount ? (
            <Text variant="meta" color={colors.down} align="center">
              {problem}
            </Text>
          ) : null}
          {error ? (
            <Text variant="meta" color={colors.down} align="center">
              {error}
            </Text>
          ) : null}
          {txHash ? (
            <NoteStrip kind="acted">
              Sent. {txHash.slice(0, 10)}…{txHash.slice(-8)}
            </NoteStrip>
          ) : null}
        </ScrollView>
      </Fill>

      <Button label={busy ? 'Signing…' : 'Send'} disabled={!ready || busy} onPress={send} />
      <Press
        onPress={() => router.push('/withdraw-everything')}
        accessibilityRole="button"
        accessibilityLabel="Withdraw everything"
        hitHeight={size.hit}
        style={{ marginTop: space.s10, alignItems: 'center' }}
      >
        <Text variant="meta">Withdraw everything ›</Text>
      </Press>
    </Screen>
  );
}
