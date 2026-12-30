import { hasPaidPremium } from '@/functions/src/shared/reverseTrial';
import { db } from '@/src/firebase/config';
import { auditedGetDoc } from '@/src/services/firestoreReadAudit';
import {
  comebackPaywallKey,
  isComebackPaywallDue,
  parseComebackPaywallConfig,
  parseComebackPaywallRecord,
  recordAppLeft,
  recordAppOpened,
  recordPaywallShown,
  type ComebackPaywallRecord,
} from '@/src/utils/comebackPaywall';
import { reverseTrialEndedSeenKey } from '@/src/utils/reverseTrialStorageKeys';
import { raceWithTimeout } from '@/src/utils/timeout';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { doc } from 'firebase/firestore';

const READ_TIMEOUT_MS = 4000;

/** Testing aid: every launch shows it. `__DEV__` makes production and preview builds ignore it. */
const isForced = (): boolean =>
  __DEV__ && process.env.EXPO_PUBLIC_FORCE_COMEBACK_PAYWALL === 'true';

// ─── The device record ───────────────────────────────────────────────────────

// One change at a time, so opening, leaving and a paywall view never overwrite each other.
let queue: Promise<unknown> = Promise.resolve();

function changeRecord<T>(
  userId: string,
  change: (record: ComebackPaywallRecord) => { record: ComebackPaywallRecord; result: T }
): Promise<T> {
  const run = queue.then(async () => {
    const key = comebackPaywallKey(userId);
    const { record, result } = change(parseComebackPaywallRecord(await AsyncStorage.getItem(key)));
    await AsyncStorage.setItem(key, JSON.stringify(record));
    return result;
  });
  queue = run.catch(() => undefined);
  return run;
}

const warn = (error: unknown) => console.warn('[comebackPaywall] Device storage failed:', error);

// Accounts opened since the app process started; the first time is a launch.
const launchedUserIds = new Set<string>();

/** Call when the app comes to the front. True when this visit may owe a paywall. */
export async function noteAppOpened(userId: string): Promise<boolean> {
  const isLaunch = !launchedUserIds.has(userId);
  launchedUserIds.add(userId);
  try {
    return await changeRecord(userId, (current) => {
      const { record, isNewVisit } = recordAppOpened(current, Date.now(), isLaunch);
      return { record, result: isNewVisit && (record.owedAbsenceMs > 0 || isForced()) };
    });
  } catch (error) {
    warn(error);
    return false;
  }
}

export async function noteAppLeft(userId: string): Promise<void> {
  await changeRecord(userId, (current) => ({
    record: recordAppLeft(current, Date.now()),
    result: undefined,
  })).catch(warn);
}

/** Any paywall was put on screen: the next automatic one waits its days from here. */
export async function notePaywallShown(userId: string): Promise<void> {
  await changeRecord(userId, (current) => ({
    record: recordPaywallShown(current, Date.now()),
    result: undefined,
  })).catch(warn);
}

/** This absence earns no paywall, so a later visit doesn't owe one for it. */
export async function dropOwedPaywall(userId: string): Promise<void> {
  await changeRecord(userId, (current) => ({
    record: { ...current, owedAbsenceMs: 0 },
    result: undefined,
  })).catch(warn);
}

// ─── The decision ────────────────────────────────────────────────────────────

/** `hold`: can't tell or not now, so the next visit decides. `drop`: not for this absence. */
export type ComebackPaywallDecision = 'show' | 'hold' | 'drop';

/**
 * Whether to show the paywall to an account the app sees as free. Reads the settings and the
 * account's status from the server: a failed check can make a subscriber look free, so
 * anything short of a confirmed answer holds.
 */
export async function decideComebackPaywall(
  userId: string,
  { hasTrialEnded }: { hasTrialEnded: boolean }
): Promise<ComebackPaywallDecision> {
  if (isForced()) {
    return 'show';
  }

  try {
    const [configSnapshot, userSnapshot] = await raceWithTimeout(
      Promise.all([
        auditedGetDoc(doc(db, 'config', 'comebackPaywall'), {
          path: 'config/comebackPaywall',
          queryKey: 'comebackPaywallConfig',
          callsite: 'comebackPaywallService.decideComebackPaywall',
        }),
        auditedGetDoc(doc(db, 'users', userId), {
          path: `users/${userId}`,
          queryKey: 'premium-status',
          callsite: 'comebackPaywallService.decideComebackPaywall',
        }),
      ]),
      { ms: READ_TIMEOUT_MS, message: 'Comeback paywall check timed out' }
    );

    if (configSnapshot.metadata.fromCache || userSnapshot.metadata.fromCache) {
      return 'hold';
    }
    const config = parseComebackPaywallConfig(
      configSnapshot.exists() ? configSnapshot.data() : undefined
    );
    if (!config.isEnabled || hasPaidPremium(userSnapshot.data())) {
      return 'drop';
    }

    // The one-time "your free trial has ended" screen goes first, and counts as a paywall.
    if (hasTrialEnded && (await AsyncStorage.getItem(reverseTrialEndedSeenKey(userId))) !== 'true') {
      return 'hold';
    }

    // Read last, and after any change still being saved, to see a paywall shown meanwhile.
    await queue;
    const record = parseComebackPaywallRecord(
      await AsyncStorage.getItem(comebackPaywallKey(userId))
    );
    return isComebackPaywallDue(record, config, Date.now()) ? 'show' : 'drop';
  } catch (error) {
    console.warn('[comebackPaywall] Could not check; leaving it for the next visit.', error);
    return 'hold';
  }
}

// ─── The rating request ──────────────────────────────────────────────────────

let reviewHold: 'deciding' | 'shown' | null = null;

/**
 * Keeps the store rating request away while a paywall is being decided, and for the rest of
 * the launch once one was shown.
 */
export function setReviewHold(next: 'deciding' | 'shown' | null): void {
  if (reviewHold !== 'shown') {
    reviewHold = next;
  }
}

export const isReviewHeld = (): boolean => reviewHold !== null;

/** Tests only: start as a freshly launched app. */
export function __resetComebackPaywallForTests(): void {
  launchedUserIds.clear();
  reviewHold = null;
  queue = Promise.resolve();
}
