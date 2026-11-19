/**
 * Recovery — PLAN.md 10.8, 4.10; distilled 2026-09-14.
 *
 * The login is the recovery: the same email on any device reaches the same wallet, and xorr never holds its key. Where
 * a copy of the key can be had — Privy's export window on the web — the screen offers it; a phone says where to go.
 * It once told a user their wallet was shared with the executor, which was never true; it now says only what is.
 *
 * "Done" on Safety and Settings means a recovery step was taken here: the key's export window was opened and closed,
 * or the person said they can open the email this wallet signs in with. It was set by "Got it", so reading this
 * screen was reported, on two other screens, as a backup that never happened.
 */
import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useGoBack } from '@/nav/useGoBack';
import {
  ArtHero,
  BackButton,
  Button,
  Fill,
  InfoButton,
  InfoSheet,
  Panel,
  PanelRow,
  Screen,
  SignInButton,
  Text,
  colors,
  space,
} from '@/ui';
import { useSignedOut } from '@/auth/useSignedOut';
import { usePrivyIdentity } from '@/auth/usePrivyIdentity';
import { useStore } from '@/state/store';
import { useKeyExport } from '@/wallet/useKeyExport';
import { EXPORT_ON_WEB } from '@/wallet/keyExport';
import { errorText } from '@/data/apiError';
import { useDesktop } from '@/desktop/useDesktop';
import { WebRecovery } from '@/web/money/WebRecovery';
import { Rise } from '@/ui/Rise';

const RECOVERY_ART = require('../assets/art/verified.png');

export default function RecoveryRoute() {
  return useDesktop() ? <WebRecovery /> : <Recovery />;
}

function Recovery() {
  const goBack = useGoBack();
  const signedOut = useSignedOut();
  const { email } = usePrivyIdentity();
  const wallet = useStore((s) => s.wallet);
  const setRecoveryBackedUp = useStore((s) => s.setRecoveryBackedUp);
  const done = useStore((s) => s.recoveryBackedUp);
  const keyExport = useKeyExport(wallet?.address);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string>();
  const [info, setInfo] = useState(false);

  async function exportKey() {
    if (!keyExport.supported || exporting) return;
    setExportError(undefined);
    setExporting(true);
    try {
      await keyExport.exportKey();
      // Privy's window offered this wallet's key to its owner and was closed. That is the step, taken.
      setRecoveryBackedUp(true);
    } catch (e) {
      setExportError(errorText(e));
    } finally {
      setExporting(false);
    }
  }

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s8 }}>
        <BackButton onPress={() => goBack()} />
        <Text variant="screenTitle" style={{ flex: 1 }}>
          Recovery
        </Text>
        <InfoButton onPress={() => setInfo(true)} accessibilityLabel="About recovery and your private key" />
      </View>
      <InfoSheet
        visible={info}
        title="Recovery"
        onClose={() => setInfo(false)}
        lines={[
          'Sign in with your email on any device to open this wallet.',
          'Your private key is shown in a secure window. XORR never sees it.',
          keyExport.supported ? null : keyExport.reason,
        ]}
      />

      <Fill style={{ marginTop: space.s8 }}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: space.s14, paddingBottom: space.s20 }}>
          {/* Sanctum's security sheet (2026-11-19): the art, the promise in one line, then the specifics. */}
          <ArtHero art={RECOVERY_ART} title="Your email is the way back" line="Sign in with it anywhere" />

          {/* The address itself, so "your email" is a specific inbox the person can check they still open. */}
          {email ? (
            <Rise index={1}>
              <Panel plain>
                <PanelRow icon="inbox" label="Email" value={<Text variant="rowValue" selectable numberOfLines={1} style={{ flexShrink: 1 }}>{email}</Text>} />
                <PanelRow icon="check" label="Backed up" value={done ? 'Done' : 'Not yet'} tone={done ? 'ink' : 'muted'} />
              </Panel>
            </Rise>
          ) : null}

          <Rise index={2}>
            <Panel plain>
              {keyExport.supported ? (
                <Button label="Export private key" variant="secondary" loading={exporting} onPress={exportKey} style={{ marginTop: space.s6 }} />
              ) : keyExport.reason === EXPORT_ON_WEB ? (
                // This build cannot show the key; where it can, and with which sign-in, is behind (i).
                <PanelRow icon="key" label="Private key" value="app.xorr.finance" tone="muted" onPress={() => setInfo(true)} />
              ) : (
                <PanelRow icon="key" label="Private key" value={keyExport.reason} tone="muted" />
              )}
              {exportError ? (
                <Text variant="meta" color={colors.down} style={{ marginTop: space.s8 }}>
                  {exportError}
                </Text>
              ) : null}
            </Panel>
          </Rise>
        </ScrollView>
      </Fill>

      {signedOut ? (
        <SignInButton />
      ) : done ? (
        <Button label="Done" onPress={() => goBack()} />
      ) : email ? (
        /* Stated as what it is: the person says they can open this inbox. Reading the screen marks nothing. */
        <Button
          label="I can open this email"
          onPress={() => {
            setRecoveryBackedUp(true);
            goBack();
          }}
        />
      ) : null}
    </Screen>
  );
}
