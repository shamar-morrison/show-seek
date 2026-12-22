import type { OnboardingSelections, OnboardingStepId } from '@/src/types/onboarding';
import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * The onboarding answers, kept on the phone because the questions come before sign-in.
 *
 *   in-progress → still answering; the app reopens at `stepId`.
 *   completed   → waiting for an account. A new account claims it (`claimedBy`) and the
 *                 answers are saved there (src/services/onboardingSetup.ts). Signing in to
 *                 an existing account discards it. Guests can't save, so it keeps waiting.
 *
 * There is one draft per device. A claimed draft belongs to that account only, so another
 * person signing in on the same phone never receives it.
 */

export const ONBOARDING_DRAFT_KEY = 'onboardingDraft';

export interface OnboardingDraft {
  status: 'in-progress' | 'completed';
  stepId: OnboardingStepId;
  selections: OnboardingSelections;
  selectedViaOther: boolean;
  /** The notification permission question was answered, so that step can be passed. */
  hasAnsweredNotifications: boolean;
  /** The user answered something beyond the defaults, so there is something personal to save. */
  hasPicks: boolean;
  /** The new account these answers belong to. */
  claimedBy?: string;
  /** How many times saving the answers to the account was started. */
  saveAttempts?: number;
}

// Changes run one at a time, so a slow write can't bring back a draft that was just cleared.
let queue: Promise<unknown> = Promise.resolve();
const enqueue = <T>(operation: () => Promise<T>): Promise<T> => {
  const result = queue.then(operation, operation);
  queue = result.catch(() => undefined);
  return result;
};

// The owner of a finished draft when the phone couldn't store the claim. Remembered until the
// app closes, so the answers still get saved and aren't taken for an existing account's.
let unstoredClaim: string | null = null;

const isObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object';

const load = async (): Promise<OnboardingDraft | null> => {
  try {
    const raw = await AsyncStorage.getItem(ONBOARDING_DRAFT_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (
      !isObject(parsed) ||
      (parsed.status !== 'in-progress' && parsed.status !== 'completed') ||
      typeof parsed.stepId !== 'string' ||
      !isObject(parsed.selections)
    ) {
      return null;
    }
    const draft = parsed as unknown as OnboardingDraft;
    return unstoredClaim && isWaitingForAccount(draft)
      ? { ...draft, claimedBy: unstoredClaim }
      : draft;
  } catch (error) {
    console.warn('[onboardingDraft] Could not read the saved answers:', error);
    return null;
  }
};

const store = (draft: OnboardingDraft): Promise<void> =>
  AsyncStorage.setItem(ONBOARDING_DRAFT_KEY, JSON.stringify(draft));

export const readOnboardingDraft = (): Promise<OnboardingDraft | null> => enqueue(load);

/** Rejects when the phone can't store it, so finishing onboarding never loses answers silently. */
export const saveOnboardingDraft = (draft: OnboardingDraft): Promise<void> =>
  enqueue(async () => {
    await store(draft);
    unstoredClaim = null;
  });

/** A finished draft nobody owns yet. */
export const isWaitingForAccount = (draft: OnboardingDraft | null): draft is OnboardingDraft =>
  draft?.status === 'completed' && !draft.claimedBy;

/**
 * Give the finished answers to a new account. Safe to repeat for the same account. Returns
 * null when there is nothing for it, including when the draft belongs to someone else.
 */
export const claimOnboardingDraft = (userId: string): Promise<OnboardingDraft | null> =>
  enqueue(async () => {
    const draft = await load();
    if (draft?.status !== 'completed') return null;
    if (draft.claimedBy) return draft.claimedBy === userId ? draft : null;

    const claimed = { ...draft, claimedBy: userId };
    try {
      await store(claimed);
    } catch (error) {
      console.warn('[onboardingDraft] Could not store the claim on the answers:', error);
      unstoredClaim = userId;
    }
    return claimed;
  });

/** Change a draft this account owns. Does nothing when it no longer does. */
export const updateClaimedOnboardingDraft = (
  userId: string,
  changes: Partial<Pick<OnboardingDraft, 'selections' | 'saveAttempts'>>
): Promise<void> =>
  enqueue(async () => {
    const draft = await load();
    if (draft?.claimedBy !== userId) return;
    const next = { ...draft, ...changes };
    if (renamedUsers.has(userId)) {
      // The save that hands these back may have started before the name was changed.
      next.selections = { ...next.selections, displayName: '' };
    }
    await store(next);
  });

// Accounts whose name was changed since the app opened. A save that is already running holds its
// own copy of the answers, so clearing the stored name alone doesn't reach it.
const renamedUsers = new Set<string>();

/** Whether the user chose another name since, so a running save must leave the name alone. */
export const isOnboardingNameForgotten = (userId: string): boolean => renamedUsers.has(userId);

/** The user chose another name since, so the onboarding one must not come back. */
export const forgetOnboardingName = (userId: string): Promise<void> => {
  renamedUsers.add(userId);
  return enqueue(async () => {
    const draft = await load();
    if (draft?.claimedBy !== userId || !draft.selections.displayName) return;
    await store({ ...draft, selections: { ...draft.selections, displayName: '' } });
  }).catch((error) => {
    console.warn('[onboardingDraft] Could not drop the onboarding name:', error);
  });
};

const removeWhen = (shouldRemove: (draft: OnboardingDraft) => boolean): Promise<void> =>
  enqueue(async () => {
    const draft = await load();
    if (!draft || !shouldRemove(draft)) return;
    try {
      await AsyncStorage.removeItem(ONBOARDING_DRAFT_KEY);
      unstoredClaim = null;
    } catch (error) {
      console.warn('[onboardingDraft] Could not clear the saved answers:', error);
    }
  });

/** Drop answers no account owns (signed in to an existing account, or chose to). */
export const discardUnclaimedOnboardingDraft = (): Promise<void> =>
  removeWhen((draft) => !draft.claimedBy);

/** Drop the answers of one account (saved, or the account was deleted). */
export const clearClaimedOnboardingDraft = (userId: string): Promise<void> =>
  removeWhen((draft) => draft.claimedBy === userId);
