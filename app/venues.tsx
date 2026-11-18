/**
 * The venues this wallet's permission may reach, as granted — read from the contract.
 *
 * This is the allowlist the contract enforces on every single route. It is why "the bot can only
 * trade" is a property and not a promise: a swap to an address that is not in this list reverts,
 * whatever the executor intended and whoever is holding its key.
 *
 * It showed `/delegation/params`, which is the list the executor would ask a NEW grant to allow.
 * That is not the list the contract holds for this wallet, and it answers wrongly for anyone who
 * granted before a venue was added or removed: "anything not here reverts" was only true when the
 * grant happened to match today's parameters. The venues now come from `/delegation`, which asks the
 * contract what this wallet actually allowed.
 *
 * The tokens it may pull are the standing approvals, and those have their own screen, read from the
 * chain. The executor's list of what a grant would approve was the same mistake one section down, so
 * it is a link now rather than a second list.
 *
 * Addresses in full. This is a list someone checks against a block explorer, and six characters of
 * a router address identifies nothing.
 */
import React from 'react';
import { isSolana } from '@/chain';
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useGoBack } from '@/nav/useGoBack';
import {
  ArtHero,
  Button,
  ErrorState,
  Fill,
  HeaderBar,
  LoadingRows,
  Panel,
  PanelIcon,
  PanelRow,
  Screen,
  Text,
  colors,
  size,
  space,
} from '@/ui';
import { shownHere } from '@/nav/solanaRoutes';

import { shortAddress } from '@/format';
import { useAsync } from '@/data/useAsync';
import { repos } from '@/data';
import { system } from '@/data/system';

const EMPTY_ART = require('../assets/art/verified.png');

export default function Venues() {
  const goBack = useGoBack();
  const router = useRouter();
  const grant = useAsync(() => repos.wallet.delegation(), []);
  /* Only for the contract's own address, which the permission does not carry. */
  const params = useAsync(() => system.delegationParams(), []);

  const venues = grant.data?.venueAllowlist ?? [];

  return (
    <Screen gutter="none">
      <View style={{ paddingHorizontal: space.gutter }}>
        <HeaderBar onBack={goBack} title={<Text variant="screenTitle">Venues</Text>} />
        <Text variant="meta" style={{ marginTop: space.s4 }}>
          The only places a trade can fill.
        </Text>
      </View>

      <Fill style={{ marginTop: space.s16 }}>
        {grant.error ? (
          <View style={{ paddingHorizontal: space.gutter }}>
            <ErrorState error={grant.error} onRetry={grant.reload} />
          </View>
        ) : grant.loading && grant.data === undefined ? (
          <View style={{ paddingHorizontal: space.gutter }}>
            <LoadingRows count={4} height={size.row} />
          </View>
        ) : !grant.data ? (
          <View style={{ paddingHorizontal: space.gutter }}>
            <ArtHero art={EMPTY_ART} title="Nothing is granted" line="So no trade can fill anywhere yet.">
              <Button label="Set your limits" onPress={() => router.push('/delegate')} />
            </ArtHero>
          </View>
        ) : venues.length === 0 ? (
          <View style={{ paddingHorizontal: space.gutter }}>
            <ArtHero art={EMPTY_ART} title="No venues allowed" line="So no trade can fill anywhere yet." />
          </View>
        ) : (
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{
              paddingHorizontal: space.gutter,
              paddingBottom: space.s30,
              gap: space.s10,
            }}
          >
            {/*
              On Solana there is no contract (2026-09-23): the permission is an SPL approval on the owner's own token
              accounts, and this card read "CONTRACT —" over a dash, as if one should exist and could not be found.
            */}
            <Panel
              title={isSolana ? 'Permission' : 'Contract'}
              // The key the grant names, which is not always the key the executor signs with today.
              sub={`Granted to ${shortAddress(grant.data.delegatePubkey)}`}
              mark={<PanelIcon name="shield" />}
            >
              <Text variant="body" color={colors.ink70}>
                {isSolana
                  ? 'An SPL approval on your USDC, xStock and pre-IPO accounts'
                  : params.data
                    ? shortAddress(params.data.contract)
                    : params.error
                      ? '—'
                      : '· · ·'}
              </Text>
            </Panel>

            <Panel title={venues.length === 1 ? 'One venue' : `${venues.length} venues`} mark={<PanelIcon name="grid" />}>
              {venues.map((v) => (
                <PanelRow key={v} label={v} />
              ))}
            </Panel>

            {/* Approvals exist on the Base build only; on Solana the link would lead to "Not on this network". */}
            {shownHere('/approvals') ? (
              <Button label="What it may pull" variant="ghost" onPress={() => router.push('/approvals')} />
            ) : null}
          </ScrollView>
        )}
      </Fill>
    </Screen>
  );
}
