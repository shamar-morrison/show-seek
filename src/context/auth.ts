import { auth, db } from '@/src/firebase/config';
import { signOutGoogle } from '@/src/firebase/auth';
import { READ_OPTIMIZATION_FLAGS } from '@/src/config/readOptimization';
import { markCurrentWhatsNewSeen } from '@/src/services/whatsNewService';
import {
  markPersonalOnboardingSkipped,
  shouldSkipPersonalOnboarding,
} from '@/src/services/reverseTrialOnboarding';
import {
  getPersonalOnboardingCacheKey,
  persistPersonalOnboardingCache,
} from '@/src/utils/personalOnboardingCache';
import {
  claimOnboardingDraft,
  discardUnclaimedOnboardingDraft,
  isWaitingForAccount,
  readOnboardingDraft,
} from '@/src/utils/onboardingDraft';
import createContextHook from '@nkzw/create-context-hook';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  User,
  signOut as firebaseSignOut,
  onAuthStateChanged,
  updateCurrentUser,
} from 'firebase/auth';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { useCallback, useEffect, useRef, useState } from 'react';

/** The onboarding answers of a new account that haven't been saved to it yet. */
async function ownsUnsavedOnboardingAnswers(userId: string): Promise<boolean> {
  const draft = await readOnboardingDraft();
  // After a first attempt they are saved in the background (useOnboardingAnswersRetry).
  return draft?.claimedBy === userId && !draft.saveAttempts;
}

