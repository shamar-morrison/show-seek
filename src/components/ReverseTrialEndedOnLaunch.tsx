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
import { usePremium } from '@/src/context/PremiumContext';
import { useWhatsNew } from '@/src/hooks/useWhatsNew';
import { trackReverseTrial } from '@/src/services/analytics';
import { notePaywallShown, setReviewHold } from '@/src/services/comebackPaywallService';
import { modalLayoutStyles } from '@/src/styles/modalStyles';
import { reverseTrialEndedSeenKey } from '@/src/utils/reverseTrialStorageKeys';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

/**
 * Shown once per account when its reverse trial has ended and it hasn't subscribed: the
 * Premium locks are back, nothing was lost, and upgrading is one tap away. Rendered beside
 * the tab navigator like What's New, and waits for a later launch when What's New is
 * showing on this one so the two never stack.
 */
export function ReverseTrialEndedOnLaunch() {
  const { t } = useTranslation();
  const router = useRouter();
  const { accentColor } = useAccentColor();
  const { user } = useAuth();
  const { reverseTrial, isPaidPremium, isLoading } = usePremium();
  const { shouldShow: isWhatsNewShowing } = useWhatsNew();
  const [isVisible, setIsVisible] = useState(false);

  const userId = user && !user.isAnonymous ? user.uid : null;
  const shouldConsider =
    userId !== null &&
    !isLoading &&
    !isPaidPremium &&
    reverseTrial.hasEnded &&
    // null while What's New is still deciding; true when it shows this launch.
    isWhatsNewShowing === false;

  useEffect(() => {
    if (!shouldConsider || !userId) {
      return;
    }

    let isActive = true;
    void AsyncStorage.getItem(reverseTrialEndedSeenKey(userId))
      .then((seen) => {
        if (isActive && seen !== 'true') {
          setIsVisible(true);
          void trackReverseTrial({ action: 'ended_prompt_shown' });
          // Counts as a paywall: the comeback paywall and the rating request leave this launch.
          void notePaywallShown(userId);
          setReviewHold('shown');
        }
      })
      .catch(() => {
        // Not knowing whether it was seen, don't interrupt.
      });

    return () => {
      isActive = false;
    };
  }, [shouldConsider, userId]);

  // Paying (here or on another device) makes the prompt moot.
  useEffect(() => {
    if (isPaidPremium) {
      setIsVisible(false);
    }
  }, [isPaidPremium]);

  const dismiss = useCallback(() => {
    setIsVisible(false);
    if (userId) {
      void AsyncStorage.setItem(reverseTrialEndedSeenKey(userId), 'true').catch(() => {});
    }
  }, [userId]);

  const handleUpgrade = useCallback(() => {
    void trackReverseTrial({ action: 'ended_prompt_upgrade' });
    dismiss();
    router.push('/premium');
  }, [dismiss, router]);

  const handleNotNow = useCallback(() => {
    void trackReverseTrial({ action: 'ended_prompt_dismiss' });
    dismiss();
  }, [dismiss]);

  if (!isVisible) {
    return null;
  }

  return (
    <Modal visible transparent animationType="fade" onRequestClose={handleNotNow}>
      <View style={modalLayoutStyles.container}>
        <View style={modalLayoutStyles.backdrop} />

        <View style={modalLayoutStyles.card} testID="reverse-trial-ended">
          <Text style={styles.title}>{t('reverseTrial.endedTitle')}</Text>
          <Text style={styles.message}>{t('reverseTrial.endedMessage')}</Text>

          <Pressable
            style={({ pressed }) => [
              styles.primaryButton,
              { backgroundColor: accentColor },
              pressed && styles.pressed,
            ]}
            accessibilityRole="button"
            onPress={handleUpgrade}
            testID="reverse-trial-ended-upgrade"
          >
            <Text style={styles.primaryButtonText}>{t('reverseTrial.endedUpgrade')}</Text>
          </Pressable>

          <Pressable
            style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
            accessibilityRole="button"
            onPress={handleNotNow}
            testID="reverse-trial-ended-not-now"
          >
            <Text style={styles.secondaryButtonText}>{t('reverseTrial.endedNotNow')}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  title: {
    color: COLORS.text,
    fontSize: FONT_SIZE.l,
    fontFamily: FONT_FAMILY.bold,
    textAlign: 'center',
    marginBottom: SPACING.s,
  },
  message: {
    color: COLORS.textSecondary,
    fontSize: FONT_SIZE.m,
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: SPACING.l,
  },
  primaryButton: {
    borderRadius: BORDER_RADIUS.m,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: SPACING.m,
    marginBottom: SPACING.s,
  },
  primaryButtonText: {
    // Same as the paywall's subscribe button, readable on every accent color.
    color: COLORS.black,
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.m,
  },
  secondaryButton: {
    backgroundColor: COLORS.surfaceLight,
    borderRadius: BORDER_RADIUS.m,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: SPACING.m,
  },
  secondaryButtonText: {
    color: COLORS.textSecondary,
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.m,
  },
  pressed: {
    opacity: ACTIVE_OPACITY,
  },
});
