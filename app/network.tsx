/**
 * Which chain this build is actually pointed at.
 *
 * More useful than it sounds, because this app runs against three: Base mainnet, Base Sepolia, and
 * a mainnet fork. They look identical from every other screen and behave completely differently —
 * 1inch cannot settle on Sepolia, the tokenized equities do not function on the fork, and a block
 * explorer link means nothing on either. Someone reading a price should be able to find out which
 * of those they are looking at without reading the source.
 *
 * The block height comes from the RPC dependency's own detail string in `/health`, which is where
 * the executor already reports it. Parsing it here rather than adding a route keeps one source of
 * truth for "what block are we on".
 *
 * Since 2026-09-15 it is also any network xorr runs on (`/network?key=base-sepolia`, from Networks): the same cards, read
 * from that network's own executor, with what works there. Without a key it is the network this app talks to, and it
 * says when this build and its executor disagree about which chain that is.
 */
import React from 'react';
import { ScrollView, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useGoBack } from '@/nav/useGoBack';
import {
  Button,
  EmptyState,
  ErrorState,
  Fill,
  HeaderBar,
  MiniBadge,
  Panel,
  PanelIcon,
  PanelRow,
  Placeholder,
  Screen,
  Text,
  colors,
  space,
} from '@/ui';
import { shownHere } from '@/nav/solanaRoutes';
import { shortAddress } from '@/format';
import { CHAIN_KEY, isSolana } from '@/chain';
import { API_BASE } from '@/data/apiBase';
import { useAsync } from '@/data/useAsync';
import { readNetwork } from '@/data/networks';
import { deploymentFor, thisDeployment } from '@/networks/deployments';
import { networkStatus } from '@/networks/status';

/**
 * What each chain key means for what the app can actually do, in one line each.
 *
 * Sepolia cannot fill a swap because no aggregator is deployed there; a fork fills against copied liquidity that no
 * public explorer has seen. The reasons live here, not on the screen.
 */
const CHAIN_NOTE: Record<string, string> = {
  base: 'Base mainnet. Real money, real fills.',
  'base-sepolia': 'A test network. Transactions settle; swaps cannot fill.',
  'base-fork': 'A fork of Base. Fills are real here and nowhere else.',
  localnet: 'A local chain. Nothing leaves this machine.',
  'solana-fork':
    'A fork of Solana mainnet. Real USDC and xStocks programs, test money; fills are real here and nowhere else. It restarts once a day with fresh copies of the markets, and test balances start over.',
  'solana-devnet': 'Solana devnet. Test money; xStocks do not trade here.',
  'solana-mainnet': 'Solana mainnet. Real money, real fills.',
  'solana-localnet': 'A local Solana validator. Nothing leaves this machine.',
};

