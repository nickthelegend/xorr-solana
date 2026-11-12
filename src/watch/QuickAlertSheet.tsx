/**
 * Set a price alert without leaving the market (2026-11-13): above or below, a level seeded from the live price, one
 * button. A bottom sheet on the phone and a centred dialog on the desktop (`Sheet` decides). The alert is the
 * executor's: it fires each time the price crosses the level, with the app closed, and never trades.
 */
import React, { useState } from 'react';
import { TextInput, View } from 'react-native';
import { usePrice } from '@/data/usePrices';
import { errorText } from '@/data/apiError';
import {
  Button,
  NoteStrip,
  Segmented,
  Sheet,
  Text,
  border,
  colors,
  price as fmtPrice,
  radius,
  space,
  typeScale,
} from '@/ui';
import { toast } from '@/ui/Toast';
import { createPriceAlert } from './quickAlert';

export function QuickAlertSheet({
  symbol,
  name,
  onClose,
}: {
  /** What the alert sweep prices: an xStock symbol or a major's base (`alertSymbol`). */
  symbol: string;
  name?: string;
  onClose: () => void;
}) {
  const { quote } = usePrice(symbol);
  const now = quote?.price;
  const [direction, setDirection] = useState<'above' | 'below'>('above');
  const [level, setLevel] = useState('');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  // Seeded 5% away from the live price on the chosen side until the person types their own.
  const seeded =
    now === undefined ? '' : String(+(now * (direction === 'above' ? 1.05 : 0.95)).toPrecision(5));
  const shown = touched ? level : seeded;
  const value = parseFloat(shown);
  const valid = Number.isFinite(value) && value > 0;
  const wrongSide =
    valid && now !== undefined && (direction === 'above' ? value <= now : value >= now);

  async function save() {
    if (!valid) return;
    setBusy(true);
    setError(undefined);
    try {
      await createPriceAlert(symbol, direction, value);
      toast.success('Alert set', `${symbol} ${direction} ${fmtPrice(value)}`);
      onClose();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      onClose={onClose}
      title={`Alert on ${name ?? symbol}`}
      subtitle={now === undefined ? 'Reading the price…' : `Now ${fmtPrice(now)}`}
      footer={
        <Button
          label={valid ? `Alert me when ${symbol} is ${direction} ${fmtPrice(value)}` : 'Enter a price'}
          disabled={!valid}
          loading={busy}
          onPress={() => void save()}
        />
      }
    >
      <View style={{ gap: space.s14 }}>
        <Segmented
          options={[
            { value: 'above', label: 'Rises above' },
            { value: 'below', label: 'Falls below' },
          ]}
          value={direction}
          onChange={(d) => setDirection(d)}
        />
        <TextInput
          value={shown}
          onChangeText={(t) => {
            setTouched(true);
            setLevel(t.replace(/[^0-9.]/g, ''));
          }}
          keyboardType="decimal-pad"
          accessibilityLabel="Price"
          placeholder="Price in USD"
          placeholderTextColor={colors.ink38}
          style={[
            typeScale.body,
            border.input,
            {
              height: 48,
              borderRadius: radius.tile,
              backgroundColor: colors.inputBg,
              paddingHorizontal: space.s14,
              color: colors.ink,
            },
          ]}
        />
        {wrongSide ? (
          <Text variant="secondarySm" color={colors.warn}>
            {`${symbol} is already ${direction === 'above' ? 'above' : 'below'} that, so it fires on the next check.`}
          </Text>
        ) : null}
        <NoteStrip kind="acted">
          Fires each time the price crosses it, even with the app closed. It never places a trade.
        </NoteStrip>
        {error ? (
          <Text variant="secondarySm" color={colors.down}>
            {`That did not save: ${error}`}
          </Text>
        ) : null}
      </View>
    </Sheet>
  );
}
