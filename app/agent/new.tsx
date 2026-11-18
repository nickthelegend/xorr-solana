/**
 * New agent (2026-09-16): make an agent of your own, and give it strategies to run.
 *
 * A name, what it is for in your own words, and which of the four it works like — the persona whose voice it speaks in —
 * with an optional daily limit the executor holds it to on every run. Then the strategies it runs, picked on their own
 * screen (`app/agent/strategies.tsx`) from every one the executor can run here, each with what it did over the last 90
 * days of real prices; what is picked shows here, each removable, with the amount each run spends.
 *
 * Made on the executor (`POST /agents/custom`), hired as it is made; each picked strategy is created for it
 * (`POST /strategies` with its `agentId`), and its page opens. A strategy the executor refuses — no permission yet, a
 * daily cap — says why here, with the agent already made, and can be tried again or left for later.
 *
 * Reached from the + on Home's agents, from Messages, and from the roster.
 */
import { isSolana } from '@/chain';
import React from 'react';
import { Image, ScrollView, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useGoBack } from '@/nav/useGoBack';
import {
  Panel,
  AgentOrb,
  BackButton,
  Button,
  Fill,
  Press,
  Screen,
  SignInPrompt,
  Text,
  colors,
  divider,
  radius,
  space,
  typeScale,
} from '@/ui';
import { Icon } from '@/design/Icon';
import { agentGradient } from '@/design/gradients';
import { CHAT_AGENTS } from '@/chat/agents';
import { ReplayLine } from '@/strategies/ReplayLine';
import { NAME_MAX, ROLE_MAX, useNewAgent } from '@/agents/useNewAgent';
import { useDesktop } from '@/desktop/useDesktop';
import { WebNewAgent } from '@/web/agent/WebNewAgent';

const NEW_AGENT_ART = require('../../assets/art/scenes/new-agent.png');

const ORB = 84 as const;
const FIELD_H = 48;
const REMOVE_HIT = 44;

/** A desktop window gets the form and the strategy picker on one page (`src/web/agent`); a phone keeps this screen. */
export default function NewAgentRoute() {
  return useDesktop() ? <WebNewAgent /> : <NewAgent />;
}