export const [AuthProvider, useAuth] = createContextHook(() => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [hasCompletedOnboarding, setHasCompletedOnboarding] = useState<boolean | null>(null);
  // Tri-state: null = unresolved (loading/timeout), true = completed, false = not completed.
  // Mirrors PremiumContext's cachedPremiumStatus pattern.
  // The router must only redirect to the account setup (paywall) on explicit `false`, never on
  // `null`. The onboarding questions themselves come before sign-in (hasCompletedOnboarding).
  const [hasCompletedPersonalOnboarding, setHasCompletedPersonalOnboarding] = useState<
    boolean | null
  >(null);
  // A new account whose onboarding answers still have to be saved, behind the setup screen.
  const [needsOnboardingSetup, setNeedsOnboardingSetup] = useState(false);
  const signOutInFlight = useRef<Promise<void> | null>(null);

  // updateProfile changes the existing User object in place, so anything memoized on `user`
  // (including everything the React Compiler memoizes) would keep showing the old name and
  // photo. Replacing it with a copy gives consumers a new object to react to.
  const refreshProfile = useCallback(async () => {
    const currentUser = auth.currentUser;
    if (!currentUser) return;

    try {
      await updateCurrentUser(auth, currentUser);
    } catch (error) {
      // The profile itself is already saved. Only saving it for the next app start can have failed.
      console.warn('[Auth] Failed to refresh the current user:', error);
    } finally {
      setUser(auth.currentUser);
    }
  }, []);

  const persistUserId = (userId: string) => {
    AsyncStorage.setItem('userId', userId).catch((error) => {
      console.error('Error persisting userId', error);
    });
  };

  const clearPersistedUserId = () => {
    AsyncStorage.removeItem('userId').catch((error) => {
      console.error('Error clearing persisted userId', error);
    });
  };

  const persistPersonalOnboardingState = (userId: string, value: boolean) => {
    persistPersonalOnboardingCache(userId, value).catch((error) => {
      console.error('Error persisting personal onboarding state', error);
    });
  };

  const resetSession = () => {
    clearPersistedUserId();
    setUser(null);
    setHasCompletedPersonalOnboarding(null);
    setNeedsOnboardingSetup(false);
    setLoading(false);
  };

  // Check onboarding status
  useEffect(() => {
    let isMounted = true;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    const checkOnboarding = async () => {
      const timeoutPromise = new Promise<never>((_, reject) => {
        timeoutId = setTimeout(() => {
          reject(new Error('Onboarding status check timed out'));
        }, READ_OPTIMIZATION_FLAGS.initTimeoutMs);
      });

      try {
        const value = (await Promise.race([
          AsyncStorage.getItem('hasCompletedOnboarding'),
          timeoutPromise,
        ])) as string | null;

        if (!isMounted) return;
        setHasCompletedOnboarding(value === 'true');
      } catch (e) {
        console.error('[Auth] Onboarding check failed, defaulting to false:', e);
        if (isMounted) {
          setHasCompletedOnboarding(false);
        }
      } finally {
        if (timeoutId) {
          clearTimeout(timeoutId);
          timeoutId = null;
        }
      }
    };

    void checkOnboarding();

    return () => {
      isMounted = false;
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
    };
  }, []);

  // Hydrate persisted userId for diagnostics/metadata only.
  // Firebase auth state listener remains the source of truth for `user`.
  useEffect(() => {
    const hydratePersistedUserId = async () => {
      try {
        await AsyncStorage.getItem('userId');
      } catch (error) {
        console.error('Error reading persisted userId', error);
      }
    };

    hydratePersistedUserId();
  }, []);

  // Monitor auth state
  useEffect(() => {
    let isMounted = true;

    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (!currentUser) {
        resetSession();
        return;
      }

      persistUserId(currentUser.uid);
      setUser(currentUser);

      setNeedsOnboardingSetup(false);

      if (currentUser.isAnonymous) {
        // Guests can't save anything; the onboarding answers keep waiting for an account.
        setHasCompletedPersonalOnboarding(true);
        setLoading(false);
        return;
      }

      // Mirror PremiumContext's null-on-unresolved pattern.
      // null = "not yet determined" — prevents the router from acting on a stale default.
      // Only set false when Firestore has been successfully read and explicitly returned false.
      setHasCompletedPersonalOnboarding(null);
      setLoading(true);

      const uid = currentUser.uid;
      const isCurrentSession = () => isMounted && auth.currentUser?.uid === uid;
      const personalOnboardingCacheKey = getPersonalOnboardingCacheKey(uid);
      let hasCachedPersonalOnboarding = false;

      // Finished onboarding answers go to a new account and not to an existing one. Until the
      // user document tells which this is, keep loading instead of opening an empty Home.
      const mustResolveAnswers =
        isWaitingForAccount(await readOnboardingDraft()) ||
        (await ownsUnsavedOnboardingAnswers(uid));

      try {
        const cachedValue = await AsyncStorage.getItem(personalOnboardingCacheKey);
        if (cachedValue !== null && isCurrentSession()) {
          hasCachedPersonalOnboarding = true;
          // A cached "not completed" still skips onboarding while the reverse trial is on.
          const cachedCompleted =
            cachedValue === 'true' || (await shouldSkipPersonalOnboarding());
          if (isCurrentSession()) {
            setHasCompletedPersonalOnboarding(cachedCompleted);
            if (!mustResolveAnswers) {
              setLoading(false);
            }
          }
        }
      } catch (error) {
        console.error('Error reading personal onboarding cache', error);
      }

      // Check personal onboarding status from Firestore (with one retry on timeout).
      // Mirrors PremiumContext's null-on-miss/timeout pattern to prevent defaulting to false
      // and incorrectly routing existing users through onboarding.
      // NOTE: initTimeoutMs is currently 3s — tight on cold start over slow networks.
      // Consider increasing separately if timeouts remain frequent.
      const fetchWithTimeout = () => {
        let tid: ReturnType<typeof setTimeout> | null = null;
        const tp = new Promise<never>((_, reject) => {
          tid = setTimeout(() => {
            reject(new Error('Personal onboarding check timed out'));
          }, READ_OPTIMIZATION_FLAGS.initTimeoutMs);
        });
        return Promise.race([getDoc(doc(db, 'users', uid)), tp]).finally(() => {
          if (tid) clearTimeout(tid);
        });
      };

      try {
        let userDoc: Awaited<ReturnType<typeof fetchWithTimeout>>;
        try {
          userDoc = await fetchWithTimeout();
        } catch {
          // Retry once — initTimeoutMs (3s) may be too tight on cold start.
          userDoc = await fetchWithTimeout();
        }
        if (!isCurrentSession()) {
          return;
        }
        const userData = userDoc.data() as Record<string, unknown> | undefined;

        if (mustResolveAnswers) {
          // No document means a new account. createUserDocument claims the answers before it
          // creates the document, so one that exists without a claim is an older account.
          if (userData === undefined) {
            await claimOnboardingDraft(uid);
          } else {
            await discardUnclaimedOnboardingDraft();
          }
        }

        let hasCompletedPersonalOnboarding = userData?.hasCompletedPersonalOnboarding === true;

        // Reverse trial switched on: nobody is sent to onboarding, including a brand-new
        // account whose user document isn't written yet and an older account that never
        // finished it. Record it so switching off later doesn't send them back.
        if (!hasCompletedPersonalOnboarding && (await shouldSkipPersonalOnboarding())) {
          hasCompletedPersonalOnboarding = true;
          if (userData !== undefined) {
            void markPersonalOnboardingSkipped(uid);
          }
        }
        if (!isCurrentSession()) {
          return;
        }

        setHasCompletedPersonalOnboarding(hasCompletedPersonalOnboarding);
        persistPersonalOnboardingState(uid, hasCompletedPersonalOnboarding);
      } catch (e) {
        if (!isCurrentSession()) {
          return;
        }
        console.warn(
          hasCachedPersonalOnboarding
            ? '[Auth] Personal onboarding check failed, keeping cached state:'
            : '[Auth] Personal onboarding check failed after retry, leaving unresolved (null):',
          e
        );
        // Mirror PremiumContext: leave as null (unresolved) on failure without cache.
        // null prevents the router from redirecting to onboarding incorrectly.
        // AsyncStorage is NOT written here — next launch will retry from scratch.
        if (!hasCachedPersonalOnboarding) {
          setHasCompletedPersonalOnboarding(null);
        }
      } finally {
        const needsSetup = mustResolveAnswers && (await ownsUnsavedOnboardingAnswers(uid));
        if (isCurrentSession()) {
          setNeedsOnboardingSetup(needsSetup);
          if (!hasCachedPersonalOnboarding || mustResolveAnswers) {
            setLoading(false);
          }
        }
      }
    });
    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, []);

  const signOut = async () => {
    if (signOutInFlight.current) {
      return signOutInFlight.current;
    }

    const signOutPromise = (async () => {
      let timeoutId: ReturnType<typeof setTimeout> | null = null;
      const timeoutPromise = new Promise<never>((_, reject) => {
        timeoutId = setTimeout(() => {
          reject(new Error('Sign out timed out'));
        }, 10000);
      });
      let timedOut = false;

      let signOutError: unknown = null;

      try {
        const firebasePromise = firebaseSignOut(auth);
        const guardedFirebasePromise = firebasePromise.catch((error) => {
          if (timedOut) {
            console.warn('Late firebase signOut rejection after timeout:', error);
            return;
          }
          throw error;
        });

        await Promise.race([guardedFirebasePromise, timeoutPromise]);
        resetSession();
      } catch (error) {
        timedOut = error instanceof Error && error.message === 'Sign out timed out';
        signOutError = error;
        console.error('Error signing out:', error);
      } finally {
        if (timeoutId) {
          clearTimeout(timeoutId);
        }

        // Always clear native Google session so cached credentials are reset.
        try {
          await signOutGoogle();
        } catch (error) {
          console.warn('Error signing out from Google:', error);
        }
      }

      if (signOutError) {
        throw signOutError;
      }
    })().finally(() => {
      signOutInFlight.current = null;
    });

    signOutInFlight.current = signOutPromise;
    return signOutPromise;
  };

  const completeOnboarding = async () => {
    await markCurrentWhatsNewSeen();
    await AsyncStorage.setItem('hasCompletedOnboarding', 'true');
    setHasCompletedOnboarding(true);
  };

  const finishOnboardingSetup = useCallback(() => setNeedsOnboardingSetup(false), []);

  const completePersonalOnboarding = async () => {
    const currentUser = auth.currentUser;
    if (!currentUser) {
      return;
    }

    if (currentUser.isAnonymous) {
      setHasCompletedPersonalOnboarding(true);
      return;
    }

    try {
      await setDoc(
        doc(db, 'users', currentUser.uid),
        { hasCompletedPersonalOnboarding: true },
        { merge: true }
      );
      persistPersonalOnboardingState(currentUser.uid, true);
      setHasCompletedPersonalOnboarding(true);
    } catch (e) {
      console.error('[Auth] Failed to persist personal onboarding completion:', e);
      throw e;
    }
  };

  return {
    user,
    isGuest: !!user?.isAnonymous,
    loading,
    hasCompletedOnboarding,
    hasCompletedPersonalOnboarding,
    needsOnboardingSetup,
    finishOnboardingSetup,
    completeOnboarding,
    completePersonalOnboarding,
    resetSession,
    refreshProfile,
    signOut,
  };
});
