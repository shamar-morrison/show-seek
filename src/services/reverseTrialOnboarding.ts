import { isReverseTrialSwitchedOn } from '@/functions/src/shared/reverseTrial';
import { db } from '@/src/firebase/config';
import { fetchReverseTrialConfig } from '@/src/services/reverseTrialConfig';
import { doc, setDoc } from 'firebase/firestore';

/**
 * While the reverse trial is switched on, signed-in users skip the personalized onboarding
 * (and its hard paywall) and go straight into the app. While it's off, onboarding works as
 * it did before the reverse trial.
 */
export async function shouldSkipPersonalOnboarding(nowMs: number = Date.now()): Promise<boolean> {
  try {
    return isReverseTrialSwitchedOn(await fetchReverseTrialConfig(), nowMs);
  } catch {
    return false;
  }
}

/**
 * Record that this account is past onboarding, so switching the reverse trial off later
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