/** The form, the pick and `make()` live in `useNewAgent`, shared with the desktop page. */
function NewAgent() {
  const goBack = useGoBack();
  const router = useRouter();
  const {
    signedOut,
    name,
    setName,
    role,
    setRole,
    style,
    setStyle,
    limit,
    setLimit,
    eachRun,
    setEachRun,
    busy,
    error,
    made,
    marks,
    replays,
    toggle,
    picked,
    shownName,
    ready,
    openAgent,
    make,
  } = useNewAgent();

  const header = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s8 }}>
      <BackButton onPress={() => goBack()} />
      <Text variant="screenTitle" style={{ flex: 1 }}>
        New agent
      </Text>
      {/* A new agent popping out of its capsule (2026-11-19 ChatGPT scene). */}
      <Image source={NEW_AGENT_ART} style={{ width: 56, height: 56 }} resizeMode="contain" accessibilityIgnoresInvertColors />
    </View>
  );

  if (signedOut) {
    return (
      <Screen>
        {header}
        <SignInPrompt text="Sign in to make an agent." />
      </Screen>
    );
  }

  const strategiesWord = picked.length === 1 ? 'strategy' : 'strategies';

  return (
    <Screen>
      {header}
      <Fill style={{ marginTop: space.s12 }}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingTop: space.s6, paddingBottom: space.s20, gap: space.s14 }}
        >
          {/* The agent as it will look: its face and colour come from its name, as it is typed. */}
          <View style={{ alignItems: 'center', gap: space.s8 }}>
            <AgentOrb gradient={agentGradient(shownName || 'New agent')} identity={shownName || 'New agent'} size={ORB} face />
            <Text variant="cardTitle" align="center" numberOfLines={1} color={shownName ? colors.ink : colors.ink40}>
              {shownName || 'Your agent'}
            </Text>
          </View>

          <Panel title="About it" sub="Its face and colour come from its name" style={{ gap: space.s12 }}>
          <Field
            label="Name"
            value={name}
            onChange={setName}
            placeholder="Dip Buyer"
            maxLength={NAME_MAX}
            capitalize="words"
            editable={!made}
          />
          <Field
            label="What it does"
            value={role}
            onChange={setRole}
            placeholder={isSolana ? "Buys NVDAx every week" : "Buys ETH on red days"}
            maxLength={ROLE_MAX}
            capitalize="sentences"
            editable={!made}
          />
          </Panel>

          <Panel title="Works like" sub="Which agent it takes after" padding={space.s14}>
            {CHAT_AGENTS.map((a) => {
              const on = style === a.id;
              return (
                <Press
                  key={a.id}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`${a.name}. ${a.role}`}
                  onPress={() => {
                    if (!made) setStyle(a.id);
                  }}
                  style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: space.s12 }}
                >
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text variant="rowTitle" numberOfLines={1}>
                      {a.name}
                    </Text>
                    <Text variant="meta" numberOfLines={1}>
                      {a.role}
                    </Text>
                  </View>
                  <View
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 11,
                      backgroundColor: on ? colors.accent : colors.control,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {on ? <Icon name="check" size={13} color={colors.accentInk} strokeWidth={3} /> : null}
                  </View>
                </Press>
              );
            })}
          </Panel>

          <Panel title={picked.length > 0 ? `Strategies · ${picked.length}` : 'Strategies'} style={{ gap: space.s10 }}>
            {picked.length === 0 ? (
              <Text variant="secondarySm" color={colors.ink55}>
                {isSolana
                  ? 'What it runs. Recurring buys of the xStocks this network can settle; pick any of them, or all.'
                  : 'What it runs. Pick any of them, or all — each shows what it did over the last 90 days of real prices.'}
              </Text>
            ) : (
              picked.map((t) => (
                <View
                  key={t.key}
                  style={[
                    {
                      paddingVertical: space.s12,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: space.s8,
                    },
                    divider,
                  ]}
                >
                  <View style={{ flex: 1 }}>
                    <Text variant="rowPrimary" numberOfLines={1}>
                      {t.title}
                    </Text>
                    <ReplayLine template={t} replay={replays[t.key]} marks={marks} />
                  </View>
                  <Press
                    onPress={() => toggle(t.key)}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${t.title}`}
                    hitWidth={REMOVE_HIT}
                    hitHeight={REMOVE_HIT}
                    style={{ width: REMOVE_HIT, height: REMOVE_HIT, alignItems: 'center', justifyContent: 'center' }}
                  >
                    <Icon name="close" size={16} color={colors.ink55} />
                  </Press>
                </View>
              ))
            )}
            <Button
              label={picked.length > 0 ? 'Change strategies' : 'Pick strategies'}
              variant="secondary"
              onPress={() => router.push('/agent/strategies')}
            />
          </Panel>

          <Panel title="Money" sub="What it may spend" style={{ gap: space.s12 }}>
          {picked.length > 0 ? (
            <Field
              label="Each run"
              value={eachRun}
              onChange={(v) => setEachRun(v.replace(/[^0-9.]/g, ''))}
              placeholder="$ a run"
              keyboard="decimal-pad"
            />
          ) : null}

          <Field
            label="Daily limit · optional"
            value={limit}
            onChange={(v) => setLimit(v.replace(/[^0-9.]/g, ''))}
            placeholder="$ a day"
            keyboard="decimal-pad"
            editable={!made}
          />
          </Panel>

          {error ? (
            <Text variant="secondarySm" color={colors.down}>
              {error}
            </Text>
          ) : null}
        </ScrollView>
      </Fill>

      {made ? (
        <View style={{ gap: space.s8 }}>
          {picked.length > 0 ? (
            <Button
              label={busy ? 'Adding' : `Add ${picked.length} ${strategiesWord}`}
              loading={busy}
              disabled={!ready}
              onPress={() => void make()}
            />
          ) : null}
          <Button label={`Open ${made.name}`} variant="ghost" onPress={() => openAgent(made)} />
        </View>
      ) : (
        <Button
          label={busy ? 'Making' : picked.length > 0 ? `Make agent · ${picked.length} ${strategiesWord}` : 'Make agent'}
          loading={busy}
          disabled={!ready}
          onPress={() => void make()}
        />
      )}
    </Screen>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  maxLength,
  capitalize = 'none',
  keyboard = 'default',
  editable = true,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  maxLength?: number;
  capitalize?: 'none' | 'words' | 'sentences';
  keyboard?: 'default' | 'decimal-pad';
  editable?: boolean;
}) {
  return (
    <View style={{ gap: space.s6 }}>
      <Text variant="meta">{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={colors.ink35}
        maxLength={maxLength}
        autoCapitalize={capitalize}
        autoCorrect={false}
        keyboardType={keyboard}
        editable={editable}
        accessibilityLabel={label}
        style={[
          typeScale.body,
          {
            height: FIELD_H,
            borderRadius: radius.tile,
            backgroundColor: colors.control,
            paddingHorizontal: space.s14,
            color: editable ? colors.ink : colors.ink55,
          },
        ]}
      />
    </View>
  );
}
