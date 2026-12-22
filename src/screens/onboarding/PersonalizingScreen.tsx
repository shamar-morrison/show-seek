import { BORDER_RADIUS, COLORS, FONT_FAMILY, FONT_SIZE, SPACING } from '@/src/constants/theme';
import React, { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

interface PersonalizingScreenProps {
  /** How much has really been done, from 0 to 1. */
  progress: number;
}

const PHRASES_KEYS = [
  'personalOnboarding.personalizing.curatingLists',
  'personalOnboarding.personalizing.personalizingRecommendations',
  'personalOnboarding.personalizing.settingUpCalendar',
  'personalOnboarding.personalizing.finetuning',
  'personalOnboarding.personalizing.almostThere',
];

/** How long the bar takes to move to a new value. */
export const PROGRESS_ANIMATION_MS = 400;

/** "Setting things up for you", while a new account's onboarding answers are saved. */
export default function PersonalizingScreen({ progress }: PersonalizingScreenProps) {
  const { t } = useTranslation();
  const progressWidth = useSharedValue(0);
  const percent = Math.round(Math.min(1, Math.max(0, progress)) * 100);
  const phraseKey = PHRASES_KEYS[Math.floor((percent / 100) * (PHRASES_KEYS.length - 1))];

  useEffect(() => {
    progressWidth.value = withTiming(percent, {
      duration: PROGRESS_ANIMATION_MS,
      easing: Easing.out(Easing.cubic),
    });
  }, [percent, progressWidth]);

  const progressAnimStyle = useAnimatedStyle(() => ({
    width: `${progressWidth.value}%`,
  }));

  return (
    <View style={styles.container}>
      <Animated.View entering={FadeIn.duration(300)} style={styles.content}>
        <Text style={styles.title}>{t('personalOnboarding.personalizing.title')}</Text>

        <View
          style={styles.progressContainer}
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={t('personalOnboarding.personalizing.title')}
          accessibilityValue={{ min: 0, max: 100, now: percent }}
        >
          <View style={styles.progressTrack}>
            <Animated.View style={[styles.progressFill, progressAnimStyle]} />
          </View>
        </View>

        <Animated.Text key={phraseKey} entering={FadeIn.duration(200)} style={styles.phrase}>
          {t(phraseKey)}
        </Animated.Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: SPACING.xl,
  },
  content: {
    width: '100%',
    alignItems: 'center',
    gap: SPACING.xl,
  },
  title: {
    fontSize: FONT_SIZE.xl,
    fontFamily: FONT_FAMILY.bold,
    color: COLORS.text,
    textAlign: 'center',
    letterSpacing: -0.5,
  },
  progressContainer: {
    width: '100%',
    maxWidth: 280,
  },
  progressTrack: {
    height: 6,
    backgroundColor: COLORS.surfaceLight,
    borderRadius: BORDER_RADIUS.round,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: COLORS.primary,
    borderRadius: BORDER_RADIUS.round,
  },
  phrase: {
    fontSize: FONT_SIZE.s,
    color: COLORS.textSecondary,
    textAlign: 'center',
    fontFamily: FONT_FAMILY.medium,
    minHeight: 20,
  },
});
