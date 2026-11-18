/**
 * A trade's receipt — `/trades/<signature>` (2026-11-13): what you asked for, what it filled at, the fees, when it
 * landed, and the Solscan link built from the transaction's own signature, so anyone can check it on chain. A figure
 * the transaction does not carry says why. On a desktop window it is the desktop receipt.
 */
import React from 'react';
import { Linking, ScrollView } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useGoBack } from '@/nav/useGoBack';
import { useDesktop } from '@/desktop/useDesktop';
import { useAsync } from '@/data/useAsync';
import { me } from '@/data/me';
import { fillGap, fillNotional, fillTitle, receiptLines } from '@/trade/fillText';
import { WebReceipt } from '@/web/portfolio/WebTrades';
import {
  AmountHero,
  Button,
  ErrorState,
  HeaderBar,
  LoadingRows,
  Panel,
  PanelIcon,
  PanelRow,
  Screen,
  Text,
  colors,
  space,
} from '@/ui';
import { toast } from '@/ui/Toast';

export default function Receipt() {
  const { signature } = useLocalSearchParams<{ signature: string }>();
  const sig = String(signature ?? '');
  return useDesktop() ? <WebReceipt signature={sig} /> : <PhoneReceipt signature={sig} />;
}

function PhoneReceipt({ signature }: { signature: string }) {
  const goBack = useGoBack();
  const router = useRouter();
  const fill = useAsync(() => me.fill(signature), [signature]);
  const f = fill.data;
  return (
    <Screen>
      <HeaderBar onBack={goBack} title={<Text variant="screenTitle">Receipt</Text>} />
      {fill.error ? (
        <ErrorState error={fill.error} onRetry={fill.reload} />
      ) : !f ? (
        <LoadingRows count={8} />
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ gap: space.s14, paddingTop: space.s8, paddingBottom: space.s30 }}
        >
          {/* Sanctum's withdraw confirmation (2026-11-19): what moved, big and centred, then one card of details. */}
          <AmountHero figure={fillNotional(f) ?? fillTitle(f)} sub={fillNotional(f) ? fillTitle(f) : undefined} />
          <Panel title="Settled on Solana" sub="The transaction is the record" mark={<PanelIcon name="check" tone="up" />}>
            {receiptLines(f).map(([label, value]) => (
              <PanelRow
                key={label}
                label={label}
                value={value}
                onPress={
                  label === 'Signature'
                    ? async () => {
                        await Clipboard.setStringAsync(f.signature);
                        toast.success('Signature copied');
                      }
                    : undefined
                }
              />
            ))}
          </Panel>
          {fillGap(f) ? (
            <Text variant="meta" color={colors.ink40} style={{ paddingHorizontal: space.s4 }}>
              {fillGap(f)}
            </Text>
          ) : null}
          <Button
            label="View position"
            onPress={() => router.push({ pathname: '/position/[id]', params: { id: f.signature, kind: 'fill' } })}
          />
          <Button label="View on Solscan" variant="secondary" onPress={() => void Linking.openURL(f.solscan)} />
        </ScrollView>
      )}
    </Screen>
  );
}