export default function Network() {
  const goBack = useGoBack();
  const router = useRouter();
  const { key } = useLocalSearchParams<{ key?: string }>();
  const current = thisDeployment();
  // The network the link names, or the one this app talks to. A build no deployment serves reads its own executor.
  const named = deploymentFor(key);
  const target = key ? named : current;
  const isThisApp = !key || (current !== undefined && named?.key === current.key);
  const api = target?.api ?? API_BASE;
  const { data, loading, reload } = useAsync(() => readNetwork(api), [api]);

  if (key && !named) {
    return (
      <Screen gutter="none">
        <View style={{ paddingHorizontal: space.gutter }}>
          <HeaderBar onBack={goBack} title={<Text variant="screenTitle">Network</Text>} />
          <EmptyState
            text={`XORR does not run on ${key}.`}
            actionLabel="Every network"
            onAction={() => router.replace('/networks')}
          />
        </View>
      </Screen>
    );
  }

  const health = data && !(data.health instanceof Error) ? data.health : undefined;
  const failed = data && data.health instanceof Error ? data.health : undefined;
  const status = data && target ? networkStatus(target, data) : undefined;

  const rpc = health?.dependencies.find((d) => d.name === 'rpc');
  const gas = health?.dependencies.find((d) => d.name === 'gas');
  const block = /block (\d+)/.exec(rpc?.detail ?? '')?.[1];
  // Which chain the network is meant to be: this build's own key here, the deployment's key for another network.
  const expected = isThisApp ? CHAIN_KEY : target?.key;
  const disagree = health !== undefined && expected !== undefined && health.chain !== expected;

  return (
    <Screen gutter="none">
      <View style={{ paddingHorizontal: space.gutter }}>
        <HeaderBar onBack={goBack} title={<Text variant="screenTitle">Network</Text>} />
      </View>

      <Fill style={{ marginTop: space.s16 }}>
        {failed ? (
          <View style={{ paddingHorizontal: space.gutter }}>
            <ErrorState error={failed} onRetry={reload} />
          </View>
        ) : loading && !data ? (
          <View style={{ paddingHorizontal: space.gutter }}>
            <Placeholder height={150} />
          </View>
        ) : !health ? null : (
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{
              paddingHorizontal: space.gutter,
              paddingBottom: space.s30,
              gap: space.s14,
            }}
          >
            {/* Sanctum's status sheet (2026-11-19): the chain as the one big thing, what it means under it. */}
            <View style={{ alignItems: 'center', paddingVertical: space.s12, gap: space.s6 }}>
              <PanelIcon name="grid" size={64} tone="accent" />
              <Text variant="title" style={{ marginTop: space.s6 }}>
                {target?.name ?? health.chain}
              </Text>
              {isThisApp && target ? <MiniBadge label="This app" /> : null}
              {target ? <Text variant="meta">{`Chain ${target.chainId} · ${health.chain}`}</Text> : null}
              <Text variant="body" color={colors.ink70} align="center" style={{ marginTop: space.s4 }}>
                {/* The consequence, not just the name: "base-fork" tells a reader nothing about a missing explorer link. */}
                {CHAIN_NOTE[health.chain] ?? 'An unrecognised chain key. Treat everything here with suspicion.'}
              </Text>
            </View>

            {disagree ? (
              <Panel>
                <Text variant="body" color={colors.warn}>
                  {isThisApp
                    ? `This build expects ${expected}, and its executor serves ${health.chain}.`
                    : `Its executor serves ${health.chain}, not ${expected}.`}
                </Text>
              </Panel>
            ) : null}

            {status ? (
              <Panel title="What works here" mark={<PanelIcon name="check" />}>
                <PanelRow
                  label="Trades"
                  value={status.trades === 'fill' ? 'Settle here' : status.trades === 'watch' ? 'Watch only' : '—'}
                  status={status.trades === 'fill' ? 'ok' : status.trades === 'watch' ? 'warn' : undefined}
                />
                <PanelRow
                  label="Idle cash"
                  value={status.earn === true ? 'Can earn' : status.earn === false ? 'Cannot earn here' : '—'}
                  status={status.earn === true ? 'ok' : status.earn === false ? 'warn' : undefined}
                />
                {target?.test ? <PanelRow label="Money" value="Test, not real" tone="muted" /> : null}
              </Panel>
            ) : null}

            <Panel title="Details" mark={<PanelIcon name="document" />}>
              {block ? <PanelRow label="Block" value={Number(block).toLocaleString('en-US')} /> : null}
              {rpc?.ms === undefined ? null : <PanelRow label="RPC answered in" value={`${rpc.ms}ms`} tone="muted" />}
              {/*
                On Solana the permission is an SPL approval to a key, not a contract (2026-09-23): "Delegation contract"
                named a thing that does not exist on this network, over the address of the bot's delegate.
              */}
              <PanelRow label={isSolana ? 'Delegate key' : 'Delegation contract'} value={shortAddress(health.delegation)} />
              {/*
                The bot pays its own gas and never touches the user's funds, a claim `/verify` checks; this is where the
                balance behind it lives.
              */}
              {gas ? <PanelRow label="Gas wallet" value={gas.detail ?? '—'} tone="muted" /> : null}
              {target?.explorer ? <PanelRow label="Explorer" value={target.explorer.replace(/^https:\/\//, '')} tone="muted" /> : null}
            </Panel>

            {/* System reads this app's own executor, so it is offered only here. */}
            {isThisApp ? (
              <Button label="Everything the system needs" variant="ghost" onPress={() => router.push('/system')} />
            ) : null}
            {/* The network list is a Base screen; on Solana the link would lead to "Not on this network". */}
            {shownHere('/networks') ? (
              <Button label="Every network" variant="ghost" onPress={() => router.push('/networks')} />
            ) : null}
          </ScrollView>
        )}
      </Fill>
    </Screen>
  );
}
