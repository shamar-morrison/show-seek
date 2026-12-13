import {
  REVERSE_TRIAL_CONFIG_PATH,
  REVERSE_TRIAL_DEFAULT_CONFIG,
  getReverseTrialState,
  hasPaidPremium,
  parseReverseTrialConfig,
  type ReverseTrialConfig,
} from './shared/reverseTrial';

/** How long one instance reuses the switch before reading it again. */
const CONFIG_CACHE_MS = 60 * 1000;

/**
 * Import chunks are still accepted this long after a reverse trial ends, so an import
 * running when the 7 days run out can finish. (The IMDb import has no session id to tie
 * this to, so it is a short window instead.)
 */
export const REVERSE_TRIAL_IMPORT_GRACE_MS = 60 * 60 * 1000;

let cachedConfig: { config: ReverseTrialConfig; fetchedAt: number } | null = null;

/**
 * The reverse trial switch (`config/reverseTrial`).
 *
 * When it can't be read: the last value this instance saw, closed at the time it was read
 * (it may have been switched off since). Trials of accounts created before then keep
 * working; no account created after it gets one until a read succeeds. With nothing seen,
 * switched off. Either way a failed read never hands out a new trial.
 */
export async function loadReverseTrialConfig(
  db: FirebaseFirestore.Firestore,
  nowMs: number = Date.now()
): Promise<ReverseTrialConfig> {
  if (cachedConfig && nowMs - cachedConfig.fetchedAt < CONFIG_CACHE_MS) {
    return cachedConfig.config;
  }

  try {
    const [collectionId, docId] = REVERSE_TRIAL_CONFIG_PATH;
    const snapshot = await db.collection(collectionId).doc(docId).get();
    const config = parseReverseTrialConfig(snapshot.exists ? snapshot.data() : undefined);
    cachedConfig = { config, fetchedAt: nowMs };
    return config;
  } catch (error) {
    console.warn('[reverseTrial] Could not read config/reverseTrial; using the last value.', error);
    if (!cachedConfig) {
      return REVERSE_TRIAL_DEFAULT_CONFIG;
    }
    const { config, fetchedAt } = cachedConfig;
    return {
      enabledFrom: config.enabledFrom,
      disabledFrom:
        config.disabledFrom === null ? fetchedAt : Math.min(config.disabledFrom, fetchedAt),
    };
  }
}

/**
 * Premium features are unlocked for this user document: a paid subscription or an active
 * reverse trial. `graceMs` keeps a trial counting that long after it ended.
 */
export async function userHasPremiumAccess(
  db: FirebaseFirestore.Firestore,
  userData: unknown,
  options: { graceMs?: number; nowMs?: number } = {}
): Promise<boolean> {
  if (hasPaidPremium(userData)) {
    return true;
  }

  const createdAt =
    userData && typeof userData === 'object'
      ? (userData as { createdAt?: unknown }).createdAt
      : undefined;
  if (createdAt === undefined || createdAt === null) {
    return false;
  }

  const nowMs = options.nowMs ?? Date.now();
  const config = await loadReverseTrialConfig(db, nowMs);
  const trial = getReverseTrialState({ createdAt, config, nowMs });
  if (trial.isActive) {
    return true;
  }

  const graceMs = options.graceMs ?? 0;
  return graceMs > 0 && trial.hasEnded && trial.endsAt !== null && nowMs < trial.endsAt + graceMs;
}

/** Test-only: forget the cached switch. */
export function __resetReverseTrialAccessCacheForTests(): void {
  cachedConfig = null;
}
