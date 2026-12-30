import type {
  AnalyticsLoginMethod,
  ImdbImportCompleteParams,
  ImdbImportFailureParams,
  OnboardingCompleteParams,
  OnboardingExitIntentDecisionParams,
  OnboardingExitIntentParams,
  OnboardingReengagementParams,
  PaywallWinbackDecisionParams,
  PaywallWinbackShownParams,
  PurchaseFailureParams,
  PurchaseSuccessParams,
  RestoreFailureParams,
  RestoreSuccessParams,
  TrackAddToListParams,
  TrackCreateListParams,
  TrackFilterPresetParams,
  TrackCreateReminderParams,
  TrackSaveRatingParams,
  TraktSyncCompleteParams,
  TraktSyncFailureParams,
  TrackAuthInteractionParams,
  TrackOnboardingAccountParams,
  TrackOnboardingStepViewParams,
  TrackPaywallInteractionParams,
  TrackComebackPaywallParams,
  TrackReverseTrialParams,
} from './analytics.shared';

export type {
  AnalyticsListKind,
  AnalyticsLoginMethod,
  AnalyticsMediaType,
  AnalyticsReminderTiming,
  AnalyticsTVFrequency,
  ImdbImportCompleteParams,
  ImdbImportFailureParams,
  OnboardingCompleteParams,
  OnboardingExitIntentDecisionParams,
  OnboardingExitIntentParams,
  OnboardingExitIntentScreen,
  OnboardingExitIntentVariant,
  OnboardingReengagementParams,
  PaywallWinbackDecisionParams,
  PaywallWinbackScreen,
  PaywallWinbackShownParams,
  PurchaseFailureParams,
  PurchaseSuccessParams,
  RestoreFailureParams,
  RestoreSuccessParams,
  TrackAddToListParams,
  TrackCreateListParams,
  TrackCreateReminderParams,
  TrackFilterPresetParams,
  AnalyticsFilterPresetScope,
  TrackSaveRatingParams,
  TraktSyncCompleteParams,
  TraktSyncFailureParams,
  AnalyticsAuthAction,
  AnalyticsAuthOption,
  PaywallInteractionAction,
  TrackAuthInteractionParams,
  TrackOnboardingAccountParams,
  TrackOnboardingStepViewParams,
  TrackPaywallInteractionParams,
  ReverseTrialAction,
  TrackComebackPaywallParams,
  TrackReverseTrialParams,
} from './analytics.shared';

export { getAnalyticsScreenName, getAuthErrorCode, normalizeListKind } from './analytics.shared';

export const initializeAnalytics = async (): Promise<void> => {};

export const trackScreen = async (_segments: readonly string[]): Promise<void> => {};

export const trackLogin = async (_method: AnalyticsLoginMethod): Promise<void> => {};

export const trackAddToList = async (_params: TrackAddToListParams): Promise<void> => {};

export const trackSaveRating = async (_params: TrackSaveRatingParams): Promise<void> => {};

export const trackCreateReminder = async (_params: TrackCreateReminderParams): Promise<void> => {};

export const trackCreateList = async (_params: TrackCreateListParams): Promise<void> => {};

export const trackFilterPresetSaved = async (_params: TrackFilterPresetParams): Promise<void> => {};

export const trackFilterPresetApplied = async (
  _params: TrackFilterPresetParams
): Promise<void> => {};

export const trackPremiumPaywallView = async (): Promise<void> => {};

export const trackSignOut = async (): Promise<void> => {};

export const trackPurchaseSuccess = async (_params: PurchaseSuccessParams): Promise<void> => {};

export const trackPurchaseFailure = async (_params: PurchaseFailureParams): Promise<void> => {};

export const trackRestoreSuccess = async (_params: RestoreSuccessParams): Promise<void> => {};

export const trackRestoreFailure = async (_params: RestoreFailureParams): Promise<void> => {};

export const trackOnboardingComplete = async (
  _params: OnboardingCompleteParams
): Promise<void> => {};

export const trackTraktConnect = async (): Promise<void> => {};

export const trackTraktSyncComplete = async (_params: TraktSyncCompleteParams): Promise<void> => {};

export const trackTraktSyncFailure = async (_params: TraktSyncFailureParams): Promise<void> => {};

export const trackImdbImportComplete = async (
  _params: ImdbImportCompleteParams
): Promise<void> => {};

export const trackImdbImportFailure = async (_params: ImdbImportFailureParams): Promise<void> => {};

export const trackOnboardingExitIntentShown = async (
  _params: OnboardingExitIntentParams
): Promise<void> => {};

export const trackOnboardingExitIntentDecision = async (
  _params: OnboardingExitIntentDecisionParams
): Promise<void> => {};

export const trackOnboardingReengagementScheduled = async (
  _params: OnboardingReengagementParams
): Promise<void> => {};

export const trackOnboardingReengagementTapped = async (
  _params: OnboardingReengagementParams
): Promise<void> => {};

export const trackPaywallWinbackShown = async (
  _params?: PaywallWinbackShownParams
): Promise<void> => {};

export const trackPaywallWinbackDecision = async (
  _params: PaywallWinbackDecisionParams
): Promise<void> => {};

export const trackAuthInteraction = async (
  _params: TrackAuthInteractionParams
): Promise<void> => {};

export const trackOnboardingStepView = async (
  _params: TrackOnboardingStepViewParams
): Promise<void> => {};

export const trackPaywallInteraction = async (
  _params: TrackPaywallInteractionParams
): Promise<void> => {};

export const trackReverseTrial = async (_params: TrackReverseTrialParams): Promise<void> => {};

export const trackComebackPaywall = async (
  _params: TrackComebackPaywallParams
): Promise<void> => {};

export const trackOnboardingAccount = async (
  _params: TrackOnboardingAccountParams
): Promise<void> => {};
