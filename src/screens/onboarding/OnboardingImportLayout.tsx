import { FullScreenLoading } from '@/src/components/ui/FullScreenLoading';
import {
  ACTIVE_OPACITY,
  BORDER_RADIUS,
  COLORS,
  FONT_FAMILY,
  FONT_SIZE,
  SPACING,
} from '@/src/constants/theme';
import { BASE_STACK_SCREEN_OPTIONS } from '@/src/constants/navigation';
import { useAccentColor } from '@/src/context/AccentColorProvider';
import { useAuth } from '@/src/context/auth';
import { ImdbImportFlowProvider } from '@/src/context/ImdbImportFlowContext';
import { OnboardingImportHostContext } from '@/src/context/OnboardingImportHostContext';
import { usePremium } from '@/src/context/PremiumContext';
import { ShowlyImportFlowProvider } from '@/src/context/ShowlyImportFlowContext';
import { SimklImportFlowProvider } from '@/src/context/SimklImportFlowContext';
import { useTrakt } from '@/src/context/TraktContext';
import { TvTimeImportFlowProvider } from '@/src/context/TvTimeImportFlowContext';
import { createUserDocument } from '@/src/firebase/user';
import { trackOnboardingAccount } from '@/src/services/analytics';
import { showImportedListsOnHome } from '@/src/services/importedHomeLists';
import {
  getLeadingOutcome,
  getTraktImportOutcome,
  type ImportOutcome,
} from '@/src/utils/importOutcome';
import { raceWithTimeout } from '@/src/utils/timeout';
import { useQueryClient } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

/** On a slow connection the user goes on, and Home gets its rows a little later. */
const HOME_LISTS_MAX_WAIT_MS = 5_000;
const ACCOUNT_MAX_WAIT_MS = 10_000;

/**
 * True once a new account exists on the server and its Premium trial is known. Before that,
 * the import screens would show as locked.
 */
function useIsAccountReady(): boolean {
  const { user } = useAuth();
  const { isLoading: isPremiumLoading } = usePremium();
  const [readyUserId, setReadyUserId] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    let isCancelled = false;

    void raceWithTimeout(createUserDocument(user), { ms: ACCOUNT_MAX_WAIT_MS })
      .catch((error) =>
        console.warn('[OnboardingImport] Going on before the account is created:', error)
      )
      .then(() => {
        if (!isCancelled) setReadyUserId(user.uid);
      });

    return () => {
      isCancelled = true;
    };
  }, [user]);

  return !!user && readyUserId === user.uid && !isPremiumLoading;
}

/**
 * The import chosen on the first launch, right after sign-in. It shows the import screens of
 * Settings, with a bar at the bottom to go on to Home or, for a new account that didn't import
 * anything, to the questions (docs/onboarding.md).
 */
