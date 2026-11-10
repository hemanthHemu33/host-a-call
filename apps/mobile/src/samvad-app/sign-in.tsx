import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import { BlurView } from 'expo-blur';
import { MessageCircle } from 'lucide-react-native';
import {
  ActivityIndicator,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type ImageSourcePropType,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { normalizeIndianPhoneNumber } from '@/samvad/auth-flow';
import { useSamvadAuthStore } from '@/samvad/auth-state';
import { useSamvadBlurTarget } from '@/samvad/background';
import { requestFirebasePhoneOtp } from '@/samvad/firebase-phone';
import { mobileRuntimeConfig } from '@/samvad/runtime';

const loginReferenceImage =
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require('../assets/reference-onboarding/login-reference.jpeg') as number;
const avatarReferenceImage =
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require('../assets/reference-onboarding/avatar-reference.jpeg') as number;

const heroSlides: Array<{
  caption: string;
  crop: { height: number; width: number; x: number; y: number };
  id: string;
  source: ImageSourcePropType;
}> = [
  {
    caption: 'Your Avatar is your identity',
    crop: { height: 350, width: 590, x: 65, y: 526 },
    id: 'identity',
    source: loginReferenceImage,
  },
  {
    caption: 'Choose an avatar that feels like you',
    crop: { height: 350, width: 590, x: 65, y: 220 },
    id: 'choice',
    source: avatarReferenceImage,
  },
];

const normalizeLoginPhoneNumber = (value: string) => {
  const normalized = normalizeIndianPhoneNumber(value);

  if (normalized !== null || !mobileRuntimeConfig.dummyOtp.enabled) {
    return normalized;
  }

  const digits = value.replace(/\D/g, '').slice(-10);
  return /^\d{10}$/.test(digits) ? `+91${digits}` : null;
};

function HeroImage({
  crop,
  source,
  width,
}: {
  crop: { height: number; width: number; x: number; y: number };
  source: ImageSourcePropType;
  width: number;
}) {
  const scale = width / crop.width;

  return (
    <View style={[styles.heroCrop, { width }]}>
      <Image
        accessibilityIgnoresInvertColors
        source={source}
        style={{
          height: 1600 * scale,
          left: -crop.x * scale,
          position: 'absolute',
          top: -crop.y * scale,
          width: 722 * scale,
        }}
      />
    </View>
  );
}

export default function SignInScreen() {
  const router = useRouter();
  const blurTarget = useSamvadBlurTarget();
  const { width: windowWidth } = useWindowDimensions();
  const setPhoneNumber = useSamvadAuthStore((state) => state.setPhoneNumber);
  const setOtpChallenge = useSamvadAuthStore((state) => state.setOtpChallenge);
  const [mobileNumber, setMobileNumber] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [focused, setFocused] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [activeHeroIndex, setActiveHeroIndex] = useState(0);
  const screenScrollRef = useRef<ScrollView | null>(null);
  const heroScrollRef = useRef<ScrollView | null>(null);
  const heroWidth = Math.min(320, Math.max(240, windowWidth - 64));

  useEffect(() => {
    let scrollTimer: ReturnType<typeof setTimeout> | undefined;
    const shown = Keyboard.addListener('keyboardDidShow', () => {
      setKeyboardVisible(true);
      scrollTimer = setTimeout(() => {
        screenScrollRef.current?.scrollToEnd();
      }, 250);
    });
    const hidden = Keyboard.addListener('keyboardDidHide', () => {
      setKeyboardVisible(false);
    });

    return () => {
      if (scrollTimer !== undefined) clearTimeout(scrollTimer);
      shown.remove();
      hidden.remove();
    };
  }, []);

  useEffect(() => {
    if (keyboardVisible || focused || loading) return undefined;

    const timer = setTimeout(() => {
      const nextIndex = (activeHeroIndex + 1) % heroSlides.length;
      heroScrollRef.current?.scrollTo({
        animated: true,
        x: nextIndex * heroWidth,
      });
      setActiveHeroIndex(nextIndex);
    }, 4500);

    return () => {
      clearTimeout(timer);
    };
  }, [activeHeroIndex, focused, heroWidth, keyboardVisible, loading]);

  const sendCode = async (candidate = mobileNumber) => {
    const phoneNumber = normalizeLoginPhoneNumber(candidate);

    if (phoneNumber === null) {
      setError('Enter a valid 10-digit Indian mobile number.');
      return;
    }

    Keyboard.dismiss();
    setLoading(true);
    setError(null);

    try {
      const reservation = await requestFirebasePhoneOtp(phoneNumber);
      setPhoneNumber(phoneNumber);
      setOtpChallenge({
        ...reservation,
        invalidAttempts: 0,
        phoneNumber,
        resendCount: 0,
        sentAtMs: Date.now(),
      });
      router.push('/otp');
    } catch (caught: unknown) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'Could not send the verification code.',
      );
    } finally {
      setLoading(false);
    }
  };

  const updateHeroIndex = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const nextIndex = Math.round(event.nativeEvent.contentOffset.x / heroWidth);
    setActiveHeroIndex(Math.max(0, Math.min(heroSlides.length - 1, nextIndex)));
  };

  const phoneReady = normalizeLoginPhoneNumber(mobileNumber) !== null;

  return (
    <View style={styles.screen}>
      <SafeAreaView edges={['top', 'bottom']} style={styles.safeArea}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.keyboard}
        >
          <ScrollView
            contentContainerStyle={styles.content}
            keyboardDismissMode="on-drag"
            keyboardShouldPersistTaps="handled"
            ref={screenScrollRef}
            showsVerticalScrollIndicator={false}
          >
            <Text accessibilityLabel="Connecto logo" style={styles.wordmark}>
              <Text style={styles.wordmarkStart}>Connecto</Text>
              <Text style={styles.wordmarkBang}>!</Text>
            </Text>

            <BlurView
              blurMethod="dimezisBlurViewSdk31Plus"
              blurTarget={blurTarget ?? undefined}
              intensity={24}
              style={styles.heroCard}
              tint="extraLight"
            >
              <ScrollView
                decelerationRate="fast"
                horizontal
                onMomentumScrollEnd={updateHeroIndex}
                pagingEnabled
                ref={heroScrollRef}
                showsHorizontalScrollIndicator={false}
                style={{ width: heroWidth }}
              >
                {heroSlides.map((slide) => (
                  <View key={slide.id} style={{ width: heroWidth }}>
                    <HeroImage
                      crop={slide.crop}
                      source={slide.source}
                      width={heroWidth}
                    />
                  </View>
                ))}
              </ScrollView>
              <Text numberOfLines={1} style={styles.heroCaption}>
                {heroSlides[activeHeroIndex]?.caption}
              </Text>
              <View style={styles.dots}>
                {heroSlides.map((slide, index) => (
                  <Pressable
                    accessibilityLabel={`Show carousel item ${String(index + 1)}`}
                    accessibilityRole="button"
                    accessibilityState={{ selected: index === activeHeroIndex }}
                    hitSlop={8}
                    key={slide.id}
                    onPress={() => {
                      heroScrollRef.current?.scrollTo({
                        animated: true,
                        x: index * heroWidth,
                      });
                      setActiveHeroIndex(index);
                    }}
                    style={
                      index === activeHeroIndex
                        ? styles.dotActive
                        : styles.dotMuted
                    }
                  />
                ))}
              </View>
            </BlurView>

            <BlurView
              blurMethod="dimezisBlurViewSdk31Plus"
              blurTarget={blurTarget ?? undefined}
              intensity={34}
              style={styles.formCard}
              tint="extraLight"
            >
              <View
                style={[
                  styles.phoneField,
                  focused ? styles.phoneFieldFocused : null,
                  error === null ? null : styles.phoneFieldError,
                ]}
              >
                <View style={styles.prefix}>
                  <Text style={styles.flag}>🇮🇳</Text>
                  <Text style={styles.prefixText}>+91</Text>
                </View>
                <View style={styles.divider} />
                <TextInput
                  accessibilityLabel="Your Mobile Number"
                  autoComplete="tel"
                  importantForAutofill="yes"
                  inputMode="numeric"
                  keyboardType="number-pad"
                  maxLength={10}
                  onBlur={() => {
                    setFocused(false);
                  }}
                  onChangeText={(value) => {
                    setMobileNumber(value.replace(/\D/g, ''));
                    setError(null);
                  }}
                  onFocus={() => {
                    setFocused(true);
                  }}
                  placeholder="Your Mobile Number"
                  placeholderTextColor="#8b7d86"
                  showSoftInputOnFocus
                  style={styles.phoneInput}
                  textContentType="telephoneNumber"
                  value={mobileNumber}
                />
              </View>

              {error === null ? null : (
                <Text accessibilityRole="alert" style={styles.error}>
                  {error}
                </Text>
              )}

              <Pressable
                accessibilityRole="button"
                accessibilityState={{
                  busy: loading,
                  disabled: !phoneReady || loading,
                }}
                disabled={!phoneReady || loading}
                onPress={() => void sendCode()}
                style={({ pressed }) => [
                  styles.otpButton,
                  phoneReady ? styles.otpButtonReady : null,
                  pressed ? styles.buttonPressed : null,
                ]}
              >
                {loading ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <MessageCircle color="#fff" size={20} strokeWidth={2.4} />
                )}
                <Text style={styles.otpButtonText}>
                  {loading ? 'Sending…' : 'Get OTP'}
                </Text>
              </Pressable>

              {keyboardVisible ? null : (
                <Text style={styles.terms}>
                  By tapping, you agree to our{' '}
                  <Text style={styles.termsLink}>Terms of Use</Text> and{' '}
                  <Text style={styles.termsLink}>Privacy Policy</Text>.{'\n'}All
                  your details are 100% safe &amp; secure.
                </Text>
              )}
            </BlurView>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  buttonPressed: { opacity: 0.8 },
  content: {
    alignItems: 'center',
    flexGrow: 1,
    gap: 18,
    paddingBottom: 16,
    paddingHorizontal: 18,
    paddingTop: 18,
  },
  divider: { backgroundColor: '#b986b2', height: 42, width: 1 },
  dotActive: {
    backgroundColor: '#c93674',
    borderRadius: 999,
    height: 12,
    width: 12,
  },
  dotMuted: {
    backgroundColor: '#c9c9c9',
    borderRadius: 999,
    height: 10,
    width: 10,
  },
  dots: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    justifyContent: 'center',
    marginTop: 10,
  },
  error: {
    backgroundColor: 'rgba(252,232,234,0.84)',
    borderRadius: 10,
    color: '#9d2330',
    fontSize: 13,
    lineHeight: 18,
    padding: 9,
  },
  flag: { fontSize: 22, lineHeight: 26 },
  formCard: {
    backgroundColor: 'rgba(255,255,255,0.18)',
    borderColor: 'rgba(255,255,255,0.82)',
    borderRadius: 26,
    borderWidth: 1,
    gap: 8,
    marginTop: 'auto',
    maxWidth: 380,
    overflow: 'hidden',
    padding: 16,
    width: '100%',
  },
  heroCaption: {
    color: '#241b21',
    fontSize: 18,
    fontWeight: '700',
    lineHeight: 24,
    marginTop: 12,
    textAlign: 'center',
  },
  heroCard: {
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderColor: 'rgba(255,255,255,0.78)',
    borderRadius: 24,
    borderWidth: 1,
    marginTop: 8,
    maxWidth: 380,
    overflow: 'hidden',
    paddingHorizontal: 12,
    paddingVertical: 14,
    width: '100%',
  },
  heroCrop: { borderRadius: 12, height: 190, overflow: 'hidden' },
  keyboard: { flex: 1 },
  otpButton: {
    alignItems: 'center',
    backgroundColor: 'rgba(201,54,116,0.24)',
    borderColor: 'rgba(255,255,255,0.78)',
    borderRadius: 30,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 9,
    height: 56,
    justifyContent: 'center',
    marginTop: 8,
  },
  otpButtonReady: { backgroundColor: '#c93674' },
  otpButtonText: { color: '#fff', fontSize: 18, fontWeight: '700' },
  phoneField: {
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.58)',
    borderColor: 'rgba(201,54,116,0.48)',
    borderRadius: 12,
    borderWidth: 1.5,
    flexDirection: 'row',
    minHeight: 66,
    overflow: 'hidden',
  },
  phoneFieldError: { borderColor: '#e25364' },
  phoneFieldFocused: { borderColor: '#c93674', borderWidth: 2 },
  phoneInput: {
    color: '#241b21',
    flex: 1,
    fontSize: 20,
    fontWeight: '500',
    height: 62,
    paddingHorizontal: 12,
  },
  prefix: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
    minWidth: 106,
    paddingLeft: 16,
  },
  prefixText: { color: '#241b21', fontSize: 20, fontWeight: '700' },
  safeArea: { flex: 1 },
  screen: { flex: 1 },
  terms: {
    color: '#665c63',
    fontSize: 12,
    lineHeight: 16,
    marginTop: 10,
    textAlign: 'center',
  },
  termsLink: { color: '#241b21', textDecorationLine: 'underline' },
  wordmark: { fontFamily: 'cursive', fontSize: 34, lineHeight: 42 },
  wordmarkBang: { color: '#e30d36' },
  wordmarkStart: { color: '#7869c8' },
});
