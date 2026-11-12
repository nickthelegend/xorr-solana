/**
 * A trade's receipt — `/trades/<signature>` (2026-11-13): what you asked for, what it filled at, the fees, when it
 * landed, and the Solscan link built from the transaction's own signature, so anyone can check it on chain. A figure
 * the transaction does not carry says why. On a desktop window it is the desktop receipt.
 */
import React from 'react';
import { Linking, ScrollView, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useLocalSearchParams } from 'expo-router';
import { useGoBack } from '@/nav/useGoBack';
import { useDesktop } from '@/desktop/useDesktop';
import { useAsync } from '@/data/useAsync';
import { me } from '@/data/me';
import { fillGap, fillTitle, receiptLines } from '@/trade/fillText';
import { WebReceipt } from '@/web/portfolio/WebTrades';
import {
  Button,
  DetailRow,
  ErrorState,
  HeaderBar,
  LoadingRows,
  Screen,
  SheetCard,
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
          contentContainerStyle={{ gap: space.s18, paddingTop: space.s16, paddingBottom: space.s30 }}
        >
          <View style={{ gap: space.s4 }}>
            <Text variant="cardTitleLg">{fillTitle(f)}</Text>
            <Text variant="secondary" color={colors.ink55}>
              Settled on Solana. The transaction is the record.
            </Text>
          </View>
          <SheetCard padding={space.s16}>
            {receiptLines(f).map(([label, value]) => (
              <DetailRow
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
          </SheetCard>
          {fillGap(f) ? (
            <Text variant="secondarySm" color={colors.ink45}>
              {fillGap(f)}
            </Text>
          ) : null}
          <Button label="View on Solscan" variant="ghost" onPress={() => void Linking.openURL(f.solscan)} />
        </ScrollView>
      )}
    </Screen>
  );
}
