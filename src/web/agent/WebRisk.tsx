/**
 * Risk limits on the desktop (2026-11-13): every agent's own limits side by side, on top of the daily cap.
 *
 * The phone screen's read (`listAgents`) and its rows (`recordEntries`), so a limit stored in a shape nobody expected
 * is flattened into rows rather than dropped. Side by side is the point: it is the only way to see that one agent
 * carries a limit far looser than the rest. A failed read is an error, never "no agent has limits".
 */
import React from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { isSolana } from '@/chain';
import { repos } from '@/data';
import { NotSignedIn } from '@/data/apiError';
import { useAsync } from '@/data/useAsync';
import { Icon } from '@/design/Icon';
import { recordEntries, recordFigure } from '@/state/derived';
import { colors, signIn } from '@/ui';
import { Btn, Hoverable, Page, PageHead, Panel, SkeletonRows, WEmpty, WError, WText } from '../kit';
import { wspace } from '../theme';

export function WebRisk() {
  const router = useRouter();
  const { data, loading, error, reload } = useAsync(() => repos.bot.listAgents(), []);
  const withLimits = (data ?? []).filter((a) => Object.keys(a.riskLimits ?? {}).length > 0);

  const head = (
    <PageHead
      title="Risk limits"
      sub="Each agent’s own limits, on top of your daily cap."
      right={<Btn icon="shield" label="Daily cap" onPress={() => router.push('/limits')} />}
    />
  );

  if (error instanceof NotSignedIn)
    return (
      <Page maxWidth={720}>
        {head}
        <Panel>
          <WEmpty icon="shield" title="Sign in to see your agents’ limits" action={{ label: 'Sign in', onPress: signIn }} />
        </Panel>
      </Page>
    );

  return (
    <Page maxWidth={1180}>
      {head}
      {error ? (
        <Panel>
          <WError error={error} onRetry={reload} />
        </Panel>
      ) : loading && !data ? (
        <Panel>
          <SkeletonRows count={4} height={44} />
        </Panel>
      ) : withLimits.length === 0 ? (
        <Panel>
          <WEmpty
            icon="shield"
            title="No agent has its own limits"
            body="Your daily cap still applies to every one of them. Set an agent’s own limits from its page."
            action={{ label: 'Your agents', onPress: () => router.push('/agent-home') }}
          />
        </Panel>
      ) : (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: wspace.x4 }} testID="web-risk">
            {withLimits.map((a) => (
              <Panel
                key={a.id}
                style={{ flexBasis: 340, flexGrow: 1, maxWidth: 560 }}
                title={
                  <Hoverable
                    accessibilityRole="link"
                    accessibilityLabel={`Open ${a.name}`}
                    onPress={() => router.push({ pathname: '/agent/[id]', params: { id: a.id } })}
                    hoverStyle={{ opacity: 0.8 }}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x2 + 2, alignSelf: 'flex-start' }}
                  >
                    <WText role="h2" numberOfLines={1}>
                      {a.name}
                    </WText>
                    <Icon name="chevron" size={11} color={colors.ink38} strokeWidth={2.2} />
                  </Hoverable>
                }
              >
                {recordEntries(a.riskLimits).map((e, i, all) => (
                  <View
                    key={e.key}
                    style={{
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: wspace.x3,
                      minHeight: 36,
                      borderBottomWidth: i < all.length - 1 ? 1 : 0,
                      borderBottomColor: colors.hairline,
                    }}
                  >
                    <WText role="body" color={colors.ink65}>
                      {e.label}
                    </WText>
                    {/* An agent's dollar limits are the person's money, and hide while balances are hidden. */}
                    <WText role="num" align="right" style={{ flexShrink: 1 }} figure={recordFigure(e)}>
                      {e.value}
                    </WText>
                  </View>
                ))}
              </Panel>
            ))}
          </View>
          <WText role="small" color={colors.ink50}>
            {isSolana
              ? 'The bot enforces these on every trade. The chain enforces what each agent can spend at all.'
              : 'The executor enforces these. The contract enforces the cap.'}
          </WText>
        </>
      )}
    </Page>
  );
}
