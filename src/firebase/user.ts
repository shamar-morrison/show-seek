/**
 * User document management for Firestore
 */

import { db } from '@/src/firebase/config';
import { getCachedUserDocument, mergeUserDocumentCache } from '@/src/services/UserDocumentCache';
import { trackOnboardingAccount, trackReverseTrial } from '@/src/services/analytics';
import { shouldSkipPersonalOnboarding } from '@/src/services/reverseTrialOnboarding';
import { markNewAccountNeedsDeviceDefaults } from '@/src/utils/newAccountDeviceDefaults';
import { claimOnboardingDraft } from '@/src/utils/onboardingDraft';
import { claimOnboardingImport } from '@/src/utils/onboardingImport';
import { resolvePreferredDisplayName } from '@/src/utils/userUtils';
import { updateProfile, User } from 'firebase/auth';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';

export interface UserDocument {
  uid: string;
  displayName: string | null;
  email: string | null;
  photoURL: string | null;
  createdAt: any; // Firebase Timestamp
  hasCompletedPersonalOnboarding: boolean;
}

function normalizeEmail(email: string | null): string {
  return email ?? '';
}

function normalizeDisplayName(displayName: string | null, email: string): string {
  return resolvePreferredDisplayName(displayName, null, email) || 'User';
}

function normalizePhotoURL(photoURL: string | null): string | null {
  return photoURL ?? null;
}

const inFlightCreates = new Map<string, Promise<void>>();

/**
 * Create or update a user document in Firestore
 * Idempotent - safe to call on every sign-in. Signing in calls it from several places at once
 * (the sign-in screen, PremiumContext, the onboarding setup), which share one run.
 *
 * @param user - Firebase Auth User object
 */
export function createUserDocument(user: User): Promise<void> {
  if (!user || user.isAnonymous) {
    return Promise.resolve();
  }

  const current = inFlightCreates.get(user.uid);
  if (current) {
    return current;
  }

  const next = createOrUpdateUserDocument(user).finally(() => {
    inFlightCreates.delete(user.uid);
  });
  inFlightCreates.set(user.uid, next);
  return next;
}

async function createOrUpdateUserDocument(user: User): Promise<void> {
  const userRef = doc(db, 'users', user.uid);
  const normalizedEmail = normalizeEmail(user.email);
  const resolvedAuthDisplayName = resolvePreferredDisplayName(
    user.displayName,
    null,
    normalizedEmail
  );
  const normalizedDisplayName = normalizeDisplayName(user.displayName, normalizedEmail);
  const normalizedPhotoURL = normalizePhotoURL(user.photoURL);

  try {
    if (!user.displayName?.trim() && resolvedAuthDisplayName) {
      try {
        await updateProfile(user, { displayName: resolvedAuthDisplayName });
      } catch (error) {
        console.warn('Failed to backfill auth displayName:', error);
      }
    }

    const existingData = await getCachedUserDocument(user.uid, {
      callsite: 'createUserDocument',
    });

    if (existingData) {
      const existingUserData = existingData as Partial<UserDocument>;
      // Update only fields that might have changed (e.g., photoURL from Google)
      const updates: Partial<UserDocument> = {};

      // Update photoURL if it changed (e.g., user updated their Google profile pic)
      if (normalizedPhotoURL !== (existingUserData.photoURL ?? null)) {
        updates.photoURL = normalizedPhotoURL;
      }

      // Update displayName if it changed (or if it was missing)
      if (normalizedDisplayName !== existingUserData.displayName) {
        updates.displayName = normalizedDisplayName;
      }

      // Only write if there are updates
      if (Object.keys(updates).length > 0) {
        await setDoc(userRef, updates, { merge: true });
        mergeUserDocumentCache(user.uid, updates as Record<string, unknown>);
      }
    } else {
      // Create new document. A new account takes the onboarding answers given on this phone
      // before signing in (src/services/onboardingSetup.ts saves them). Claimed before the
      // document exists, so an existing document without a claim always means an older account.
      const answers = await claimOnboardingDraft(user.uid);
      // Or it was made to import from another app, chosen instead of the questions.
      const chosenImport = await claimOnboardingImport(user.uid, { isNewAccount: true });
      // While the reverse trial is switched on, new accounts skip the paywall after sign-in.
      const skipsPaywall = await shouldSkipPersonalOnboarding();
      const userData: UserDocument = {
        uid: user.uid,
        displayName: normalizedDisplayName,
        email: normalizedEmail,
        photoURL: normalizedPhotoURL,
        createdAt: serverTimestamp(),
        hasCompletedPersonalOnboarding: skipsPaywall,
      };

      await setDoc(userRef, userData);
      if (skipsPaywall) {
        // Created while the reverse trial is on: this account's 7 days start now.
        void trackReverseTrial({ action: 'started' });
      }
      if (answers || chosenImport) {
        void trackOnboardingAccount({ action: 'account_created' });
      }
      if (!answers) {
        // No answers to start from, so use the phone's region and language.
        await markNewAccountNeedsDeviceDefaults(user.uid);
      }
      mergeUserDocumentCache(user.uid, {
        uid: user.uid,
        displayName: normalizedDisplayName,
        email: normalizedEmail,
        photoURL: normalizedPhotoURL,
        // The written value is a serverTimestamp() placeholder; cache the local time as an
        // estimate so the reverse trial can be worked out before the next read.
        createdAt: new Date(),
        hasCompletedPersonalOnboarding: skipsPaywall,
      });
    }
  } catch (error) {
    console.warn('Failed to create/update user document:', error);
    // Non-critical - don't throw, user is still authenticated
  }
}
