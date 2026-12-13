/** Device-storage keys the reverse trial keeps per account (cleared on account deletion). */

/** Copy of the account's creation time, for an offline cold start (PremiumContext). */
export const reverseTrialCreatedAtKey = (userId: string) => `reverseTrialCreatedAt_${userId}`;

/** The one-time "your free trial has ended" screen was dismissed. */
export const reverseTrialEndedSeenKey = (userId: string) => `reverseTrialEndedSeen_${userId}`;

/** A new account still needs the phone's region and language applied. */
export const newAccountDeviceDefaultsKey = (userId: string) => `newAccountDeviceDefaults_${userId}`;

export const getReverseTrialStorageKeys = (userId: string): string[] => [
  reverseTrialCreatedAtKey(userId),
  reverseTrialEndedSeenKey(userId),
  newAccountDeviceDefaultsKey(userId),
];
