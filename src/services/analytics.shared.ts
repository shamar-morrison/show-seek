const GROUP_SEGMENT_PATTERN = /^\(.+\)$/;

const DEFAULT_LIST_KINDS = [
  'watchlist',
  'currently-watching',
  'already-watched',
  'favorites',
  'dropped',
] as const;

export type AnalyticsLoginMethod = 'google' | 'email' | 'guest';
export type AnalyticsListKind = (typeof DEFAULT_LIST_KINDS)[number] | 'custom';
export type AnalyticsMediaType = 'movie' | 'tv' | 'episode' | 'season';
export type AnalyticsReminderTiming = 'on_release_day' | '1_day_before' | '1_week_before';
export type AnalyticsTVFrequency = 'every_episode' | 'season_premiere';

export interface TrackAddToListParams {
  listKind: AnalyticsListKind;
  mediaType: AnalyticsMediaType;
}

export interface TrackSaveRatingParams {
  id: string;
  mediaType: AnalyticsMediaType;
  rating: number;
  posterPath?: string | null;
  releaseDate?: string | null;
  title?: string;
  tvShowId?: number;
  seasonNumber?: number;
  episodeNumber?: number;
  episodeName?: string;
  tvShowName?: string;
}

export interface TrackCreateReminderParams {
  mediaType: Extract<AnalyticsMediaType, 'movie' | 'tv'>;
  reminderTiming: AnalyticsReminderTiming;
  tvFrequency?: AnalyticsTVFrequency;
}

export interface TrackCreateListParams {
  hasDescription: boolean;
}

export type AnalyticsFilterPresetScope = 'discover' | 'list';

export interface TrackFilterPresetParams {
  scope: AnalyticsFilterPresetScope;
}

export interface PurchaseSuccessParams {
  plan: 'monthly' | 'yearly' | 'weekly' | 'winback';
  productId: string;
  price: number;
  currency: string;
}

export interface PurchaseFailureParams {
  plan: 'monthly' | 'yearly' | 'weekly' | 'winback';
  productId?: string | null;
  reason: string;
  code?: string | null;
}

export interface RestoreSuccessParams {
  productId?: string | null;
  restoredPremium: boolean;
}

export interface RestoreFailureParams {
  reason: string;
  code?: string | null;
}

export interface OnboardingCompleteParams {
  language: string;
  region: string;
  favoriteMovieGenreCount: number;
  favoriteTVGenreCount: number;
  favoriteShowCount: number;
}

export interface TraktSyncCompleteParams {
  itemsSynced: number;
}

export interface TraktSyncFailureParams {
  category: string;
}

export interface ImdbImportCompleteParams {
  processedActions: number;
  processedEntities: number;
}

export interface ImdbImportFailureParams {
  errorCode: string;
}

export type OnboardingExitIntentScreen = 'onboarding' | 'personalized-onboarding';
export type OnboardingExitIntentVariant = 'a' | 'b' | 'c';

export interface OnboardingExitIntentParams {
  screen: OnboardingExitIntentScreen;
  variant: OnboardingExitIntentVariant;
}

export interface OnboardingExitIntentDecisionParams extends OnboardingExitIntentParams {
  decision: 'continue' | 'exit';
}

export interface OnboardingReengagementParams {
  stepIndex: number;
  stepId: string;
}

export type PaywallWinbackScreen = 'onboarding-paywall' | 'premium-paywall';

export interface PaywallWinbackShownParams {
  screen?: PaywallWinbackScreen | string;
  offerId?: string;
  price?: number;
  currency?: string;
}

export interface PaywallWinbackDecisionParams {
  decision: 'accept' | 'decline';
  screen?: PaywallWinbackScreen | string;
  offerId?: string;
  price?: number;
  currency?: string;
}

export type AnalyticsAuthOption = 'google' | 'guest' | 'email' | 'screen';
export type AnalyticsAuthAction = 'tap' | 'dismiss' | 'error';

export interface TrackAuthInteractionParams {
  option: AnalyticsAuthOption;
  action: AnalyticsAuthAction;
  /**
   * Machine-readable error code (e.g. Firebase `auth/network-request-failed`).
   * Only sent when `action` is 'error'. Never pass error messages or user data.
   */
  errorCode?: string;
}

const AUTH_ERROR_CODE_PATTERN = /^[A-Za-z0-9_\-/.]{1,64}$/;

/**
 * Extracts a safe, fixed-format error code from an auth error for analytics.
 * Only the `code` field is ever read; anything that does not look like a short
 * code (e.g. free text that could contain user data) collapses to 'unknown'.
 */
export const getAuthErrorCode = (error: unknown): string => {
  const code = (error as { code?: unknown } | null | undefined)?.code;
  return typeof code === 'string' && AUTH_ERROR_CODE_PATTERN.test(code) ? code : 'unknown';
};

export interface TrackOnboardingStepViewParams {
  stepIndex: number;
  stepId: string;
}

/**
 * What became of the pre-sign-in onboarding:
 *   existing_account → tapped "I already have an account" on the welcome screen.
 *   account_created  → finished the questions or chose an import, then created an account.
 *   answers_saved / answers_save_failed → saving the answers to that account.
 *   import_chosen    → picked an app to import from instead of the questions.
 *   import_done / import_skipped → left the import with, or without, something imported.
 */
export type OnboardingAccountAction =
  | 'existing_account'
  | 'account_created'
  | 'answers_saved'
  | 'answers_save_failed'
  | 'import_chosen'
  | 'import_done'
  | 'import_skipped';

export interface TrackOnboardingAccountParams {
  action: OnboardingAccountAction;
}

export type PaywallInteractionAction =
  | 'purchase_attempt'
  | 'purchase_error'
  | 'purchase_cancel'
  | 'purchase_success'
  | 'purchase_not_completed'
  | 'dismiss';

export interface TrackPaywallInteractionParams {
  action: PaywallInteractionAction;
}

/** Reverse trial milestones (see functions/src/shared/reverseTrial.ts). */
export type ReverseTrialAction =
  | 'started'
  | 'ended_prompt_shown'
  | 'ended_prompt_upgrade'
  | 'ended_prompt_dismiss'
  | 'purchased_during_trial'
  | 'purchased_after_trial';

export interface TrackReverseTrialParams {
  action: ReverseTrialAction;
}

/**
 * The paywall shown after days away (docs/comeback-paywall.md). `dismissed`: left without
 * paying, however it was closed.
 */
export type ComebackPaywallAction = 'shown' | 'dismissed' | 'purchased';

export interface TrackComebackPaywallParams {
  action: ComebackPaywallAction;
}

export const normalizeListKind = (listId: string): AnalyticsListKind => {
  return DEFAULT_LIST_KINDS.includes(listId as (typeof DEFAULT_LIST_KINDS)[number])
    ? (listId as (typeof DEFAULT_LIST_KINDS)[number])
    : 'custom';
};

export const getAnalyticsScreenName = (segments: readonly string[]): string | null => {
  const normalizedSegments = segments
    .map((segment) => segment.trim())
    .filter(Boolean)
    .filter((segment) => !GROUP_SEGMENT_PATTERN.test(segment));

  if (normalizedSegments.length === 1 && normalizedSegments[0] === 'index') {
    return 'index';
  }

  const visibleSegments = normalizedSegments.filter((segment) => segment !== 'index');
  return visibleSegments.length > 0 ? visibleSegments.join('/') : null;
};
