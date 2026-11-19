/**
 * The daily cap, what it has spent, and what is left.
 *
 * `/limits` has always been the number that decides whether the next run happens, and the app only
 * ever showed it as a consequence — a strategy that came back `daily_cap` with no way to see how
 * close it was. A limit you cannot watch approaching is a limit you only meet by surprise.
 *
 * The bar is a proportion, not a decoration: it fills by the spend that governs, so the gap between
 * the fill and the end is the money still available today. Nothing here is animated except that
 * width, which is the one thing on screen that is genuinely a quantity changing.
 *
 * What is left, the bar and the spend under it come from one basis. The cap is enforced twice — by
 * the contract, and against the executor's own tally — and `/limits` sends the stricter remainder
 * beside the contract's spend. Printed side by side those read "$908.05 spent" and "$1,855.95" left
 * under a $2,810 cap: $46 that neither number accounted for. See `limitsView`.
 */
import React from 'react';
import { useDesktop } from '@/desktop/useDesktop';
import { WebAgentHome } from '@/web/agent/WebAgentHome';
import { View } from 'react-native';
import { useGoBack } from '@/nav/useGoBack';
import {
  ErrorState,
  Fill,
  HeaderBar,
  Panel,
  PanelIcon,
  PanelRow,
  Placeholder,
  Price,
  Screen,
  Text,
  colors,
  space,
} from '@/ui';
import { money } from '@/format';
import { useAsync } from '@/data/useAsync';
import { limitsView, system } from '@/data/system';
import { expiryState } from '@/state/derived';
import { Rise } from '@/ui/Rise';
import { RollingNumber } from '@/ui/RollingNumber';

/** The spend bar. Tall enough to read as a quantity, short enough not to read as a control. */
const BAR_H = 8;

export default function LimitsRoute() {
  return useDesktop() ? <WebAgentHome focus="limits" /> : <Limits />;
}

function Limits() {
  const goBack = useGoBack();
  const { data, loading, error, reload } = useAsync(() => system.limits(), []);

  /** Not revoked and still unable to spend: the permission reached the end date the user set. */
  const expired = expiryState(data?.expiresAt) === 'expired';

  /*
   * One basis for the figure, the bar and the words under it: the remainder the next trade meets. A cap of zero — a
   * revoked or never-granted permission — draws an empty bar rather than `spent / 0`, which is Infinity and drew full.
   */
  const view = data ? limitsView(data, expired) : undefined;

  return (
    <Screen>
      <HeaderBar onBack={goBack} title={<Text variant="screenTitle">Today&apos;s limit</Text>} />

      <Fill style={{ marginTop: space.s20, gap: space.s12 }}>
        {error ? (
          <ErrorState error={error} onRetry={reload} />
        ) : loading && !data ? (
          <View style={{ gap: space.s12 }}>
            <Placeholder height={140} />
            <Placeholder height={86} />
          </View>
        ) : !data || !view ? null : (
          <>
            {/* Sanctum's detail card (2026-11-19): the remainder big, its bar, then what it is made of as rows. */}
            <Rise index={0}>
              <Panel title="Remaining today" sub="Resets at midnight UTC" mark={<PanelIcon name="target" />}>
                {/*
                  A zero has to say which zero it is: a revoked grant, an EXPIRED one (read through `expiryState`, as the
                  safety screen's banner is), or none yet, never a flat $0 under a cap with nothing spent.
                */}
                {data.granted === false || data.revoked || expired ? (
                  <Text
                    variant="displayM"
                    color={colors.ink40}
                    style={{ marginTop: space.s8 }}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                  >
                    {data.granted === false ? 'Nothing granted yet' : data.revoked ? 'Permission is off' : 'Permission has ended'}
                  </Text>
                ) : (
                  // What is left today rolls in at its true value, and rolls changed digits over as the agent spends.
                  <RollingNumber
                    value={money(view.left)}
                    variant="displayM"
                    color={colors.ink}
                    containerStyle={{ marginTop: space.s8 }}
                    roll
                  />
                )}
                {/* Drawn here, static: `Progress` is the onboarding step indicator, and a number does not pulse. */}
                <View style={{ height: BAR_H, borderRadius: BAR_H / 2, backgroundColor: colors.control, marginTop: space.s14, marginBottom: space.s6, overflow: 'hidden' }}>
                  <View
                    style={{
                      width: `${view.fraction * 100}%`,
                      height: '100%',
                      borderRadius: BAR_H / 2,
                      backgroundColor: view.fraction >= 1 ? colors.down : colors.ink,
                    }}
                  />
                </View>
                {/* Where the two tallies differ there is no spend figure that adds up, so none is printed. */}
                {view.agree ? <PanelRow label="Spent today" value={<Price variant="rowValue" figure="own">{money(view.spent)}</Price>} /> : null}
                <PanelRow label="Daily cap" value={<Price variant="rowValue" figure="own">{money(data.dailyCapUsd)}</Price>} />
                {view.agree ? null : (
                  <Text variant="meta" color={colors.warn} style={{ marginTop: space.s6 }}>
                    Our count and the contract’s differ. The stricter one applies.
                  </Text>
                )}
              </Panel>
            </Rise>
            {/*
              Which limit binds, said plainly: the cap is enforced by the contract and by the executor's own tally, and
              the stricter one wins.
            */}
            <Rise index={1}>
              <Text variant="meta" style={{ paddingHorizontal: space.s4 }}>
                The contract and XORR both count against this cap. The stricter one applies.
              </Text>
            </Rise>
          </>
        )}
      </Fill>
    </Screen>
  );
}
