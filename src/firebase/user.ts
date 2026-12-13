/**
 * User document management for Firestore
 */

import { db } from '@/src/firebase/config';
import { getCachedUserDocument, mergeUserDocumentCache } from '@/src/services/UserDocumentCache';
import { trackReverseTrial } from '@/src/services/analytics';
import { shouldSkipPersonalOnboarding } from '@/src/services/reverseTrialOnboarding';
import { markNewAccountNeedsDeviceDefaults } from '@/src/utils/newAccountDeviceDefaults';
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

/**
 * Create or update a user document in Firestore
 * Idempotent - safe to call on every sign-in
 *
 * @param user - Firebase Auth User object
 */
export async function createUserDocument(user: User): Promise<void> {
  if (!user || user.isAnonymous) {
    return;
  }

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
      // Create new document. While the reverse trial is switched on, new accounts skip the
      // personalized onboarding and start from the phone's region and language instead.
      const skipsOnboarding = await shouldSkipPersonalOnboarding();
      const userData: UserDocument = {
        uid: user.uid,
        displayName: normalizedDisplayName,
        email: normalizedEmail,
        photoURL: normalizedPhotoURL,
        createdAt: serverTimestamp(),
        hasCompletedPersonalOnboarding: skipsOnboarding,
      };

      await setDoc(userRef, userData);
      if (skipsOnboarding) {
        // Created while the reverse trial is on: this account's 7 days start now.
        void trackReverseTrial({ action: 'started' });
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
        hasCompletedPersonalOnboarding: skipsOnboarding,
      });
    }
  } catch (error) {
    console.warn('Failed to create/update user document:', error);
    // Non-critical - don't throw, user is still authenticated
  }
}
