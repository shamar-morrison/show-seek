import { BORDER_RADIUS, COLORS, FONT_FAMILY, FONT_SIZE, SPACING } from '@/src/constants/theme';
import { ExitIntentModal } from '@/src/components/ExitIntentModal';
import { useAccentColor } from '@/src/context/AccentColorProvider';
import { useAuth } from '@/src/context/auth';
import { useLanguage } from '@/src/context/LanguageProvider';
import { isSupportedRegionCode, useRegion } from '@/src/context/RegionProvider';
import { useOnboardingExitGuard } from '@/src/hooks/useOnboardingExitGuard';
import { useOnboardingReengagement } from '@/src/hooks/useOnboardingReengagement';
import {
  trackOnboardingAccount,
  trackOnboardingComplete,
  trackOnboardingStepView,
} from '@/src/services/analytics';
import {
  EMPTY_ONBOARDING_SELECTIONS,
  hasOnboardingPicks,
  ONBOARDING_STEPS,
} from '@/src/types/onboarding';
import type { OnboardingSelections } from '@/src/types/onboarding';
import type { HomeScreenListItem } from '@/src/types/preferences';
import type { Movie, Person, TVShow } from '@/src/api/tmdb';
import type { SupportedLanguageCode } from '@/src/constants/supportedLanguages';
import { readDeviceLocale, resolveDeviceRegion } from '@/src/utils/newAccountDeviceDefaults';
import {
  discardUnclaimedOnboardingDraft,
  readOnboardingDraft,
  saveOnboardingDraft,
} from '@/src/utils/onboardingDraft';
import { readOnboardingImport, type OnboardingImportSource } from '@/src/utils/onboardingImport';
import { cancelOnboardingReminder } from '@/src/utils/onboardingReminder';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, BackHandler, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, {
  FadeIn,
  FadeOut,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import RegionStep from './RegionStep';
import DisplayNameStep from './DisplayNameStep';
import StreamingProvidersStep from './StreamingProvidersStep';
import FavoriteListsStep from './FavoriteListsStep';
import GenresStep from './GenresStep';
import LanguagesStep from './LanguagesStep';
import TVShowsStep from './TVShowsStep';
import MoviesStep from './MoviesStep';
import ActorsStep from './ActorsStep';
import AccentColorStep from './AccentColorStep';
import ImportSourceStep from './ImportSourceStep';
import NotificationPermissionStep from './NotificationPermissionStep';
import WelcomeIntroScreen from './WelcomeIntroScreen';
import { AppIcon } from '@/src/components/ui/AppIcon';
import { ArrowLeft01Icon } from '@hugeicons/core-free-icons';

/**
 * The first-launch questions, asked before sign-in. Nothing is saved to an account here: the
 * answers wait on the phone (src/utils/onboardingDraft.ts) and go to the account the user
 * creates next (src/services/onboardingSetup.ts). Region, language and accent color also apply
 * to the app as they are picked.
 *
 * Someone who imports their library from another app skips the questions. When nothing was
 * imported they get them after all, signed in, and the answers go to that account.
 */
export default function OnboardingContainer() {
  const { t } = useTranslation();
  const router = useRouter();
  const {
    user,
    completeOnboarding,
    onboardingImport,
    chooseOnboardingImport,
    discardOnboardingImport,
    finishOnboardingQuestions,
  } = useAuth();
  // Back from an import without anything imported: the account already exists.
  const isSignedIn = !!user && onboardingImport?.stage === 'questions';
  const { language, setLanguage } = useLanguage();
  const { setRegion } = useRegion();
  const { setAccentColor } = useAccentColor();

  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const [selections, setSelections] = useState<OnboardingSelections>(() => ({
    ...EMPTY_ONBOARDING_SELECTIONS,
    language,
  }));
  const [selectedViaOther, setSelectedViaOther] = useState(false);
  const [hasInteractedWithNotifications, setHasInteractedWithNotifications] = useState(false);
  const [intro, setIntro] = useState<'welcome' | 'import' | null>(isSignedIn ? null : 'welcome');
  const isInIntro = intro !== null;
  // Until the saved answers are read, nothing is shown or saved over them.
  const [isRestored, setIsRestored] = useState(false);
  const isFinishingRef = useRef(false);

  const progressWidth = useSharedValue(0);

  const totalSteps = ONBOARDING_STEPS.length;
  const currentStep = ONBOARDING_STEPS[currentStepIndex];
  const isLastStep = currentStepIndex === totalSteps - 1;
  const isFirstStep = currentStepIndex === 0;
  const isNotificationStep = currentStep?.id === 'notifications';

  useOnboardingReengagement(currentStepIndex);

  const updateProgress = useCallback(
    (stepIndex: number) => {
      const pct = ((stepIndex + 1) / totalSteps) * 100;
      progressWidth.value = withTiming(pct, { duration: 300 });
    },
    [progressWidth, totalSteps]
  );

  // Reopen where the user left off, or start a first launch from the phone's region.
  useEffect(() => {
    let isCancelled = false;

    void (async () => {
      const draft = await readOnboardingDraft();
      if (isCancelled) return;

      if (draft && !draft.claimedBy) {
        const savedIndex = ONBOARDING_STEPS.findIndex((step) => step.id === draft.stepId);
        const stepIndex = Math.max(0, savedIndex);
        setSelections((prev) => ({ ...prev, ...draft.selections }));
        setSelectedViaOther(draft.selectedViaOther === true);
        setHasInteractedWithNotifications(draft.hasAnsweredNotifications === true);
        setCurrentStepIndex(stepIndex);
        updateProgress(stepIndex);
        setIntro(null);
      } else {
        updateProgress(0);
        // Back from the sign-in screen: show the apps again.
        const chosenImport = isSignedIn ? null : await readOnboardingImport();
        if (isCancelled) return;
        if (chosenImport?.stage === 'sign-in') setIntro('import');
        const deviceRegion = resolveDeviceRegion(readDeviceLocale(), isSupportedRegionCode);
        if (deviceRegion) {
          setRegion(deviceRegion).catch((error) => {
            console.warn('[OnboardingContainer] Could not apply the phone region:', error);
          });
        }
      }
      setIsRestored(true);
    })();

    return () => {
      isCancelled = true;
    };
    // Runs once: later changes come from the user.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep every answer as it is given, so closing the app at any point loses nothing.
  useEffect(() => {
    if (!isRestored || isInIntro || !currentStep || isFinishingRef.current) return;

    saveOnboardingDraft({
      status: 'in-progress',
      stepId: currentStep.id,
      selections,
      selectedViaOther,
      hasAnsweredNotifications: hasInteractedWithNotifications,
      hasPicks: hasOnboardingPicks(selections),
    }).catch((error) => {
      console.warn('[OnboardingContainer] Could not keep the answers:', error);
    });
  }, [
    currentStep,
    hasInteractedWithNotifications,
    isInIntro,
    isRestored,
    selectedViaOther,
    selections,
  ]);

  // Determine accent color for UI (use selected or default)
  const displayAccentColor = selections.accentColor || COLORS.primary;

  // Exit-intent modal — only active on the first step. On later steps,
  // the hardware back button navigates to the previous step instead.
  const { isExitModalVisible, onContinue, onExit } = useOnboardingExitGuard({
    screenName: 'personalized-onboarding',
    enabled: isFirstStep && !isInIntro,
  });

  // Hardware back button: navigate between steps on non-first steps . The first
  // step has the exit guard above.
  useEffect(() => {
    if (Platform.OS !== 'android' || isFirstStep || isInIntro) {
      return;
    }

    const handleBackPress = (): boolean => {
      const prevIndex = currentStepIndex - 1;
      setCurrentStepIndex(prevIndex);
      updateProgress(prevIndex);
      return true;
    };

    const subscription = BackHandler.addEventListener('hardwareBackPress', handleBackPress);
    return () => subscription.remove();
  }, [currentStepIndex, isFirstStep, isInIntro, updateProgress]);

  // From the list of apps, back goes to the welcome screen.
  useEffect(() => {
    if (Platform.OS !== 'android' || intro !== 'import') return;

    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setIntro('welcome');
      return true;
    });
    return () => subscription.remove();
  }, [intro]);

  // Animated progress bar style
  const progressAnimStyle = useAnimatedStyle(() => ({
    width: `${progressWidth.value}%`,
  }));

  const handleRegionSelect = useCallback(
    (regionCode: string, options?: { viaOther?: boolean }) => {
      // Services differ by region, so services picked for another one no longer apply.
      setSelections((prev) => ({
        ...prev,
        region: regionCode,
        streamingProviderIds: prev.region === regionCode ? prev.streamingProviderIds : [],
      }));
      setSelectedViaOther(Boolean(options?.viaOther));
      setRegion(regionCode);
    },
    [setRegion]
  );

  const handleStreamingProvidersSelect = useCallback((providerIds: number[]) => {
    setSelections((prev) => ({ ...prev, streamingProviderIds: providerIds }));
  }, []);

  const handleListsSelect = useCallback((lists: HomeScreenListItem[]) => {
    setSelections((prev) => ({ ...prev, homeScreenLists: lists }));
  }, []);

  const handleLanguageSelect = useCallback(
    async (languageCode: SupportedLanguageCode) => {
      await setLanguage(languageCode, { syncToFirebase: false });
      setSelections((prev) => ({ ...prev, language: languageCode }));
    },
    [setLanguage]
  );

  const handleTVShowsSelect = useCallback((shows: TVShow[]) => {
    setSelections((prev) => ({ ...prev, selectedTVShows: shows }));
  }, []);

  const handleMoviesSelect = useCallback((movies: Movie[]) => {
    setSelections((prev) => ({ ...prev, selectedMovies: movies }));
  }, []);

  const handleActorsSelect = useCallback((actors: Person[]) => {
    setSelections((prev) => ({ ...prev, selectedActors: actors }));
  }, []);

  const handleAccentColorSelect = useCallback((color: string) => {
    setSelections((prev) => ({ ...prev, accentColor: color }));
  }, []);

  const handleDisplayNameChange = useCallback((name: string) => {
    setSelections((prev) => ({ ...prev, displayName: name }));
  }, []);

  const handleGenresSelect = useCallback((genreIds: number[]) => {
    setSelections((prev) => ({ ...prev, selectedGenreIds: genreIds }));
  }, []);

  const handleTVGenresSelect = useCallback((genreIds: number[]) => {
    setSelections((prev) => ({ ...prev, selectedTVGenreIds: genreIds }));
  }, []);

  const handleFinish = useCallback(async () => {
    if (isFinishingRef.current || !currentStep) return;
    isFinishingRef.current = true;

    try {
      await saveOnboardingDraft({
        status: 'completed',
        stepId: currentStep.id,
        selections: {
          ...selections,
          // Skipped: the account starts from the phone's region.
          region:
            selections.region ?? resolveDeviceRegion(readDeviceLocale(), isSupportedRegionCode),
        },
        selectedViaOther,
        hasAnsweredNotifications: hasInteractedWithNotifications,
        hasPicks: hasOnboardingPicks(selections),
      });
      if (isSignedIn) {
        // The root layout goes on to the screen that saves the answers.
        await finishOnboardingQuestions();
      } else {
        await completeOnboarding();
      }
    } catch (error) {
      console.error('[OnboardingContainer] Could not finish onboarding:', error);
      isFinishingRef.current = false;
      Alert.alert(t('common.error'), t('errors.generic'));
      return;
    }

    void cancelOnboardingReminder();
    void trackOnboardingComplete({
      language: selections.language,
      region: selections.region ?? 'unknown',
      favoriteMovieGenreCount: selections.selectedGenreIds.length,
      favoriteTVGenreCount: selections.selectedTVGenreIds.length,
      favoriteShowCount: selections.selectedTVShows.length,
    });
    if (!isSignedIn) router.replace('/(auth)/sign-in');
  }, [
    completeOnboarding,
    currentStep,
    finishOnboardingQuestions,
    hasInteractedWithNotifications,
    isSignedIn,
    router,
    selectedViaOther,
    selections,
    t,
  ]);

  const handleExistingAccount = useCallback(async () => {
    if (isFinishingRef.current) return;
    isFinishingRef.current = true;

    try {
      await discardUnclaimedOnboardingDraft();
      await discardOnboardingImport();
      await completeOnboarding();
    } catch (error) {
      console.error('[OnboardingContainer] Could not skip onboarding:', error);
      isFinishingRef.current = false;
      Alert.alert(t('common.error'), t('errors.generic'));
      return;
    }

    void cancelOnboardingReminder();
    void trackOnboardingAccount({ action: 'existing_account' });
    router.replace('/(auth)/sign-in');
  }, [completeOnboarding, discardOnboardingImport, router, t]);

  const handleImport = useCallback(
    async (source: OnboardingImportSource) => {
      try {
        await chooseOnboardingImport(source);
      } catch (error) {
        console.error('[OnboardingContainer] Could not keep the chosen import:', error);
        Alert.alert(t('common.error'), t('errors.generic'));
        return;
      }

      void cancelOnboardingReminder();
      void trackOnboardingAccount({ action: 'import_chosen' });
      router.replace('/(auth)/sign-in');
    },
    [chooseOnboardingImport, router, t]
  );

  const handleStartFresh = useCallback(async () => {
    await discardOnboardingImport();
    setIntro(null);
  }, [discardOnboardingImport]);

  const handleNext = useCallback(() => {
    if (currentStep?.id === 'accent-color' && selections.accentColor) {
      setAccentColor(selections.accentColor);
    }

    if (isLastStep) {
      void handleFinish();
      return;
    }

    const nextIndex = currentStepIndex + 1;
    setCurrentStepIndex(nextIndex);
    updateProgress(nextIndex);

    const nextStep = ONBOARDING_STEPS[nextIndex];
    if (nextStep) {
      void trackOnboardingStepView({
        stepIndex: nextIndex,
        stepId: nextStep.id,
      });
    }
  }, [
    currentStep?.id,
    currentStepIndex,
    handleFinish,
    isLastStep,
    selections.accentColor,
    setAccentColor,
    updateProgress,
  ]);

  const handleSkip = useCallback(() => {
    handleNext();
  }, [handleNext]);

  const handleBack = useCallback(() => {
    if (isFirstStep) return;
    const prevIndex = currentStepIndex - 1;
    setCurrentStepIndex(prevIndex);
    updateProgress(prevIndex);
  }, [currentStepIndex, isFirstStep, updateProgress]);

  const handleNotificationPermissionGranted = useCallback(() => {
    setHasInteractedWithNotifications(true);
    handleNext();
  }, [handleNext]);

  useEffect(() => {
    setSelections((prev) => (prev.language === language ? prev : { ...prev, language }));
  }, [language]);

  // Track initial step view once welcome intro is dismissed / on initial entry
  const hasTrackedInitialStepRef = useRef(false);
  useEffect(() => {
    if (isRestored && !isInIntro && !hasTrackedInitialStepRef.current) {
      hasTrackedInitialStepRef.current = true;
      const initialStep = ONBOARDING_STEPS[currentStepIndex];
      if (initialStep) {
        void trackOnboardingStepView({
          stepIndex: currentStepIndex,
          stepId: initialStep.id,
        });
      }
    }
  }, [currentStepIndex, isInIntro, isRestored]);

  // Check if there's a meaningful selection for the current step
  const hasSelection = useMemo(() => {
    switch (currentStep?.id) {
      case 'region':
        return selections.region !== null;
      case 'display-name':
        return true; // Allow continuing even with empty name (fallback to Auth name)
      case 'streaming-providers':
        return true; // Always allow continuing: having no service is a valid answer
      case 'favorite-lists':
        return selections.homeScreenLists.length > 0;
      case 'languages':
        return Boolean(selections.language);
      case 'genres':
        return selections.selectedGenreIds.length > 0;
      case 'tv-genres':
        return selections.selectedTVGenreIds.length > 0;
      case 'tv-shows':
        return selections.selectedTVShows.length > 0;
      case 'movies':
        return selections.selectedMovies.length > 0;
      case 'actors':
        return selections.selectedActors.length > 0;
      case 'accent-color':
        return selections.accentColor !== null;
      case 'notifications':
        return hasInteractedWithNotifications;
      default:
        return false;
    }
  }, [currentStep?.id, hasInteractedWithNotifications, selections]);

  if (!isRestored) {
    return <View style={styles.container} />;
  }

  if (intro === 'welcome') {
    return (
      <WelcomeIntroScreen
        onComplete={() => setIntro('import')}
        onExistingAccount={handleExistingAccount}
      />
    );
  }

  if (intro === 'import') {
    return (
      <ImportSourceStep
        onSelect={handleImport}
        onBack={() => setIntro('welcome')}
        onStartFresh={handleStartFresh}
      />
    );
  }

  const renderStep = () => {
    switch (currentStep?.id) {
      case 'region':
        return (
          <RegionStep
            selectedRegion={selections.region}
            selectedViaOther={selectedViaOther}
            onSelect={handleRegionSelect}
          />
        );
      case 'display-name':
        return (
          <DisplayNameStep
            displayName={selections.displayName}
            onChangeDisplayName={handleDisplayNameChange}
          />
        );
      case 'streaming-providers':
        return (
          <StreamingProvidersStep
            selectedProviderIds={selections.streamingProviderIds}
            onSelect={handleStreamingProvidersSelect}
          />
        );
      case 'favorite-lists':
        return (
          <FavoriteListsStep
            selectedLists={selections.homeScreenLists}
            onSelect={handleListsSelect}
          />
        );
      case 'languages':
        return (
          <LanguagesStep selectedLanguage={selections.language} onSelect={handleLanguageSelect} />
        );
      case 'genres':
        return (
          <GenresStep
            selectedGenreIds={selections.selectedGenreIds}
            onSelect={handleGenresSelect}
          />
        );
      case 'tv-genres':
        return (
          <GenresStep
            selectedGenreIds={selections.selectedTVGenreIds}
            onSelect={handleTVGenresSelect}
            mediaType="tv"
          />
        );
      case 'tv-shows':
        return (
          <TVShowsStep
            selectedShows={selections.selectedTVShows}
            onSelect={handleTVShowsSelect}
            genreIds={selections.selectedTVGenreIds}
            providerIds={selections.streamingProviderIds}
          />
        );
      case 'movies':
        return (
          <MoviesStep
            selectedMovies={selections.selectedMovies}
            onSelect={handleMoviesSelect}
            genreIds={selections.selectedGenreIds}
            providerIds={selections.streamingProviderIds}
          />
        );
      case 'actors':
        return (
          <ActorsStep selectedActors={selections.selectedActors} onSelect={handleActorsSelect} />
        );
      case 'accent-color':
        return (
          <AccentColorStep
            selectedColor={selections.accentColor}
            onSelect={handleAccentColorSelect}
          />
        );
      case 'notifications':
        return (
          <NotificationPermissionStep
            onPermissionGranted={handleNotificationPermissionGranted}
            accentColor={displayAccentColor}
          />
        );
      default:
        return null;
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      {/* Progress Bar */}
      <View style={styles.progressContainer}>
        <View style={styles.progressTrack}>
          <Animated.View
            style={[
              styles.progressFill,
              { backgroundColor: displayAccentColor },
              progressAnimStyle,
            ]}
          />
        </View>
        <Text style={styles.stepIndicator}>
          {currentStepIndex + 1}/{totalSteps}
        </Text>
      </View>

      {/* Step Content */}
      <Animated.View
        key={currentStep?.id}
        entering={FadeIn.duration(250)}
        exiting={FadeOut.duration(150)}
        style={styles.stepContent}
      >
        {renderStep()}
      </Animated.View>

      {/* Footer Buttons */}
      <View style={styles.footer}>
        {!isFirstStep && (
          <Pressable style={styles.backButton} onPress={handleBack}>
            <AppIcon icon={ArrowLeft01Icon} size={20} color={COLORS.textSecondary} />
            <Text style={styles.backText}>{t('personalOnboarding.back')}</Text>
          </Pressable>
        )}

        <Pressable
          style={[styles.skipButton, isNotificationStep && styles.skipButtonDisabled]}
          onPress={isNotificationStep ? undefined : handleSkip}
          disabled={isNotificationStep}
        >
          <Text style={[styles.skipText, isNotificationStep && styles.skipTextDisabled]}>
            {t('personalOnboarding.skip')}
          </Text>
        </Pressable>

        <Pressable
          style={[
            styles.continueButton,
            { backgroundColor: displayAccentColor },
            !hasSelection && styles.continueButtonDisabled,
          ]}
          onPress={hasSelection ? handleNext : undefined}
          disabled={!hasSelection}
        >
          <Text style={styles.continueText}>
            {isLastStep ? t('personalOnboarding.letsGo') : t('personalOnboarding.continue')}
          </Text>
        </Pressable>
      </View>

      <ExitIntentModal visible={isExitModalVisible} onContinue={onContinue} onExit={onExit} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  progressContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.l,
    paddingTop: SPACING.s,
    paddingBottom: SPACING.m,
    gap: SPACING.s,
  },
  progressTrack: {
    flex: 1,
    height: 4,
    backgroundColor: COLORS.surfaceLight,
    borderRadius: BORDER_RADIUS.round,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: BORDER_RADIUS.round,
  },
  stepIndicator: {
    color: COLORS.textSecondary,
    fontSize: FONT_SIZE.xs,
    fontFamily: FONT_FAMILY.semiBold,
    minWidth: 28,
    textAlign: 'right',
  },
  stepContent: {
    flex: 1,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.l,
    paddingVertical: SPACING.m,
    gap: SPACING.m,
  },
  skipButton: {
    paddingVertical: SPACING.m,
    paddingHorizontal: SPACING.s,
  },
  skipButtonDisabled: {
    opacity: 0.35,
  },
  skipText: {
    color: COLORS.textSecondary,
    fontSize: FONT_SIZE.m,
    fontFamily: FONT_FAMILY.semiBold,
  },
  skipTextDisabled: {
    color: COLORS.textSecondary,
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: SPACING.m,
    gap: 2,
  },
  backText: {
    color: COLORS.textSecondary,
    fontSize: FONT_SIZE.m,
    fontFamily: FONT_FAMILY.semiBold,
    flexShrink: 1, // wrap within its row instead of pushing siblings off
  },
  continueButton: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: BORDER_RADIUS.m,
    alignItems: 'center',
    justifyContent: 'center',
  },
  continueButtonDisabled: {
    opacity: 0.6,
  },
  continueText: {
    color: COLORS.white,
    fontSize: FONT_SIZE.m,
    fontFamily: FONT_FAMILY.bold,
  },
});
