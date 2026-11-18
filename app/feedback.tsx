/**
 * Send feedback: a bug, an idea or anything else, straight to the team.
 *
 * The app version, the platform and the screen it was opened from go with the message, so a bug report says where it
 * happened without the tester having to. Open while the beta gate is up too: "I can't get in" is feedback.
 */
import React, { useState } from 'react';
import { useDesktop } from '@/desktop/useDesktop';
import { WebSettings } from '@/web/settings/WebSettings';
import { Platform, ScrollView, TextInput, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import Constants from 'expo-constants';
import { toast } from '@/ui/Toast';
import { beta } from '@/data/beta';
import { errorText } from '@/data/apiError';
import { useGoBack } from '@/nav/useGoBack';
import { appCommit, shortCommit } from '@/version';
import { FEEDBACK_LIMIT, feedbackProblem, type FeedbackKind } from '@/beta/gate';
import {
  Button,
  HeaderBar,
  Panel,
  Screen,
  Segmented,
  Text,
  colors,
  space,
  typeScale,
} from '@/ui';

const KINDS = [
  { value: 'bug', label: 'Bug' },
  { value: 'idea', label: 'Idea' },
  { value: 'other', label: 'Other' },
] as const;

const PROMPTS: Record<FeedbackKind, string> = {
  bug: 'What happened, and what did you expect?',
  idea: 'What would make XORR better for you?',
  other: 'Tell us anything.',
};

function appVersion(): string {
  const v = Constants.expoConfig?.version ?? 'unknown';
  return appCommit ? `${v} (${shortCommit(appCommit)})` : v;
}

function PhoneFeedback() {
  const back = useGoBack();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const [kind, setKind] = useState<FeedbackKind>('bug');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const blocked = feedbackProblem(text);
  const count = text.trim().length;

  return (
    <Screen testID="feedback-screen">
      <HeaderBar onBack={back} title={<Text variant="screenTitle">Send feedback</Text>} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ gap: space.s14, paddingTop: space.s12, paddingBottom: space.s30 }}
      >
        <Segmented options={KINDS} value={kind} onChange={setKind} testID="feedback-kind" />
        {/* Sanctum's form card (2026-11-19): the message in one grey card, with what is sent alongside it under it. */}
        <Panel>
          <TextInput
            accessibilityLabel="Your feedback"
            testID="feedback-text"
            placeholder={PROMPTS[kind]}
            placeholderTextColor={colors.ink38}
            multiline
            textAlignVertical="top"
            maxLength={FEEDBACK_LIMIT + 200}
            value={text}
            editable={!busy}
            onChangeText={(t) => {
              setText(t);
              setProblem('');
            }}
            style={[typeScale.bodyLg, { color: colors.ink, padding: 0, minHeight: 180 }]}
          />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.s10, marginTop: space.s12 }}>
            <Text variant="meta" color={colors.ink38} style={{ flex: 1 }}>
              {`Sent with app ${appVersion()} on ${Platform.OS}.`}
            </Text>
            <Text variant="meta" color={count > FEEDBACK_LIMIT ? colors.warn : colors.ink38}>
              {`${count.toLocaleString('en-US')} / ${FEEDBACK_LIMIT.toLocaleString('en-US')}`}
            </Text>
          </View>
        </Panel>
        {problem ? (
          <Text variant="secondary" color={colors.warn} accessibilityLiveRegion="polite">
            {problem}
          </Text>
        ) : count > FEEDBACK_LIMIT && blocked ? (
          <Text variant="secondary" color={colors.warn}>
            {blocked}
          </Text>
        ) : null}
        <Button
          label="Send"
          variant="accent"
          testID="feedback-send"
          disabled={Boolean(blocked) || busy}
          loading={busy}
          onPress={async () => {
            setBusy(true);
            setProblem('');
            try {
              await beta.feedback({
                kind,
                text: text.trim(),
                screen: typeof from === 'string' && from ? from.slice(0, 200) : undefined,
                appVersion: appVersion().slice(0, 64),
                platform: Platform.OS,
              });
              toast.success('Thanks, we got it');
              setText('');
              back();
            } catch (e) {
              setProblem(errorText(e));
            } finally {
              setBusy(false);
            }
          }}
        />
      </ScrollView>
    </Screen>
  );
}

/** On a desktop window, this is a section of the Settings page (`src/web/settings`). */
export default function Feedback() {
  const desktop = useDesktop();
  return desktop ? <WebSettings section={'feedback'} /> : <PhoneFeedback />;
}
