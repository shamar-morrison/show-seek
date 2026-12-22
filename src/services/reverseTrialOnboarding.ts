import { isReverseTrialSwitchedOn } from '@/functions/src/shared/reverseTrial';
import { db } from '@/src/firebase/config';
import { fetchReverseTrialConfig } from '@/src/services/reverseTrialConfig';
import { doc, setDoc } from 'firebase/firestore';

/**
 * While the reverse trial is switched on, new accounts skip the hard paywall that otherwise
 * follows sign-in. The onboarding questions come before sign-in and don't depend on it.
 *
 * `hasCompletedPersonalOnboarding` on the user document (named when the questions and paywall
 * were one flow after sign-in) now means: past the paywall.
 */
export async function shouldSkipPersonalOnboarding(nowMs: number = Date.now()): Promise<boolean> {
  try {
    return isReverseTrialSwitchedOn(await fetchReverseTrialConfig(), nowMs);
  } catch {
    return false;
  }
}

/**
 * Record that this account is past the paywall, so switching the reverse trial off later
 * never sends someone who skipped it (possibly mid-trial) to the hard paywall.
 * Best effort: the next launch decides again if this fails.
 */
export async function markPersonalOnboardingSkipped(userId: string): Promise<void> {
  try {
    await setDoc(doc(db, 'users', userId), { hasCompletedPersonalOnboarding: true }, { merge: true });
  } catch (error) {
    console.warn('[reverseTrialOnboarding] Could not record skipped onboarding:', error);
  }
}
