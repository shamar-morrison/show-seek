import {
  REVERSE_TRIAL_CONFIG_PATH,
  REVERSE_TRIAL_DEFAULT_CONFIG,
  parseReverseTrialConfig,
  type ReverseTrialConfig,
} from '@/functions/src/shared/reverseTrial';
import { db } from '@/src/firebase/config';
import { auditedGetDoc } from '@/src/services/firestoreReadAudit';
import { raceWithTimeout } from '@/src/utils/timeout';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { doc } from 'firebase/firestore';

/** Last switch seen, so the app decides the same way offline. */
const LAST_CONFIG_STORAGE_KEY = 'reverseTrial:lastConfig';

let inFlightFetch: Promise<ReverseTrialConfig> | null = null;
let lastFetched: ReverseTrialConfig | null = null;

const parseStored = (stored: string | null): ReverseTrialConfig | null => {
  if (stored === null) {
    return null;
  }
  try {
    return parseReverseTrialConfig(JSON.parse(stored));
  } catch {
    return null;
  }
};

/** The last switch seen on this device, or null when it was never read here. */
export async function readLastReverseTrialConfig(): Promise<ReverseTrialConfig | null> {
  try {
    return parseStored(await AsyncStorage.getItem(LAST_CONFIG_STORAGE_KEY));
  } catch {
    return null;
  }
}

async function fetchFromFirestore(): Promise<ReverseTrialConfig> {
  try {
    const snapshot = await raceWithTimeout(
      auditedGetDoc(doc(db, ...REVERSE_TRIAL_CONFIG_PATH), {
        path: REVERSE_TRIAL_CONFIG_PATH.join('/'),
        queryKey: 'reverseTrialConfig',
        callsite: 'reverseTrialConfig.fetchReverseTrialConfig',
      }),
      { ms: 8000, message: 'Reverse trial config read timed out' }
    );
    const config = parseReverseTrialConfig(snapshot.exists() ? snapshot.data() : undefined);
    lastFetched = config;

    try {
      await AsyncStorage.setItem(LAST_CONFIG_STORAGE_KEY, JSON.stringify(config));
    } catch {
      // Remembering it is best effort.
    }
    return config;
  } catch (error) {
    console.warn('[reverseTrialConfig] Could not read the switch; using the last one seen.', error);
    return (await readLastReverseTrialConfig()) ?? REVERSE_TRIAL_DEFAULT_CONFIG;
  }
}

/**
 * The reverse trial switch from Firestore, or the last one seen when it can't be read.
 * Switched off when neither is known, so a failed read never hands out free Premium.
 * Read once per app launch; concurrent callers share the same read.
 */
export function fetchReverseTrialConfig(options?: { force?: boolean }): Promise<ReverseTrialConfig> {
  if (!options?.force && lastFetched) {
    return Promise.resolve(lastFetched);
  }
  if (!inFlightFetch) {
    inFlightFetch = fetchFromFirestore().finally(() => {
      inFlightFetch = null;
    });
  }
  return inFlightFetch;
}

/** Test-only: forget the value read this launch. */
export function __resetReverseTrialConfigForTests(): void {
  inFlightFetch = null;
  lastFetched = null;
}
