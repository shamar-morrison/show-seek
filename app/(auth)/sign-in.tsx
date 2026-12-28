import { legal } from '@/app/(auth)/legal';
import { AnimatedBackground } from '@/src/components/auth/AnimatedBackground';
import EmailAuthSection from '@/src/components/auth/EmailAuthSection';
import {
  ACTIVE_OPACITY,
  BORDER_RADIUS,
  COLORS,
  FONT_FAMILY,
  FONT_SIZE,
  SPACING,
} from '@/src/constants/theme';
import { useAccentColor } from '@/src/context/AccentColorProvider';
import { useAuth } from '@/src/context/auth';
import { configureGoogleAuth, signInAsGuest, signInWithGoogle } from '@/src/firebase/auth';
import { createUserDocument } from '@/src/firebase/user';
import { getAuthErrorCode, trackAuthInteraction, trackLogin } from '@/src/services/analytics';
import { isWaitingForAccount, readOnboardingDraft } from '@/src/utils/onboardingDraft';
import { IMPORT_SOURCE_NAMES } from '@/src/utils/onboardingImport';
import { screenStyles } from '@/src/styles/screenStyles';
import { Image } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import { AppIcon } from '@/src/components/ui/AppIcon';
import { ArrowLeft01Icon, UserIcon } from '@hugeicons/core-free-icons';
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Image as RNImage,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function SignIn() {
  const { t } = useTranslation();
  const { accentColor } = useAccentColor();
  const router = useRouter();
  // Signing in to import from another app, chosen on the first launch (docs/onboarding.md).
  const { onboardingImport } = useAuth();
  const importSource = onboardingImport?.source;
  const [googleLoading, setGoogleLoading] = useState(false);
  const [guestLoading, setGuestLoading] = useState(false);
  const [emailLoading, setEmailLoading] = useState(false);
  // Answers from the onboarding questions are waiting for an account. Null until known, so
  // the heading doesn't change in front of the user.
  const [hasPicksToSave, setHasPicksToSave] = useState<boolean | null>(null);

  useEffect(() => {
    let isActive = true;
    void readOnboardingDraft().then((draft) => {
      if (isActive) {
        setHasPicksToSave(isWaitingForAccount(draft) && draft.hasPicks);
      }
    });
    return () => {
      isActive = false;
    };
  }, []);

  // Configure Google Auth on mount
  useEffect(() => {
    configureGoogleAuth().catch(console.error);
  }, []);

  const goBackToImportSources = useCallback(() => router.replace('/onboarding'), [router]);

  // Track dismiss when hardware back button is pressed on Android while focused
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== 'android') return;

      const onBackPress = (): boolean => {
        void trackAuthInteraction({ option: 'screen', action: 'dismiss' });
        if (importSource) {
          goBackToImportSources();
          return true;
        }
        return false; // allows default navigation (leaves the app)
      };

      const subscription = BackHandler?.addEventListener?.('hardwareBackPress', onBackPress);
      return () => subscription?.remove?.();
    }, [goBackToImportSources, importSource])
  );

  const handleGoogleSignIn = async () => {
    void trackAuthInteraction({ option: 'google', action: 'tap' });
    setGoogleLoading(true);
    try {
      const result = await signInWithGoogle();

      if (result.success) {
        void trackLogin('google');
        // Create/update user document with Google profile info
        await createUserDocument(result.user);
        // Router will automatically redirect based on auth state
      } else if (result.cancelled || result.errorType === 'CANCELLED') {
        void trackAuthInteraction({ option: 'google', action: 'dismiss' });
      } else if (result.error) {
        void trackAuthInteraction({
          option: 'google',
          action: 'error',
          errorCode: result.errorCode,
        });
        Alert.alert(t('auth.signInFailed'), result.error);
      }
    } catch (error) {
      void trackAuthInteraction({
        option: 'google',
        action: 'error',
        errorCode: getAuthErrorCode(error),
      });
      Alert.alert(t('common.error'), t('errors.generic'));
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleGuestSignIn = async () => {
    void trackAuthInteraction({ option: 'guest', action: 'tap' });
    setGuestLoading(true);
    try {
      const result = await signInAsGuest();
      if (result.success) {
        void trackLogin('guest');
      } else if (result.error) {
        void trackAuthInteraction({
          option: 'guest',
          action: 'error',
          errorCode: result.errorCode,
        });
        Alert.alert(t('auth.signInFailed'), result.error);
      }
    } catch (error) {
      void trackAuthInteraction({
        option: 'guest',
        action: 'error',
        errorCode: getAuthErrorCode(error),
      });
      Alert.alert(t('common.error'), t('errors.generic'));
    } finally {
      setGuestLoading(false);
    }
  };

  const isSigningIn = googleLoading || guestLoading || emailLoading;
  const heading = importSource
    ? {
        title: t('onboardingImport.signInTitle', { app: IMPORT_SOURCE_NAMES[importSource] }),
        subtitle: t('onboardingImport.signInSubtitle'),
      }
    : hasPicksToSave
      ? { title: t('auth.finishSetupTitle'), subtitle: t('auth.finishSetupSubtitle') }
      : { title: t('auth.welcomeBack'), subtitle: t('auth.signInToContinue') };

  return (
    <View style={screenStyles.container}>
      <AnimatedBackground />
      <SafeAreaView style={styles.safeArea}>
        {importSource ? (
          <TouchableOpacity
            style={styles.backButton}
            onPress={goBackToImportSources}
            disabled={isSigningIn}
            activeOpacity={ACTIVE_OPACITY}
            accessibilityRole="button"
            accessibilityLabel={t('personalOnboarding.back')}
          >
            <AppIcon icon={ArrowLeft01Icon} size={24} color={COLORS.white} />
          </TouchableOpacity>
        ) : null}
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.keyboardView}
        >
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.glassCard}>
              <View style={styles.header}>
                <View style={styles.logoContainer}>
                  <RNImage source={require('@/assets/images/icon.png')} style={styles.logo} />
                </View>
                <View style={hasPicksToSave === null && styles.headingPending}>
                  <Text style={styles.title}>{heading.title}</Text>
                  <Text style={styles.subtitle}>{heading.subtitle}</Text>
                </View>
              </View>

              <View style={styles.form}>
                {/* Google Sign-In Button */}
                <TouchableOpacity
                  style={styles.googleButton}
                  onPress={handleGoogleSignIn}
                  disabled={isSigningIn}
                  activeOpacity={ACTIVE_OPACITY}
                >
                  {googleLoading ? (
                    <ActivityIndicator color={COLORS.white} />
                  ) : (
                    <>
                      <Image
                        source={require('@/assets/images/google-icon.png')}
                        style={styles.googleIcon}
                      />
                      <Text style={styles.googleButtonText}>{t('auth.google')}</Text>
                    </>
                  )}
                </TouchableOpacity>

                {/* Guests can't import */}
                {importSource ? null : (
                  <TouchableOpacity
                    style={styles.guestButton}
                    onPress={handleGuestSignIn}
                    disabled={isSigningIn}
                    activeOpacity={ACTIVE_OPACITY}
                  >
                    {guestLoading ? (
                      <ActivityIndicator color={COLORS.white} />
                    ) : (
                      <>
                        <AppIcon icon={UserIcon} size={16} color={COLORS.white} />
                        <Text style={styles.guestButtonText}>{t('auth.continueAsGuest')}</Text>
                      </>
                    )}
                  </TouchableOpacity>
                )}

                <View style={styles.sectionDivider}>
                  <View style={styles.dividerLine} />
                  <Text style={styles.dividerText}>{t('auth.orContinueWith')}</Text>
                  <View style={styles.dividerLine} />
                </View>

                <EmailAuthSection
                  disabled={googleLoading || guestLoading}
                  onLoadingChange={setEmailLoading}
                />

                <Text style={styles.termsText}>
                  {t('auth.bySigningIn')}{' '}
                  <Text
                    style={[styles.termsLink, { color: accentColor }]}
                    onPress={() => Linking.openURL(legal.tos)}
                  >
                    {t('settings.terms')}
                  </Text>{' '}
                  {t('common.and')}{' '}
                  <Text
                    style={[styles.termsLink, { color: accentColor }]}
                    onPress={() => Linking.openURL(legal.privacy)}
                  >
                    {t('settings.privacy')}
                  </Text>
                </Text>
              </View>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  backButton: {
    alignSelf: 'flex-start',
    minWidth: 48,
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: SPACING.l,
  },
  keyboardView: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: SPACING.l,
  },
  glassCard: {
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    borderRadius: BORDER_RADIUS.xl,
    padding: SPACING.xl,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  header: {
    marginBottom: SPACING.xl,
    alignItems: 'center',
  },
  logoContainer: {
    width: 80,
    height: 80,
    borderRadius: 40,
    overflow: 'hidden',
    marginBottom: SPACING.s,
  },
  logo: {
    width: 130,
    height: 130,
    marginLeft: -25,
    marginTop: -25,
  },
  appName: {
    fontSize: FONT_SIZE.xl,
    fontFamily: FONT_FAMILY.bold,
    color: COLORS.white,
    marginBottom: SPACING.l,
  },
  title: {
    fontSize: FONT_SIZE.xxl,
    fontFamily: FONT_FAMILY.bold,
    color: COLORS.white,
    marginBottom: SPACING.xs,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: FONT_SIZE.m,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  headingPending: {
    opacity: 0,
  },
  form: {
    gap: SPACING.m,
  },
  googleButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#4285F4',
    padding: SPACING.m,
    borderRadius: BORDER_RADIUS.m,
    gap: SPACING.s,
  },
  googleIcon: {
    width: 16,
    height: 16,
    backgroundColor: COLORS.white,
    borderRadius: 2,
  },
  googleButtonText: {
    color: COLORS.white,
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.m,
  },
  guestButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.surfaceLight,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
    padding: SPACING.m,
    borderRadius: BORDER_RADIUS.m,
    gap: SPACING.s,
  },
  guestButtonText: {
    color: COLORS.white,
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.m,
  },
  sectionDivider: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.s,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  dividerText: {
    color: COLORS.textSecondary,
    fontSize: FONT_SIZE.xs,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    flexShrink: 1, // wrap within its row instead of pushing siblings off
  },
  termsText: {
    textAlign: 'center',
    color: COLORS.textSecondary,
    fontSize: FONT_SIZE.xs,
    marginTop: SPACING.s,
    lineHeight: 16,
  },
  termsLink: {
    fontFamily: FONT_FAMILY.semiBold,
  },
});