export default function OnboardingImportLayout() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { user, onboardingImport, markOnboardingImported, finishOnboardingImport } = useAuth();
  const trakt = useTrakt();
  const isAccountReady = useIsAccountReady();
  const [isChoosingSource, setIsChoosingSource] = useState(false);
  const [fileOutcome, setFileOutcome] = useState<ImportOutcome>('idle');
  const [isLeaving, setIsLeaving] = useState(false);

  const isNewAccount = onboardingImport?.isNewAccount === true;
  // Trakt keeps going when another app is picked meanwhile. An older account may have synced
  // long ago, which says nothing about the import it is here for.
  const countsTrakt = isNewAccount || onboardingImport?.source === 'trakt';
  const traktOutcome = countsTrakt ? getTraktImportOutcome(trakt) : 'idle';
  const outcome = getLeadingOutcome([fileOutcome, traktOutcome]);

  useEffect(() => {
    if (outcome === 'imported') void markOnboardingImported();
  }, [markOnboardingImported, outcome]);

  const host = useMemo(
    () => ({
      isChoosingSource,
      goToSourceList: () => setIsChoosingSource(true),
      closeSourceList: () => setIsChoosingSource(false),
      reportOutcome: setFileOutcome,
    }),
    [isChoosingSource]
  );

  const hasImported = onboardingImport?.hasImported === true || outcome === 'imported';
  // Also next to a finished file import: the lists on the server aren't complete yet.
  const isStillSyncing = traktOutcome === 'syncing';
  const { dismissZipImport, zipImportUiState } = trakt;

  const handleLeave = useCallback(async () => {
    if (isLeaving) return;
    setIsLeaving(true);
    const isDone = hasImported || isStillSyncing;
    void trackOnboardingAccount({ action: isDone ? 'import_done' : 'import_skipped' });

    try {
      if (isDone && isNewAccount && user) {
        await raceWithTimeout(showImportedListsOnHome(user.uid, queryClient, { isStillSyncing }), {
          ms: HOME_LISTS_MAX_WAIT_MS,
        }).catch((error) =>
          console.warn('[OnboardingImport] Going on before Home has its rows:', error)
        );
      }
      if (zipImportUiState === 'completed' || zipImportUiState === 'failed') dismissZipImport();
      // The root layout opens Home or the questions.
      await finishOnboardingImport({ hasImported: isDone });
    } finally {
      setIsLeaving(false);
    }
  }, [
    dismissZipImport,
    finishOnboardingImport,
    hasImported,
    isLeaving,
    isNewAccount,
    isStillSyncing,
    queryClient,
    user,
    zipImportUiState,
  ]);

  return (
    <OnboardingImportHostContext.Provider value={host}>
      <ImdbImportFlowProvider>
        <TvTimeImportFlowProvider>
          <SimklImportFlowProvider>
            <ShowlyImportFlowProvider>
              <View style={styles.container}>
                {/* Measures the space above the bar, so the screens don't add its inset again. */}
                <SafeAreaProvider style={styles.content}>
                  {isAccountReady ? (
                    <Stack screenOptions={{ ...BASE_STACK_SCREEN_OPTIONS, headerShown: false }}>
                      <Stack.Screen name="index" />
                      <Stack.Screen name="progress" options={{ headerShown: true, title: '' }} />
                      <Stack.Screen name="trakt-zip" />
                    </Stack>
                  ) : (
                    <FullScreenLoading />
                  )}
                </SafeAreaProvider>

                {/* The app has to stay open while a file is importing. */}
                {outcome === 'running' ? null : (
                  <LeaveBar
                    label={
                      hasImported
                        ? t('onboardingImport.openApp')
                        : isStillSyncing
                          ? t('onboardingImport.continueSyncing')
                          : outcome === 'nothing'
                            ? t('onboardingImport.continueWithout')
                            : t('onboardingImport.later')
                    }
                    note={
                      hasImported
                        ? undefined
                        : isStillSyncing
                          ? t('onboardingImport.syncingNote')
                          : t('onboardingImport.laterNote', {
                              settings: t('tabs.profile'),
                              integrations: t('profile.tabs.integrations'),
                            })
                    }
                    isPrimary={hasImported || isStillSyncing}
                    isLoading={isLeaving}
                    onPress={handleLeave}
                  />
                )}
              </View>
            </ShowlyImportFlowProvider>
          </SimklImportFlowProvider>
        </TvTimeImportFlowProvider>
      </ImdbImportFlowProvider>
    </OnboardingImportHostContext.Provider>
  );
}

interface LeaveBarProps {
  label: string;
  note?: string;
  isPrimary: boolean;
  isLoading: boolean;
  onPress: () => void;
}

function LeaveBar({ label, note, isPrimary, isLoading, onPress }: LeaveBarProps) {
  const { accentColor } = useAccentColor();

  return (
    <SafeAreaView style={styles.bar} edges={['left', 'right', 'bottom']}>
      {note ? <Text style={styles.note}>{note}</Text> : null}
      <TouchableOpacity
        style={[styles.button, { backgroundColor: isPrimary ? accentColor : COLORS.surfaceLight }]}
        onPress={onPress}
        disabled={isLoading}
        activeOpacity={ACTIVE_OPACITY}
        accessibilityRole="button"
        testID="onboarding-import-leave"
      >
        {isLoading ? (
          <ActivityIndicator color={COLORS.white} />
        ) : (
          <Text style={styles.buttonText}>{label}</Text>
        )}
      </TouchableOpacity>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  content: {
    flex: 1,
  },
  bar: {
    gap: SPACING.s,
    paddingHorizontal: SPACING.l,
    paddingVertical: SPACING.m,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.surfaceLight,
    backgroundColor: COLORS.background,
  },
  note: {
    color: COLORS.textSecondary,
    fontSize: FONT_SIZE.s,
    fontFamily: FONT_FAMILY.regular,
    textAlign: 'center',
  },
  button: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    borderRadius: BORDER_RADIUS.m,
    paddingHorizontal: SPACING.m,
  },
  buttonText: {
    color: COLORS.white,
    fontSize: FONT_SIZE.m,
    fontFamily: FONT_FAMILY.bold,
    textAlign: 'center',
  },
});
