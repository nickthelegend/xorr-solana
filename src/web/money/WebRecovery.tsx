/**
 * Recovery on the desktop (2026-11-13): a dialog from Settings. The email that opens this wallet on any device, and the
 * private key export, shown in Privy's own secure window that xorr never sees. Marks the account as backed up once the
 * key is exported, as the phone screen does.
 */
import React, { useState } from 'react';
import { View } from 'react-native';
import { useGoBack } from '@/nav/useGoBack';
import { useSignedOut } from '@/auth/useSignedOut';
import { usePrivyIdentity } from '@/auth/usePrivyIdentity';
import { useStore } from '@/state/store';
import { useKeyExport } from '@/wallet/useKeyExport';
import { errorText } from '@/data/apiError';
import { colors, signIn } from '@/ui';
import { Badge, Btn, WEmpty, WText } from '../kit';
import { WDialog, WField, WNote } from '../Dialog';
import { wcolor, wradius, wspace } from '../theme';

export function WebRecovery() {
  const close = useGoBack('/settings');
  const signedOut = useSignedOut();
  const { email } = usePrivyIdentity();
  const wallet = useStore((s) => s.wallet);
  const setRecoveryBackedUp = useStore((s) => s.setRecoveryBackedUp);
  const done = useStore((s) => s.recoveryBackedUp);
  const keyExport = useKeyExport(wallet?.address);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string>();

  async function exportKey() {
    if (!keyExport.supported || exporting) return;
    setExportError(undefined);
    setExporting(true);
    try {
      await keyExport.exportKey();
      setRecoveryBackedUp(true);
    } catch (e) {
      setExportError(errorText(e));
    } finally {
      setExporting(false);
    }
  }

  if (signedOut)
    return (
      <WDialog title="Recovery">
        <WEmpty
          icon="shield"
          title="Sign in to review recovery"
          body="Your sign-in is the way back to this wallet."
          action={{ label: 'Sign in', onPress: signIn }}
        />
      </WDialog>
    );

  return (
    <WDialog
      title="Recovery"
      sub="How you get back into this wallet on any device."
      right={<Badge label={done ? 'Backed up' : 'Not reviewed'} tone={done ? 'live' : 'warn'} />}
      width={520}
      testID="web-recovery"
      footer={
        done ? (
          <Btn variant="primary" label="Done" onPress={close} />
        ) : email ? (
          // Stated as what it is: the person says they can open this inbox. Reading the dialog marks nothing.
          <Btn
            variant="primary"
            label="I can open this email"
            onPress={() => {
              setRecoveryBackedUp(true);
              close();
            }}
          />
        ) : null
      }
    >
      <WField label="Your way back">
        <View
          style={{
            padding: wspace.x3,
            borderRadius: wradius.control,
            borderWidth: 1,
            borderColor: wcolor.border,
            backgroundColor: colors.surfaceAlt,
            gap: 2,
          }}
        >
          <WText role="bodyStrong" selectable>
            {email ?? 'The account you signed in with'}
          </WText>
          <WText role="small" color={colors.ink50}>
            Sign in with it on any device to open this wallet.
          </WText>
        </View>
      </WField>
      <WField label="Private key">
        {keyExport.supported ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x3 }}>
            <WText role="small" color={colors.ink55} style={{ flex: 1 }}>
              Shown in a secure window. xorr never sees it. Anyone with it controls your money, so keep it offline.
            </WText>
            <Btn label="Export private key" loading={exporting} onPress={() => void exportKey()} />
          </View>
        ) : (
          <WText role="small" color={colors.ink55}>
            {keyExport.reason}
          </WText>
        )}
        {exportError ? (
          <WText role="small" color={colors.down}>
            {exportError}
          </WText>
        ) : null}
      </WField>
      {done ? <WNote tone="ok">Recovery reviewed on this device.</WNote> : null}
    </WDialog>
  );
}
