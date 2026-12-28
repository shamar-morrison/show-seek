import { TraktLogo } from '@/src/components/icons/TraktLogo';
import { AppIcon } from '@/src/components/ui/AppIcon';
import {
  ACTIVE_OPACITY,
  BORDER_RADIUS,
  COLORS,
  FONT_FAMILY,
  FONT_SIZE,
  SPACING,
} from '@/src/constants/theme';
import {
  IMPORT_SOURCE_NAMES,
  ONBOARDING_IMPORT_SOURCES,
  type OnboardingImportSource,
} from '@/src/utils/onboardingImport';
import { ArrowLeft01Icon, ArrowRight01Icon } from '@hugeicons/core-free-icons';
import { Image } from 'expo-image';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const LOGO_SIZE = 40;

function SourceLogo({ source }: { source: OnboardingImportSource }) {
  switch (source) {
    case 'trakt':
      return <TraktLogo size={LOGO_SIZE} />;
    case 'imdb':
      return (
        <Image
          source={require('@/assets/images/imdb.png')}
          contentFit="contain"
          style={styles.logo}
        />
      );
    case 'tvtime':
      return (
        <Image
          source={require('@/assets/images/tvtime.png')}
          contentFit="cover"
          style={styles.logo}
        />
      );
    case 'simkl':
      return (
        <Image
          source={require('@/assets/images/simkl.png')}
          contentFit="cover"
          style={styles.logo}
        />
      );
    case 'showly':
      return (
        <Image
          source={require('@/assets/images/showly.png')}
          contentFit="cover"
          style={styles.logo}
        />
      );
  }
}

interface ImportSourceStepProps {
  onSelect: (source: OnboardingImportSource) => void;
  onBack?: () => void;
  /** Answer the questions instead. Left out once signed in, where the bottom bar offers it. */
  onStartFresh?: () => void;
}

/** "Coming from another app?": the apps a library can be imported from. */
export default function ImportSourceStep({
  onSelect,
  onBack,
  onStartFresh,
}: ImportSourceStepProps) {
  const { t } = useTranslation();

  return (
    <SafeAreaView style={styles.container}>
      {onBack ? (
        <TouchableOpacity
          style={styles.backButton}
          onPress={onBack}
          activeOpacity={ACTIVE_OPACITY}
          accessibilityRole="button"
          accessibilityLabel={t('personalOnboarding.back')}
        >
          <AppIcon icon={ArrowLeft01Icon} size={24} color={COLORS.white} />
        </TouchableOpacity>
      ) : null}

      <ScrollView contentContainerStyle={styles.scrollContent}>
        <Text style={styles.title}>{t('onboardingImport.title')}</Text>
        <Text style={styles.subtitle}>{t('onboardingImport.subtitle')}</Text>

        {ONBOARDING_IMPORT_SOURCES.map((source) => (
          <TouchableOpacity
            key={source}
            style={styles.source}
            onPress={() => onSelect(source)}
            activeOpacity={ACTIVE_OPACITY}
            accessibilityRole="button"
            testID={`onboarding-import-${source}`}
          >
            <SourceLogo source={source} />
            <View style={styles.sourceText}>
              <Text style={styles.sourceName}>{IMPORT_SOURCE_NAMES[source]}</Text>
              <Text style={styles.sourceHint}>{t(`onboardingImport.needs.${source}`)}</Text>
            </View>
            <AppIcon icon={ArrowRight01Icon} size={20} color={COLORS.textSecondary} />
          </TouchableOpacity>
        ))}
      </ScrollView>

      {onStartFresh ? (
        <View style={styles.footer}>
          <TouchableOpacity
            style={styles.freshButton}
            onPress={onStartFresh}
            activeOpacity={ACTIVE_OPACITY}
            accessibilityRole="button"
          >
            <Text style={styles.freshText}>{t('onboardingImport.startFresh')}</Text>
          </TouchableOpacity>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  backButton: {
    alignSelf: 'flex-start',
    minWidth: 48,
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: SPACING.l,
  },
  scrollContent: {
    padding: SPACING.l,
    gap: SPACING.s,
  },
  title: {
    color: COLORS.text,
    fontSize: FONT_SIZE.xxl,
    fontFamily: FONT_FAMILY.bold,
  },
  subtitle: {
    color: COLORS.textSecondary,
    fontSize: FONT_SIZE.m,
    fontFamily: FONT_FAMILY.regular,
    lineHeight: 22,
    marginBottom: SPACING.m,
  },
  source: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.m,
    padding: SPACING.m,
    borderRadius: BORDER_RADIUS.l,
    backgroundColor: COLORS.surface,
  },
  logo: {
    width: LOGO_SIZE,
    height: LOGO_SIZE,
    borderRadius: BORDER_RADIUS.s,
  },
  sourceText: {
    flex: 1,
    gap: 2,
  },
  sourceName: {
    color: COLORS.text,
    fontSize: FONT_SIZE.m,
    fontFamily: FONT_FAMILY.semiBold,
  },
  sourceHint: {
    color: COLORS.textSecondary,
    fontSize: FONT_SIZE.s,
    fontFamily: FONT_FAMILY.regular,
  },
  footer: {
    paddingHorizontal: SPACING.l,
    paddingVertical: SPACING.m,
  },
  freshButton: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    borderRadius: BORDER_RADIUS.m,
    backgroundColor: COLORS.surfaceLight,
    paddingHorizontal: SPACING.m,
  },
  freshText: {
    color: COLORS.text,
    fontSize: FONT_SIZE.m,
    fontFamily: FONT_FAMILY.bold,
    textAlign: 'center',
  },
});
