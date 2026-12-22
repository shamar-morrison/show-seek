import { isSupportedLanguageCode } from '@/src/constants/supportedLanguages';
import { auth } from '@/src/firebase/config';
import { createUserDocument } from '@/src/firebase/user';
import { trackOnboardingAccount } from '@/src/services/analytics';
import { onboardingService } from '@/src/services/OnboardingService';
import { getCachedUserDocument } from '@/src/services/UserDocumentCache';
import type { OnboardingSelections } from '@/src/types/onboarding';
import { getStoredAccentColor } from '@/src/utils/accentColorStorage';
import { getStoredLanguage } from '@/src/utils/languageStorage';
import {
  clearClaimedOnboardingDraft,
  readOnboardingDraft,
  updateClaimedOnboardingDraft,
} from '@/src/utils/onboardingDraft';
import { seedHomeScreenListsCache } from '@/src/utils/preferencesCache';
import { getStoredRegion } from '@/src/utils/regionStorage';
import type { QueryClient } from '@tanstack/react-query';

/** After this many launches the leftover answers are dropped instead of tried again. */
export const MAX_ONBOARDING_SAVE_ATTEMPTS = 5;

/** The bar's share for the account being ready, and for all answers being dealt with. */
const ACCOUNT_READY_PROGRESS = 0.1;
const ANSWERS_DONE_PROGRESS = 0.95;

const inFlight = new Map<string, Promise<void>>();

/**
 * On a later attempt the user may already have changed these in Settings, so a setting the
 * account has by now stays as it is.
 */
const withoutSettingsAlreadySaved = (
  selections: OnboardingSelections,
  userDocument: Record<string, unknown>
): OnboardingSelections => {
  const preferences = (userDocument.preferences ?? {}) as Record<string, unknown>;
  return {
    ...selections,
    language: (userDocument.language ?? selections.language) as OnboardingSelections['language'],
    region: userDocument.region ? null : selections.region,
    accentColor: userDocument.accentColor ? null : selections.accentColor,
    homeScreenLists: preferences.homeScreenLists ? [] : selections.homeScreenLists,
    selectedGenreIds: preferences.favoriteMovieGenreIds ? [] : selections.selectedGenreIds,
    selectedTVGenreIds: preferences.favoriteTVGenreIds ? [] : selections.selectedTVGenreIds,
  };
};

/**
 * Region, language and accent color applied to the app as they were picked, and a guest may
 * have changed them in Settings since. What the phone uses now is the latest choice.
 */
const withCurrentDeviceSettings = async (
  selections: OnboardingSelections
): Promise<OnboardingSelections> => {
  const [region, language, accentColor] = await Promise.all([
    getStoredRegion(),
    getStoredLanguage(),
    getStoredAccentColor(),
  ]);
  return {
    ...selections,
    language: isSupportedLanguageCode(language) ? language : selections.language,
    region: selections.region && region,
    accentColor: selections.accentColor && accentColor,
  };
};

const save = async (
  userId: string,
  queryClient: QueryClient,
  onProgress?: (progress: number) => void
): Promise<void> => {
  const draft = await readOnboardingDraft();
  if (draft?.claimedBy !== userId) return;

  const previousAttempts = draft.saveAttempts ?? 0;
  if (previousAttempts >= MAX_ONBOARDING_SAVE_ATTEMPTS) {
    await clearClaimedOnboardingDraft(userId);
    return;
  }
  // Counted first, so an app closed halfway through counts as an attempt.
  // Not being able to count (phone storage full) is no reason not to save.
  await updateClaimedOnboardingDraft(userId, { saveAttempts: previousAttempts + 1 }).catch(
    (error) => console.warn('[onboardingSetup] Could not count the save attempt:', error)
  );

  const user = auth.currentUser;
  if (user?.uid !== userId) return;

  // The rules only let the answers into an existing user document.
  await createUserDocument(user);
  const isRetry = previousAttempts > 0;
  const userDocument = await getCachedUserDocument(userId, {
    forceRefresh: isRetry,
    callsite: 'onboardingSetup.save',
  });
  if (!userDocument) {
    throw new Error('The user document does not exist yet');
  }

  onProgress?.(ACCOUNT_READY_PROGRESS);

  const latest = await withCurrentDeviceSettings(draft.selections);
  const selections = isRetry ? withoutSettingsAlreadySaved(latest, userDocument) : latest;
  const leftover = await onboardingService.saveOnboarding(userId, selections, (share) =>
    onProgress?.(ACCOUNT_READY_PROGRESS + share * (ANSWERS_DONE_PROGRESS - ACCOUNT_READY_PROGRESS))
  );

  if (leftover) {
    await updateClaimedOnboardingDraft(userId, { selections: leftover });
  } else {
    await clearClaimedOnboardingDraft(userId);
  }
  void trackOnboardingAccount({ action: leftover ? 'answers_save_failed' : 'answers_saved' });

  if (auth.currentUser?.uid !== userId) return;
  seedHomeScreenListsCache(queryClient, userId, selections.homeScreenLists);
  // Home may have loaded the empty account already.
  await Promise.all(
    [
      ['preferences', userId],
      ['lists', userId],
      ['favoritePersons', userId],
    ].map((queryKey) => queryClient.invalidateQueries({ queryKey }))
  );
};

/**
 * Save the onboarding answers this account owns, if any. Never rejects: whatever could not be
 * saved stays on the phone for the next launch. Calls made meanwhile share the same save, and
 * only the one that started it hears about its progress (0 to 1).
 */
export function saveClaimedOnboardingAnswers(
  userId: string,
  queryClient: QueryClient,
  onProgress?: (progress: number) => void
): Promise<void> {
  const current = inFlight.get(userId);
  if (current) return current;

  const next = save(userId, queryClient, onProgress)
    .catch((error) => {
      console.warn('[onboardingSetup] Could not save the onboarding answers:', error);
      void trackOnboardingAccount({ action: 'answers_save_failed' });
    })
    .finally(() => {
      inFlight.delete(userId);
    });
  inFlight.set(userId, next);
  return next;
}

/** Try again to save answers an earlier launch couldn't. The first try has its own screen. */
export async function retryClaimedOnboardingAnswers(
  userId: string,
  queryClient: QueryClient
): Promise<void> {
  const draft = await readOnboardingDraft();
  if (draft?.claimedBy === userId && (draft.saveAttempts ?? 0) > 0 && !inFlight.has(userId)) {
    await saveClaimedOnboardingAnswers(userId, queryClient);
  }
}
