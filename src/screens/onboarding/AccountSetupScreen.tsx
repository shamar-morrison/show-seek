import { FullScreenLoading } from '@/src/components/ui/FullScreenLoading';
import { useAuth } from '@/src/context/auth';
import { usePremium } from '@/src/context/PremiumContext';
import { saveClaimedOnboardingAnswers } from '@/src/services/onboardingSetup';
import { raceWithTimeout } from '@/src/utils/timeout';
import { resolvePreferredDisplayName } from '@/src/utils/userUtils';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from 'react-native';
import OnboardingPaywallStep from './OnboardingPaywallStep';
import PersonalizingScreen from './PersonalizingScreen';

/** On a slow connection the user goes on into the app while the answers keep saving. */
export const ACCOUNT_SETUP_MAX_WAIT_MS = 15_000;

/**
 * What a new account sees between signing in and Home: "Setting things up for you" while the
 * onboarding answers are saved and then, only while the reverse trial is switched off, the
 * paywall (docs/reverse-trial.md).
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
  } = useAuth();
  const { isPremium, isLoading: isPremiumLoading } = usePremium();
  const isCompletingRef = useRef(false);

  const userId = user?.uid;
  const needsPaywall = !needsOnboardingSetup && hasCompletedPersonalOnboarding === false;
  const isDone = !needsOnboardingSetup && hasCompletedPersonalOnboarding !== false;

  const saveAnswers = useCallback(async () => {
    if (!userId) return;
    await raceWithTimeout(saveClaimedOnboardingAnswers(userId, queryClient), {
      ms: ACCOUNT_SETUP_MAX_WAIT_MS,
      message: 'Still saving the onboarding answers',
    });
    // Show the name picked in onboarding right away.
    await refreshProfile();
  }, [queryClient, refreshProfile, userId]);

  const completePaywall = useCallback(async () => {
    if (isCompletingRef.current) return;
    isCompletingRef.current = true;
    try {
      await completePersonalOnboarding();
    } catch {
      isCompletingRef.current = false;
      Alert.alert(t('common.error'), t('errors.generic'));
    }
  }, [completePersonalOnboarding, t]);

  // Nothing to sell to someone who has Premium.
  useEffect(() => {
    if (needsPaywall && !isPremiumLoading && isPremium) {
      void completePaywall();
    }
  }, [completePaywall, isPremium, isPremiumLoading, needsPaywall]);

  useEffect(() => {
    if (userId && isDone) {
      router.replace('/(tabs)/home');
    }
  }, [isDone, router, userId]);

  if (needsOnboardingSetup) {
    return <PersonalizingScreen onComplete={saveAnswers} onDone={finishOnboardingSetup} />;
  }

  if (needsPaywall) {
    return (
      <OnboardingPaywallStep
        displayName={resolvePreferredDisplayName(user?.displayName, null, user?.email)}
        onClose={completePaywall}
      />
    );
  }

  return <FullScreenLoading />;
}
