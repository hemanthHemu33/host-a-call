import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'expo-router';
import { BlurView } from 'expo-blur';
import { ArrowRight, RefreshCw, ShieldCheck } from 'lucide-react-native';
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SamvadApiError, samvadApi } from '@/samvad/api';
import { routeForSamvadSession } from '@/samvad/auth-flow';
import { useSamvadAuthStore } from '@/samvad/auth-state';
import { useSamvadBlurTarget } from '@/samvad/background';
import { getSamvadDeviceContext } from '@/samvad/device';
import {
  confirmFirebasePhoneOtp,
  requestFirebasePhoneOtp,
} from '@/samvad/firebase-phone';
import { mobileRuntimeConfig } from '@/samvad/runtime';
import { saveSamvadTokens } from '@/samvad/session';

const maximumInvalidAttempts = 3;
const maximumResends = 3;

function OtpInput({
  disabled,
  onChange,
  value,
}: {
  disabled: boolean;
  onChange: (value: string) => void;
  value: string;
}) {
  const inputRef = useRef<TextInput | null>(null);
  const digits = Array.from({ length: 6 }, (_, index) => value[index] ?? '');
  const activeIndex = Math.min(value.length, 5);

  return (
    <Pressable
      accessibilityLabel="Six digit verification code"
      accessibilityRole="text"
      disabled={disabled}
      onPress={() => {
        inputRef.current?.focus();
      }}
      style={styles.otpInput}
      testID="samvad-otp"
    >
      <TextInput
        accessibilityLabel="Six digit verification code"
        autoComplete="sms-otp"
        editable={!disabled}
        importantForAutofill="yes"
        inputMode="numeric"
        keyboardType="number-pad"
        maxLength={6}
        onChangeText={(text) => {
          onChange(text.replace(/\D/g, '').slice(0, 6));
        }}
        ref={inputRef}
        showSoftInputOnFocus
        style={styles.otpHiddenInput}
        textContentType="oneTimeCode"
        value={value}
      />
      <View pointerEvents="none" style={styles.otpRow}>
        {digits.map((digit, index) => (
          <View
            key={index}
            style={[
              styles.otpCell,
              index === activeIndex && !disabled ? styles.otpCellActive : null,
            ]}
          >
            <Text style={styles.otpDigit}>{digit}</Text>
          </View>
        ))}
      </View>
    </Pressable>
  );
}

