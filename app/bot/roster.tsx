/**
 * Screen 11 — Agent roster / hire. screens.md Group C.
 *
 * "Agents" + "{n} of {m} hired". Since 2026-11-20 (v10) Clashy's rows on black with thin dividers, not a card per
 * agent: 52pt orb, name, role, the record, and a grey Hire/Hired pill on the right; the row opens the agent's profile
 * (`/agent/[id]`). The lavender Hire pill on every card was the accent three times on one screen.
 *
 * Hire and fire go to the SERVER. This used to flip a boolean in zustand, so the roster
 * survived a refresh and nothing else — reinstall the app and the agents trading your money
 * were gone. The server is the source of truth, and the screen reloads from it rather than
 * guessing what the write did.
 */
import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useGoBack } from '@/nav/useGoBack';
import { Icon } from '@/design/Icon';
import { agentGradient } from '@/design/gradients';
import {
  AgentOrb,
  BackButton,
  ErrorState,
  Fill,
  LoadingRows,
  Press,
  Screen,
  SignInPrompt,
  Text,
  colors,
  divider,
  radius,
  size,
  space,
} from '@/ui';
import { useSignedOut } from '@/auth/useSignedOut';
import { repos } from '@/data';
import { useAsync } from '@/data/useAsync';
import { useRefreshControl } from '@/ui/useRefreshControl';
import { errorText } from '@/data/apiError';
import { useDesktop } from '@/desktop/useDesktop';
import { DesktopAgents } from '@/desktop/pages/DesktopAgents';

/** screens.md gives this one: 40pt, radius 20. Taller than a filter pill — it is a decision. */
const HIRE_H = 40;
/** The + that makes an agent: a round control the size of the back button beside the title. */
const NEW_BUTTON = 36;

/** The desktop web draws the roster as a grid at laptop widths (2026-10-01); the phone layout is unchanged. */
export default function Roster() {
  return useDesktop() ? <DesktopAgents /> : <MobileRoster />;
}

function MobileRoster() {
  const router = useRouter();
  const goBack = useGoBack();
  const { data, loading, error: readError, reload } = useAsync(() => repos.bot.listAgents(), []);
  const signedOut = useSignedOut();
  // Pulling down is the gesture people already try on a list of things that keep changing.
  const refresh = useRefreshControl(reload);
  // Which card is mid-flight. Hiring is a write, and a button that does nothing visible
  // while it travels reads as broken.
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();

  const agents = data ?? [];
  const hiredCount = agents.filter((a) => a.hired).length;

  async function toggle(agent: (typeof agents)[number]) {
    setBusy(agent.id);
    setError(undefined);
    try {
      if (agent.hired) await repos.bot.fire(agent.id);
      else await repos.bot.hire(agent.personaId ?? agent.id);
      reload();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(undefined);
    }
  }

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s8 }}>
          <BackButton onPress={() => goBack()} />
          <Text variant="screenTitle">Agents</Text>
        </View>
        {/* Counted from the roster the server gave. "0 of 4" before it answered was a count of nothing. */}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s12 }}>
          {data ? (
            <Text variant="footnote" color={colors.ink55}>
              {hiredCount} of {agents.length} hired
            </Text>
          ) : null}
          {signedOut ? null : (
            <Press
              onPress={() => router.push('/agent/new')}
              accessibilityRole="button"
              accessibilityLabel="Make an agent"
              hitWidth={44}
              hitHeight={44}
              style={{
                width: NEW_BUTTON,
                height: NEW_BUTTON,
                borderRadius: NEW_BUTTON / 2,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: colors.surfaceAlt,
              }}
            >
              <Icon name="plus" size={18} color={colors.ink} strokeWidth={2.2} />
            </Press>
          )}
        </View>
      </View>

      {error ? (
        <Text variant="footnote" color={colors.down} style={{ marginTop: space.s8 }}>
          {`That did not go through: ${error}`}
        </Text>
      ) : null}

      <Fill style={{ marginTop: space.s12 }}>
        {signedOut ? (
          <SignInPrompt />
        ) : loading && !data ? (
          <LoadingRows count={4} height={92} />
        ) : readError && !data ? (
          <ErrorState error={readError} onRetry={reload} />
        ) : (
          <ScrollView refreshControl={refresh.control}
            showsVerticalScrollIndicator={false}
          >
            {/* A pull that failed says so, over the rows it could not replace. A success says nothing. */}
            {refresh.notice}
            {agents.map((a, i) => {
              const isHired = !!a.hired;
              const inFlight = busy === a.id;
              return (
                // Clashy's rows (2026-11-20, v10): the face, the name over what it does and its record, the hire pill on
                // the right; the row opens the agent's profile. No grey card per agent, no lavender pill per row.
                <View
                  key={a.id}
                  style={[{ flexDirection: 'row', alignItems: 'center', gap: space.s12, paddingVertical: space.s12 }, i === agents.length - 1 ? null : divider]}
                >
                  <Press
                    onPress={() => router.push({ pathname: '/agent/[id]', params: { id: a.id } })}
                    accessibilityRole="button"
                    accessibilityLabel={`${a.name}, ${a.role}`}
                    style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.s12, minWidth: 0 }}
                  >
                    <AgentOrb gradient={agentGradient(a.name)} identity={a.name} size={size.orb52} face specular />
                    <View style={{ flex: 1, minWidth: 0, gap: space.s2 }}>
                      <Text variant="rowTitle" numberOfLines={1}>
                        {a.name}
                      </Text>
                      <Text variant="meta" numberOfLines={1}>
                        {a.role}
                      </Text>
                      {/*
                        Neutral. `orbStatus` is green by default, and green is profit — so "No trades yet" and
                        "0% win rate" were drawn in the colour of a gain. The P&L itself is coloured by its sign
                        on the leaderboard.
                      */}
                      <Text variant="label" color={colors.ink55} numberOfLines={1}>
                        {a.metric}
                      </Text>
                    </View>
                  </Press>
                  <Press
                    onPress={() => void toggle(a)}
                    disabled={inFlight}
                    accessibilityRole="switch"
                    accessibilityState={{ checked: isHired, disabled: inFlight }}
                    accessibilityLabel={isHired ? `Fire ${a.name}` : `Hire ${a.name}`}
                    hitHeight={size.hit}
                    style={{
                      height: HIRE_H,
                      minWidth: 76,
                      paddingHorizontal: space.s16,
                      borderRadius: radius.full,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: colors.control,
                    }}
                  >
                    <Text variant="control" color={isHired ? colors.ink55 : colors.ink}>
                      {inFlight ? '\u2026' : isHired ? 'Hired' : 'Hire'}
                    </Text>
                  </Press>
                </View>
              );
            })}
          </ScrollView>
        )}
      </Fill>

      <Text variant="footnote" color={colors.ink55} align="center" style={{ marginTop: space.s14 }}>
        Past performance of a strategy says nothing about tomorrow
      </Text>
    </Screen>
  );
}
