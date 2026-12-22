import * as Notifications from 'expo-notifications';

/** One fixed ID, so there is never more than one "finish setup" reminder and it can be cancelled. */
export const ONBOARDING_REMINDER_NOTIFICATION_ID = 'onboarding-reengagement';

/** Safe to call at any time: on cold start, on returning to the app and when onboarding ends. */
export const cancelOnboardingReminder = async (): Promise<void> => {
  try {
    await Notifications.cancelScheduledNotificationAsync(ONBOARDING_REMINDER_NOTIFICATION_ID);
  } catch (error) {
    console.warn('[onboardingReminder] Could not cancel the reminder:', error);
  }
};
