import i18n from '@/src/i18n';
import { trackOnboardingReengagementScheduled } from '@/src/services/analytics';
import { ONBOARDING_STEPS } from '@/src/types/onboarding';
import {
  cancelOnboardingReminder,
  ONBOARDING_REMINDER_NOTIFICATION_ID,
} from '@/src/utils/onboardingReminder';
import * as Notifications from 'expo-notifications';
import { useEffect, useRef } from 'react';
import { AppState, type AppStateStatus, Platform } from 'react-native';

/** 15 minutes, or 15 seconds in development for quick testing (mirrors ReminderService). */
const getReminderDelayMs = (): number => (__DEV__ ? 15 * 1000 : 15 * 60 * 1000);

/**
 * Remind someone who leaves the app during the onboarding questions to finish them. Leaving
 * schedules a local notification; coming back cancels it (a cold start does so in
 * app/_layout.tsx). Tapping it only has to open the app: the questions reopen where they were
 * left (src/utils/onboardingDraft.ts).
 *
 * Android 13+ shows it only once notifications are allowed, which one of the steps asks for.
 */
export function useOnboardingReengagement(currentStepIndex: number): void {
  const stepIndexRef = useRef(currentStepIndex);
  stepIndexRef.current = currentStepIndex;

  useEffect(() => {
    if (!AppState?.addEventListener) {
      return;
    }

    let appState: AppStateStatus = AppState.currentState ?? 'active';
    // Counts departures and returns, so scheduling stops if the user came back meanwhile.
    let generation = 0;

    const scheduleReminder = async (currentGeneration: number): Promise<void> => {
      const stepIndex = stepIndexRef.current;
      const stepId = ONBOARDING_STEPS[stepIndex]?.id ?? 'unknown';

      await cancelOnboardingReminder();
      if (currentGeneration !== generation) {
        return;
      }

      try {
        await Notifications.scheduleNotificationAsync({
          identifier: ONBOARDING_REMINDER_NOTIFICATION_ID,
          content: {
            title: i18n.t('personalOnboarding.reminderTitle'),
            body: i18n.t('personalOnboarding.reminderBody'),
            data: { type: 'onboarding_reengagement', stepIndex },
            sound: true,
            priority: Notifications.AndroidNotificationPriority.HIGH,
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: new Date(Date.now() + getReminderDelayMs()),
            ...(Platform.OS === 'android' ? { channelId: 'default' } : {}),
          },
        });
        if (currentGeneration !== generation) {
          // Back in the app while it was being scheduled. If they left again, the newer
          // departure owns the reminder.
          if (appState === 'active') {
            await cancelOnboardingReminder();
          }
          return;
        }
        void trackOnboardingReengagementScheduled({ stepIndex, stepId });
      } catch (error) {
        console.error('[useOnboardingReengagement] Could not schedule the reminder:', error);
      }
    };

    const subscription = AppState.addEventListener('change', (nextState) => {
      const wasActive = appState === 'active';
      const isActive = nextState === 'active';
      appState = nextState;
      if (wasActive === isActive) {
        return;
      }

      generation += 1;
      if (isActive) {
        void cancelOnboardingReminder();
      } else {
        void scheduleReminder(generation);
      }
    });

    return () => {
      generation += 1;
      subscription.remove();
    };
  }, []);
}
