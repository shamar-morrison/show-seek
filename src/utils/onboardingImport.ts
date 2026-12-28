import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * The app someone chose to import from on the first launch, kept on the phone because the
 * choice comes before sign-in (docs/onboarding.md).
 *
 *   sign-in   → chosen, but nobody has signed in yet.
 *   import    → signed in (`userId`), and the import screen is open.
 *   questions → a new account that didn't import anything, so it gets the questions after all.
 *
 * It is removed once the user goes on to Home.
 */

export const ONBOARDING_IMPORT_KEY = 'onboardingImport';

export const ONBOARDING_IMPORT_SOURCES = ['trakt', 'imdb', 'tvtime', 'simkl', 'showly'] as const;
export type OnboardingImportSource = (typeof ONBOARDING_IMPORT_SOURCES)[number];

/** App names are the same in every language. */
export const IMPORT_SOURCE_NAMES: Record<OnboardingImportSource, string> = {
  trakt: 'Trakt',
  imdb: 'IMDb',
  tvtime: 'TV Time',
  simkl: 'Simkl',
  showly: 'Showly',
};

export type OnboardingImportStage = 'sign-in' | 'import' | 'questions';

export interface OnboardingImport {
  source: OnboardingImportSource;
  stage: OnboardingImportStage;
  /** The account the import goes to, known once signed in. */
  userId?: string;
  /** The account was created for this import, so it hasn't answered the questions. */
  isNewAccount?: boolean;
  /** Something is in the library now, so the questions are no longer needed. */
  hasImported?: boolean;
}

// Changes run one at a time, so a slow write can't bring back a choice that was just cleared.
let queue: Promise<unknown> = Promise.resolve();
const enqueue = <T>(operation: () => Promise<T>): Promise<T> => {
  const result = queue.then(operation, operation);
  queue = result.catch(() => undefined);
  return result;
};

const isSource = (value: unknown): value is OnboardingImportSource =>
  ONBOARDING_IMPORT_SOURCES.includes(value as OnboardingImportSource);

const load = async (): Promise<OnboardingImport | null> => {
  try {
    const raw = await AsyncStorage.getItem(ONBOARDING_IMPORT_KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<OnboardingImport> | null) : null;
    if (
      !isSource(parsed?.source) ||
      !['sign-in', 'import', 'questions'].includes(parsed.stage ?? '')
    ) {
      return null;
    }
    return parsed as OnboardingImport;
  } catch (error) {
    console.warn('[onboardingImport] Could not read the chosen import:', error);
    return null;
  }
};

const store = (record: OnboardingImport): Promise<void> =>
  AsyncStorage.setItem(ONBOARDING_IMPORT_KEY, JSON.stringify(record));

export const readOnboardingImport = (): Promise<OnboardingImport | null> => enqueue(load);

/** Rejects when the phone can't store it. */
export const saveOnboardingImport = (record: OnboardingImport): Promise<void> =>
  enqueue(() => store(record));

/**
 * Give the choice to the account that signed in. Safe to repeat: the first claim decides
 * whether the account is new. Returns null when there is nothing for this account.
 */
export const claimOnboardingImport = (
  userId: string,
  { isNewAccount }: { isNewAccount: boolean }
): Promise<OnboardingImport | null> =>
  enqueue(async () => {
    const record = await load();
    if (!record) return null;
    if (record.userId) return record.userId === userId ? record : null;

    const claimed: OnboardingImport = { ...record, stage: 'import', userId, isNewAccount };
    try {
      await store(claimed);
      return claimed;
    } catch (error) {
      // Signing in must not fail over this. The next launch tries again.
      console.warn('[onboardingImport] Could not store the claim on the import:', error);
      return null;
    }
  });

const removeWhen = (shouldRemove: (record: OnboardingImport) => boolean): Promise<void> =>
  enqueue(async () => {
    const record = await load();
    if (!record || !shouldRemove(record)) return;
    try {
      await AsyncStorage.removeItem(ONBOARDING_IMPORT_KEY);
    } catch (error) {
      console.warn('[onboardingImport] Could not clear the chosen import:', error);
    }
  });

/** Drop a choice nobody signed in for (they went on without importing). */
export const discardUnclaimedOnboardingImport = (): Promise<void> =>
  removeWhen((record) => !record.userId);

/** Drop the choice of one account (it is done, or the account was deleted). */
export const clearOnboardingImport = (userId: string): Promise<void> =>
  removeWhen((record) => record.userId === userId);

/**
 * Where to go when the user leaves the import screen: the questions, for a new account with
 * nothing imported, or null for Home.
 */
export const leaveOnboardingImport = (record: OnboardingImport): OnboardingImport | null =>
  record.isNewAccount && !record.hasImported ? { ...record, stage: 'questions' } : null;