function ActionButton({
  disabled = false,
  icon,
  label,
  loading = false,
  onPress,
  primary = false,
}: {
  disabled?: boolean;
  icon: ReactNode;
  label: string;
  loading?: boolean;
  onPress: () => void;
  primary?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ busy: loading, disabled: disabled || loading }}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [
        styles.actionButton,
        primary ? styles.actionButtonPrimary : styles.actionButtonSecondary,
        disabled || loading ? styles.actionButtonDisabled : null,
        pressed ? styles.actionButtonPressed : null,
      ]}
    >
      {loading ? <ActivityIndicator color="#fff" size="small" /> : icon}
      <Text
        numberOfLines={1}
        style={primary ? styles.actionTextPrimary : styles.actionTextSecondary}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export default function OtpScreen() {
  const router = useRouter();
  const blurTarget = useSamvadBlurTarget();
  const phoneNumber = useSamvadAuthStore((state) => state.phoneNumber);
  const challenge = useSamvadAuthStore((state) => state.otpChallenge);
  const setAccountState = useSamvadAuthStore((state) => state.setAccountState);
  const setChallenge = useSamvadAuthStore((state) => state.setOtpChallenge);
  const setSession = useSamvadAuthStore((state) => state.setSession);
  const [code, setCode] = useState(
    mobileRuntimeConfig.dummyOtp.enabled
      ? mobileRuntimeConfig.dummyOtp.code
      : '',
  );
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [nowMs, setNowMs] = useState(challenge?.sentAtMs ?? 0);
  const [verifiedIdToken, setVerifiedIdToken] = useState<string | null>(null);

  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    const shown = Keyboard.addListener('keyboardDidShow', () => {
      setKeyboardVisible(true);
    });
    const hidden = Keyboard.addListener('keyboardDidHide', () => {
      setKeyboardVisible(false);
    });

    return () => {
      clearInterval(timer);
      shown.remove();
      hidden.remove();
    };
  }, []);

  useEffect(() => {
    if (phoneNumber === null || challenge === null) router.replace('/sign-in');
  }, [challenge, phoneNumber, router]);

  const resendRemainingSeconds = useMemo(() => {
    if (challenge === null) return 0;
    const elapsed = Math.floor((nowMs - challenge.sentAtMs) / 1000);
    return Math.max(0, challenge.resendAfterSeconds - elapsed);
  }, [challenge, nowMs]);

  const verify = async () => {
    if (phoneNumber === null || challenge === null) {
      router.replace('/sign-in');
      return;
    }
    if (challenge.invalidAttempts >= maximumInvalidAttempts) {
      setError('Too many invalid attempts. Request a new code to continue.');
      return;
    }
    if (!/^\d{6}$/.test(code)) {
      setError('Enter the complete 6-digit code.');
      return;
    }

    setLoading(true);
    setError(null);
    let idToken = verifiedIdToken;

    if (idToken === null) {
      try {
        idToken = await confirmFirebasePhoneOtp(code);
        setVerifiedIdToken(idToken);
      } catch (caught: unknown) {
        const invalidAttempts = Math.min(
          maximumInvalidAttempts,
          challenge.invalidAttempts + 1,
        );
        setChallenge({ ...challenge, invalidAttempts });
        setError(
          invalidAttempts >= maximumInvalidAttempts
            ? 'Too many invalid attempts. Request a new code to continue.'
            : caught instanceof Error
              ? `${caught.message} ${String(maximumInvalidAttempts - invalidAttempts)} attempt(s) remaining.`
              : 'The verification code was not accepted.',
        );
        setLoading(false);
        return;
      }
    }

    try {
      const device = await getSamvadDeviceContext();
      const session = await samvadApi.verifyFirebasePhone(
        phoneNumber,
        idToken,
        device,
      );
      await saveSamvadTokens(session.tokens);
      setSession(session);
      router.replace(routeForSamvadSession(session));
    } catch (caught: unknown) {
      if (caught instanceof SamvadApiError && caught.accountState !== null) {
        setAccountState(caught.accountState);
        router.replace('/account-status');
        return;
      }
      setError(
        caught instanceof Error
          ? caught.message
          : 'The identity exchange could not be completed.',
      );
    } finally {
      setLoading(false);
    }
  };

  const resend = async () => {
    if (phoneNumber === null || challenge === null) {
      router.replace('/sign-in');
      return;
    }
    if (resendRemainingSeconds > 0 || challenge.resendCount >= maximumResends) {
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const reservation = await requestFirebasePhoneOtp(phoneNumber);
      setChallenge({
        ...reservation,
        invalidAttempts: 0,
        phoneNumber,
        resendCount: challenge.resendCount + 1,
        sentAtMs: Date.now(),
      });
      setVerifiedIdToken(null);
      setCode('');
    } catch (caught: unknown) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'Could not resend the verification code.',
      );
    } finally {
      setLoading(false);
    }
  };

  const attemptsRemaining =
    maximumInvalidAttempts - (challenge?.invalidAttempts ?? 0);
  const resendsRemaining = maximumResends - (challenge?.resendCount ?? 0);
  const resendLabel =
    resendsRemaining === 0
      ? 'Resend limit reached'
      : resendRemainingSeconds > 0
        ? `Resend in ${String(resendRemainingSeconds)}s`
        : 'Resend verification code';

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.safeArea}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.keyboard}
      >
        <ScrollView
          contentContainerStyle={[
            styles.content,
            keyboardVisible ? styles.contentKeyboard : null,
          ]}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View
            style={[
              styles.brand,
              keyboardVisible ? styles.brandKeyboard : null,
            ]}
          >
            <Text style={styles.brandName}>Connecto</Text>
            <Text style={styles.brandCaption}>Secure phone verification</Text>
          </View>

          <BlurView
            blurMethod="dimezisBlurViewSdk31Plus"
            blurTarget={blurTarget ?? undefined}
            intensity={34}
            style={[styles.card, keyboardVisible ? styles.cardKeyboard : null]}
            tint="extraLight"
          >
            <View style={styles.iconBadge}>
              <ShieldCheck color="#c93674" size={28} strokeWidth={2.3} />
            </View>
            <View style={styles.heading}>
              <Text style={styles.title}>Enter your verification code</Text>
              <Text style={styles.body}>
                {mobileRuntimeConfig.dummyOtp.enabled
                  ? `Development sign-in is enabled. Test code: ${mobileRuntimeConfig.dummyOtp.code}`
                  : phoneNumber === null
                    ? 'Your sign-in session is missing.'
                    : `We sent a 6-digit code to ${phoneNumber}.`}
              </Text>
            </View>

            <View style={styles.otpGroup}>
              <Text style={styles.label}>Verification code</Text>
              <OtpInput
                disabled={loading || attemptsRemaining === 0}
                onChange={(value) => {
                  setCode(value);
                  setError(null);
                }}
                value={code}
              />
              <Pressable
                accessibilityRole="button"
                disabled={loading}
                hitSlop={8}
                onPress={() => {
                  setChallenge(null);
                  router.replace('/sign-in');
                }}
                style={({ pressed }) => [
                  styles.changeNumberLink,
                  pressed ? styles.actionButtonPressed : null,
                ]}
              >
                <Text style={styles.changeNumberText}>
                  Use a different number
                </Text>
              </Pressable>
            </View>

            {error === null ? null : (
              <Text accessibilityRole="alert" style={styles.error}>
                {error}
              </Text>
            )}

            <View style={styles.actions}>
              <ActionButton
                disabled={attemptsRemaining === 0 || code.length !== 6}
                icon={<ArrowRight color="#fff" size={20} strokeWidth={2.5} />}
                label="Verify and continue"
                loading={loading}
                onPress={() => void verify()}
                primary
              />
              <ActionButton
                disabled={
                  loading ||
                  resendRemainingSeconds > 0 ||
                  resendsRemaining === 0
                }
                icon={<RefreshCw color="#a92a5f" size={19} strokeWidth={2.3} />}
                label={resendLabel}
                onPress={() => void resend()}
              />
            </View>
          </BlurView>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  actionButton: {
    alignItems: 'center',
    borderRadius: 26,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 9,
    justifyContent: 'center',
    minHeight: 50,
    paddingHorizontal: 16,
  },
  actionButtonDisabled: { opacity: 0.45 },
  actionButtonPressed: { opacity: 0.8 },
  actionButtonPrimary: {
    backgroundColor: '#c93674',
    borderColor: '#c93674',
  },
  actionButtonSecondary: {
    backgroundColor: 'rgba(255,255,255,0.30)',
    borderColor: 'rgba(201,54,116,0.44)',
  },
  actionTextPrimary: { color: '#fff', fontSize: 16, fontWeight: '800' },
  actionTextSecondary: { color: '#a92a5f', fontSize: 15, fontWeight: '700' },
  actions: { gap: 10 },
  body: { color: '#665c63', fontSize: 15, lineHeight: 22, textAlign: 'center' },
  brand: { alignItems: 'center', gap: 2, marginBottom: 18 },
  brandCaption: { color: '#786978', fontSize: 13, fontWeight: '500' },
  brandKeyboard: { marginBottom: 4 },
  brandName: { color: '#c93674', fontSize: 30, fontWeight: '800' },
  card: {
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderColor: 'rgba(255,255,255,0.78)',
    borderRadius: 28,
    borderWidth: 1,
    elevation: 1,
    gap: 18,
    maxWidth: 440,
    overflow: 'hidden',
    padding: 22,
    shadowColor: '#785e70',
    shadowOffset: { height: 8, width: 0 },
    shadowOpacity: 0.12,
    shadowRadius: 18,
    width: '100%',
  },
  cardKeyboard: { gap: 10, padding: 16 },
  changeNumberLink: { alignSelf: 'flex-start', paddingVertical: 3 },
  changeNumberText: {
    color: '#a92a5f',
    fontSize: 14,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    marginHorizontal: 'auto',
    maxWidth: 480,
    padding: 20,
    width: '100%',
  },
  contentKeyboard: {
    justifyContent: 'flex-start',
    paddingBottom: 10,
    paddingTop: 6,
  },
  error: {
    backgroundColor: 'rgba(252,232,234,0.86)',
    borderRadius: 12,
    color: '#9d2330',
    fontSize: 13,
    lineHeight: 19,
    overflow: 'hidden',
    padding: 11,
  },
  heading: { alignItems: 'center', gap: 7 },
  iconBadge: {
    alignItems: 'center',
    alignSelf: 'center',
    backgroundColor: 'rgba(201,54,116,0.12)',
    borderColor: 'rgba(255,255,255,0.94)',
    borderRadius: 999,
    borderWidth: 1,
    height: 54,
    justifyContent: 'center',
    width: 54,
  },
  keyboard: { flex: 1 },
  label: { color: '#241b21', fontSize: 14, fontWeight: '700' },
  otpGroup: { gap: 9 },
  otpCell: {
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.42)',
    borderColor: 'rgba(201,54,116,0.42)',
    borderRadius: 12,
    borderWidth: 1.5,
    flex: 1,
    height: 52,
    justifyContent: 'center',
    maxWidth: 48,
  },
  otpCellActive: { borderColor: '#c93674', borderWidth: 2 },
  otpDigit: { color: '#241b21', fontSize: 22, fontWeight: '800' },
  otpHiddenInput: {
    height: 1,
    opacity: 0.01,
    position: 'absolute',
    width: 1,
  },
  otpInput: { minHeight: 54, width: '100%' },
  otpRow: { flexDirection: 'row', gap: 6, justifyContent: 'space-between' },
  safeArea: { backgroundColor: 'transparent', flex: 1 },
  title: {
    color: '#241b21',
    fontSize: 26,
    fontWeight: '800',
    lineHeight: 32,
    textAlign: 'center',
  },
});
