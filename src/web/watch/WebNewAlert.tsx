/**
 * A new price alert on the desktop (2026-11-13): a dialog over Settings or the Inbox it was opened from. A symbol, which
 * way, and a level started 5% from the live price; it fires each time the price crosses the level, even with the app
 * closed, and never trades. The form is the phone screen's (`useNewAlert`).
 */
import React from 'react';
import { View } from 'react-native';
import { useGoBack } from '@/nav/useGoBack';
import { useNewAlert } from '@/watch/useNewAlert';
import { price as fmtPrice } from '@/format';
import { colors } from '@/ui';
import { Btn, TabStrip, WText } from '../kit';
import { WDialog, WField, WInput, WNote } from '../Dialog';
import { wspace } from '../theme';

export function WebNewAlert() {
  const close = useGoBack('/alerts');
  const a = useNewAlert(close);
  return (
    <WDialog
      title="New price alert"
      sub="Tells you when a price crosses a level. It never trades."
      width={480}
      testID="web-new-alert"
      footer={
        <>
          {a.error ? (
            <WText role="small" color={colors.down}>
              {`That did not save: ${a.error}`}
            </WText>
          ) : null}
          <Btn
            variant="primary"
            size="lg"
            icon="bell"
            label={
              a.valid
                ? `Alert me when ${a.sym} is ${a.direction} ${fmtPrice(Number(a.level))}`
                : a.unpriceable
                  ? `Nothing prices ${a.symbol.trim()}`
                  : 'Enter a symbol and a price'
            }
            disabled={!a.valid}
            loading={a.busy}
            onPress={() => void a.create()}
          />
        </>
      }
    >
      <WField
        label="Symbol"
        hint={
          a.unpriceable
            ? `Nothing prices ${a.symbol.trim()}, so an alert on it could never fire.`
            : a.quote?.price !== undefined
              ? `${a.sym} is ${fmtPrice(a.quote.price)} now.`
              : undefined
        }
      >
        <WInput
          value={a.symbol}
          onChangeText={a.setSymbol}
          autoCapitalize="characters"
          autoCorrect={false}
          accessibilityLabel="Symbol"
          placeholder="NVDAx, SOL, TSLAx"
          autoFocus
        />
      </WField>
      <WField label="When it">
        <TabStrip
          label="Direction"
          tabs={[
            { value: 'above', label: 'Rises above' },
            { value: 'below', label: 'Falls below' },
          ]}
          value={a.direction}
          onChange={a.setDirection}
        />
      </WField>
      <WField label={a.direction === 'above' ? 'Above' : 'Below'}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x2 }}>
          <WText role="numLg" color={colors.ink50}>
            $
          </WText>
          <WInput
            value={a.level}
            onChangeText={a.setLevel}
            inputMode="decimal"
            keyboardType="decimal-pad"
            accessibilityLabel={a.direction === 'above' ? 'Above' : 'Below'}
            style={{ flex: 1 }}
          />
        </View>
      </WField>
      <WNote>{`Fires each time the price crosses ${a.direction} it, even with the app closed.`}</WNote>
    </WDialog>
  );
}
