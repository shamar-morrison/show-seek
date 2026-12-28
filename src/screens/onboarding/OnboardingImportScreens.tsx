import { AppIcon } from '@/src/components/ui/AppIcon';
import { ACTIVE_OPACITY, COLORS, SPACING } from '@/src/constants/theme';
import { useAuth } from '@/src/context/auth';
import { useOnboardingImportHost } from '@/src/context/OnboardingImportHostContext';
import ImdbImportProgressScreen from '@/src/screens/ImdbImportProgressScreen';
import ImdbImportScreen from '@/src/screens/ImdbImportScreen';
import ShowlyImportProgressScreen from '@/src/screens/ShowlyImportProgressScreen';
import ShowlyImportScreen from '@/src/screens/ShowlyImportScreen';
import SimklImportProgressScreen from '@/src/screens/SimklImportProgressScreen';
import SimklImportScreen from '@/src/screens/SimklImportScreen';
import TraktSettingsScreen from '@/src/screens/TraktSettingsScreen';
import TvTimeImportProgressScreen from '@/src/screens/TvTimeImportProgressScreen';
import TvTimeImportScreen from '@/src/screens/TvTimeImportScreen';
import type { OnboardingImportSource } from '@/src/utils/onboardingImport';
import { ArrowLeft01Icon } from '@hugeicons/core-free-icons';
import { Stack, useFocusEffect } from 'expo-router';
import React, { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { BackHandler, StyleSheet, TouchableOpacity } from 'react-native';
import ImportSourceStep from './ImportSourceStep';

type FileSource = Exclude<OnboardingImportSource, 'trakt'>;

/** Trakt is missing on purpose: it has its own header, and shows its progress on one screen. */
const FILE_IMPORTS: Record<
  FileSource,
  { titleKey: string; Select: React.ComponentType; Progress: React.ComponentType }
> = {
  imdb: {
    titleKey: 'profile.importFromImdb',
    Select: ImdbImportScreen,
    Progress: ImdbImportProgressScreen,
  },
  tvtime: {
    titleKey: 'profile.importFromTvTime',
    Select: TvTimeImportScreen,
    Progress: TvTimeImportProgressScreen,
  },
  simkl: {
    titleKey: 'profile.importFromSimkl',
    Select: SimklImportScreen,
    Progress: SimklImportProgressScreen,
  },
  showly: {
    titleKey: 'profile.importFromShowly',
    Select: ShowlyImportScreen,
    Progress: ShowlyImportProgressScreen,
  },
};

/** The import screen of the chosen app, or the list of apps after going back from it. */
export function OnboardingImportSelectScreen() {
  const { t } = useTranslation();
  const { onboardingImport, chooseOnboardingImport } = useAuth();
  const host = useOnboardingImportHost();
  const isChoosingSource = host?.isChoosingSource ?? false;
  const goToSourceList = host?.goToSourceList;
  const source = onboardingImport?.source;

  // Going back from here would leave the app.
  useFocusEffect(
    useCallback(() => {
      if (isChoosingSource) return;
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        goToSourceList?.();
        return true;
      });
      return () => subscription.remove();
    }, [goToSourceList, isChoosingSource])
  );

  const handleSelect = useCallback(
    async (nextSource: OnboardingImportSource) => {
      await chooseOnboardingImport(nextSource);
      host?.closeSourceList();
    },
    [chooseOnboardingImport, host]
  );

  // Cleared a moment before the root layout opens Home.
  if (!source) return null;

  if (isChoosingSource) {
    return (
      <>
        <Stack.Screen options={{ headerShown: false }} />
        <ImportSourceStep onSelect={handleSelect} />
      </>
    );
  }

  if (source === 'trakt') {
    return (
      <>
        <Stack.Screen options={{ headerShown: false }} />
        <TraktSettingsScreen />
      </>
    );
  }

  const { titleKey, Select } = FILE_IMPORTS[source];
  return (
    <>
      <Stack.Screen
        options={{
          headerShown: true,
          title: t(titleKey),
          headerLeft: () => (
            <TouchableOpacity
              style={styles.backButton}
              onPress={goToSourceList}
              activeOpacity={ACTIVE_OPACITY}
              accessibilityRole="button"
              accessibilityLabel={t('personalOnboarding.back')}
            >
              <AppIcon icon={ArrowLeft01Icon} size={24} color={COLORS.white} />
            </TouchableOpacity>
          ),
        }}
      />
      <Select />
    </>
  );
}

export function OnboardingImportProgressScreen() {
  const { onboardingImport } = useAuth();
  const source = onboardingImport?.source;
  if (!source || source === 'trakt') return null;

  const { Progress } = FILE_IMPORTS[source];
  return <Progress />;
}

const styles = StyleSheet.create({
  backButton: {
    paddingRight: SPACING.m,
    paddingVertical: SPACING.s,
  },
});
