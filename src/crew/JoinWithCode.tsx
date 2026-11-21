/**
 * Join an invite-only club (a crew) with the code its owner shared.
 *
 * An invite-only crew is never listed, and the owner's share sheet sends a sentence with a 10-character code in it. This
 * is where that code goes: a row on Crews that opens a sheet with one field. The code names its crew on the server
 * (`POST /crews/redeem`), so there is no link or id to paste.
 */
import React, { useState } from 'react';
import { Image, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { apiReason } from '@/data/apiError';
import { Icon } from '@/design/Icon';
import { toast } from '@/ui/Toast';
import {
  Button,
  Press,
  Sheet,
  Text,
  border,
  colors,
  divider,
  radius,
  space,
  typeScale,
} from '@/ui';
import { crewApi } from './api';
import { codeFrom } from './inviteCode';

const INVITE_RINGS = require('../../assets/art/invite-rings.png');

export function JoinWithCodeRow() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Press
        accessibilityRole="button"
        accessibilityLabel="Join a club with an invite code"
        onPress={() => setOpen(true)}
        style={[
          // One roomy row on black with a thin divider, as Home's rows are (2026-11-20).
          { flexDirection: 'row', alignItems: 'center', gap: space.s12, minHeight: 64 },
          divider,
        ]}
      >
        <Image
          source={INVITE_RINGS}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={{ width: 44, height: 44 }}
          resizeMode="contain"
        />
        <Text variant="rowTitle" style={{ flex: 1 }}>
          Have an invite code?
        </Text>
        <Icon name="chevron" size={14} color={colors.ink55} />
      </Press>
      {open ? <JoinWithCodeSheet onClose={() => setOpen(false)} /> : null}
    </>
  );
}

export function JoinWithCodeSheet({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const ready = /^[a-z0-9]{10}$/.test(code);
  const join = async () => {
    setBusy(true);
    setProblem('');
    try {
      const joined = await crewApi.redeem(code);
      toast.success(`Joined ${joined.crew.name}`);
      onClose();
      router.push(`/crew/${joined.crew.id}`);
    } catch (e) {
      setProblem(apiReason(e) ?? 'That code didn’t work');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet
      title="Join with a code"
      subtitle="Paste the message or code"
      onClose={onClose}
      dismissable={!busy}
      footer={<Button label="Join club" variant="accent" disabled={!ready} loading={busy} onPress={join} />}
    >
      <View style={{ gap: space.s10 }}>
        <TextInput
          accessibilityLabel="Invite code"
          autoFocus
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="abcd123456"
          placeholderTextColor={colors.ink38}
          value={code}
          onChangeText={(t) => {
            setProblem('');
            // A paste arrives as many characters at once and may be the whole share message; typing arrives one at a time.
            setCode(t.length - code.length > 1 ? codeFrom(t) : t.replace(/[^a-z0-9]/gi, '').toLowerCase().slice(0, 10));
          }}
          onSubmitEditing={() => (ready && !busy ? void join() : undefined)}
          returnKeyType="join"
          style={[
            typeScale.amountMd,
            border.input,
            {
              color: colors.ink,
              backgroundColor: colors.inputBg,
              borderRadius: radius.tile,
              paddingHorizontal: space.s14,
              minHeight: 64,
              textAlign: 'center',
              letterSpacing: 3,
            },
          ]}
        />
        <Text variant="secondarySm" color={problem ? colors.down : colors.ink45} align="center">
          {problem || `${code.length}/10`}
        </Text>
      </View>
    </Sheet>
  );
}
