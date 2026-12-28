import { FullScreenLoading } from '@/src/components/ui/FullScreenLoading';
import { useAuth } from '@/src/context/auth';
import { usePremium } from '@/src/context/PremiumContext';
import { saveClaimedOnboardingAnswers } from '@/src/services/onboardingSetup';
import { raceWithTimeout } from '@/src/utils/timeout';
import { resolvePreferredDisplayName } from '@/src/utils/userUtils';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from 'react-native';
import OnboardingPaywallStep from './OnboardingPaywallStep';
import PersonalizingScreen, { PROGRESS_ANIMATION_MS } from './PersonalizingScreen';

/** On a slow connection the user goes on into the app while the answers keep saving. */
export const ACCOUNT_SETUP_MAX_WAIT_MS = 15_000;

/**
 * What a new account sees between signing in and Home: a progress bar while the onboarding
 * answers are saved and then, only while the reverse trial is switched off, the paywall
 * (docs/reverse-trial.md).
 */
export default function AccountSetupScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const queryClient = useQueryClient();
  const {
    user,
    needsOnboardingSetup,
    finishOnboardingSetup,
    hasCompletedPersonalOnboarding,
    completePersonalOnboarding,
    refreshProfile,
    onboardingImport,
    finishOnboardingImport,
  } = useAuth();
  const { isPremium, isLoading: isPremiumLoading } = usePremium();
  const isCompletingRef = useRef(false);

  const userId = user?.uid;
  const needsPaywall = !needsOnboardingSetup && hasCompletedPersonalOnboarding === false;
  const isDone = !needsOnboardingSetup && hasCompletedPersonalOnboarding !== false;
  // The root layout opens the import chosen in onboarding, or the questions, instead of Home.
  const goesToImport = !!userId && onboardingImport?.userId === userId;

  const isSavingRef = useRef(false);
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    if (!needsOnboardingSetup || !userId || isSavingRef.current) return;
    isSavingRef.current = true;

    void (async () => {
      try {
        await raceWithTimeout(saveClaimedOnboardingAnswers(userId, queryClient, setProgress), {
          ms: ACCOUNT_SETUP_MAX_WAIT_MS,
          message: 'Still saving the onboarding answers',
        });
        // Show the name picked in onboarding right away.
        await refreshProfile();
        // Let the bar be seen reaching the end.
        setProgress(1);
        await new Promise((resolve) => setTimeout(resolve, PROGRESS_ANIMATION_MS));
      } catch (error) {
        console.warn('[AccountSetupScreen] Going on before the answers are saved:', error);
      } finally {
        isSavingRef.current = false;
        finishOnboardingSetup();
      }
    })();
  }, [finishOnboardingSetup, needsOnboardingSetup, queryClient, refreshProfile, userId]);

  const completePaywall = useCallback(async () => {
    if (isCompletingRef.current) return;
    isCompletingRef.current = true;
    try {
      // Imports need Premium, so without it the questions come next.
      if (!isPremium) await finishOnboardingImport();
      await completePersonalOnboarding();
    } catch {
      isCompletingRef.current = false;
      Alert.alert(t('common.error'), t('errors.generic'));
    }
  }, [completePersonalOnboarding, finishOnboardingImport, isPremium, t]);

  // Nothing to sell to someone who has Premium.
  useEffect(() => {
    if (needsPaywall && !isPremiumLoading && isPremium) {
      void completePaywall();
    }
  }, [completePaywall, isPremium, isPremiumLoading, needsPaywall]);

  useEffect(() => {
    if (userId && isDone && !goesToImport) {
      router.replace('/(tabs)/home');
    }
  }, [goesToImport, isDone, router, userId]);

  if (needsPaywall) {
    return (
      <OnboardingPaywallStep
        displayName={resolvePreferredDisplayName(user?.displayName, null, user?.email)}
        onClose={completePaywall}
      />
    );
  }

  // Kept after saving too, so nothing else flashes by before Home opens.
  if (needsOnboardingSetup || progress > 0) {
    return <PersonalizingScreen progress={progress} />;
  }

  return <FullScreenLoading />;
}
