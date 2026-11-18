/**
 * Add custom alert — PLAN.md 10.9 [G14]. Screen 18's ghost button had no destination.
 *
 * And then it had one that did nothing: the screen built an alert object and called
 * `goBack()`, so it looked like it worked and remembered nothing. An alert that is not
 * persisted is an alert that will not fire.
 */
import React from 'react';
import { TextInput, View } from 'react-native';
import { useGoBack } from '@/nav/useGoBack';
import {
  Button,
  CloseButton,
  Fill,
  Panel,
  PanelIcon,
  Screen,
  Segmented,
  Text,
  colors,
  radius,
  space,
  typeScale,
} from '@/ui';
import { price as fmtPrice } from '@/format';
import { useNewAlert } from '@/watch/useNewAlert';
import { useDesktop } from '@/desktop/useDesktop';
import { WebNewAlert } from '@/web/watch/WebNewAlert';


const FIELD_H = 48;

export default function NewAlertRoute() {
  return useDesktop() ? <WebNewAlert /> : <NewAlert />;
}

function NewAlert() {
  const goBack = useGoBack();
  const { symbol, setSymbol, sym, unpriceable, direction, setDirection, level, setLevel, valid, busy, error, create } =
    useNewAlert(goBack);

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text variant="screenTitle">New alert</Text>
        <CloseButton onPress={() => goBack()} />
      </View>

      <Text variant="meta" style={{ marginTop: space.s4 }}>
        Tells you when a price crosses a level. It never trades.
      </Text>

      {/*
        The kind selector is gone, because it was never real.

        It switched an internal `kind` between price, agent and risk and the form below never
        changed: the same Symbol and Above fields, the same "Alert me when X is above $Y" button.
        Tapping Agent or Risk looked like a dead control — nothing on screen moved — and was worse
        than dead, because it then POSTed `kind: 'agent'` carrying `{ above: 95 }`. The executor
        evaluates an agent alert by looking for an agent and a risk alert by reading the policy,
        so either one would have been created successfully and then failed every time it ran.

        This screen builds a price alert, which is what its first line says. Agent and risk
        alerts need fields this form does not have, so it does not offer to make them half-built.
      */}
      {/* Sanctum's form (2026-11-19): every field in one grey card, the one action docked below. */}
      <Fill style={{ marginTop: space.s16, gap: space.s12 }}>
        <Panel title="Price alert" sub="Watched by the server, not this phone" mark={<PanelIcon name="bell" />} style={{ gap: space.s14 }}>
          <Field label="Symbol" value={symbol} onChange={setSymbol} autoCapitalize="characters" />
          <Segmented
            options={[
              { value: 'above', label: 'Rises above' },
              { value: 'below', label: 'Falls below' },
            ]}
            value={direction}
            onChange={setDirection}
          />
          <Field label={direction === 'above' ? 'Above' : 'Below'} value={level} onChange={setLevel} keyboard="decimal-pad" />
          {/*
            What the executor's sweep actually does (server/src/alerts/evaluate.ts): it fires when the price reaches the
            level, disarms, re-arms once the price is back under it, and fires again on the next crossing.
          */}
          <Text variant="meta">{`Fires each time the price crosses ${direction} it, even with the app closed.`}</Text>
        </Panel>

        {error ? (
          <Text variant="meta" color={colors.down}>
            {`That did not save: ${error}`}
          </Text>
        ) : null}
      </Fill>

      <Button
        label={
          valid
            ? `Alert me when ${sym} is ${direction} ${fmtPrice(Number(level))}`
            : unpriceable
              ? `Nothing prices ${symbol.trim()}`
              : 'Enter a symbol and a price'
        }
        disabled={!valid}
        loading={busy}
        onPress={() => void create()}
      />
    </Screen>
  );
}

function Field({
  label,
  value,
  onChange,
  keyboard = 'default',
  autoCapitalize = 'none',
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  keyboard?: 'default' | 'decimal-pad';
  autoCapitalize?: 'none' | 'characters';
}) {
  return (
    <View style={{ gap: space.s6 }}>
      <Text variant="meta">{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        keyboardType={keyboard}
        autoCapitalize={autoCapitalize}
        autoCorrect={false}
        accessibilityLabel={label}
        style={[
          typeScale.body,
          {
            height: FIELD_H,
            borderRadius: radius.tile,
            backgroundColor: colors.control,
            paddingHorizontal: space.s14,
            color: colors.ink,
          },
        ]}
      />
    </View>
  );
}
