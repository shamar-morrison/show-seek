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
import { clearDeviceDefaultsFlag } from '@/src/utils/newAccountDeviceDefaults';
import {
  claimOnboardingImport,
  clearOnboardingImport,
  discardUnclaimedOnboardingImport,
  leaveOnboardingImport,
  readOnboardingImport,
  saveOnboardingImport,
  type OnboardingImport,
  type OnboardingImportSource,
} from '@/src/utils/onboardingImport';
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

/** The import this account still has to do or finish, if any. */
async function readUnfinishedImport(
  userId: string,
  hasUnsavedAnswers: boolean
): Promise<OnboardingImport | null> {
  const record = await readOnboardingImport();
  if (record?.userId !== userId) return null;

  // The app was closed after the import, or after the last question.
  if (record.hasImported || (record.stage === 'questions' && hasUnsavedAnswers)) {
    await clearOnboardingImport(userId);
    return null;
  }
  return record;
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
  // The app chosen to import from on the first launch, until the user goes on to Home.
  const [onboardingImport, setOnboardingImport] = useState<OnboardingImport | null>(null);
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
    // A choice made before signing in is still needed on the sign-in screen.
    setOnboardingImport((current) => (current?.userId ? null : current));
    setLoading(false);
  };

  const completeOnboarding = async () => {
    await markCurrentWhatsNewSeen();
    await AsyncStorage.setItem('hasCompletedOnboarding', 'true');
    setHasCompletedOnboarding(true);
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
      // The same goes for an import chosen before signing in.
      const savedImport = await readOnboardingImport();
      const mustClaimImport = savedImport !== null && !savedImport.userId;
      const mustResolveOnboarding =
        mustResolveAnswers || mustClaimImport || savedImport?.userId === uid;
      if (mustClaimImport) {
        // Someone who signed in is past the first launch, whatever the import does.
        completeOnboarding().catch((error) =>
          console.warn('[Auth] Could not record the finished first launch:', error)
        );
      }

      try {
        const cachedValue = await AsyncStorage.getItem(personalOnboardingCacheKey);
        if (cachedValue !== null && isCurrentSession()) {
          hasCachedPersonalOnboarding = true;
          // A cached "not completed" still skips onboarding while the reverse trial is on.
          const cachedCompleted =
            cachedValue === 'true' || (await shouldSkipPersonalOnboarding());
          if (isCurrentSession()) {
            setHasCompletedPersonalOnboarding(cachedCompleted);
            if (!mustResolveOnboarding) {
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
        if (mustClaimImport) {
          // createUserDocument claims it first when it created the account.
          await claimOnboardingImport(uid, { isNewAccount: userData === undefined });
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
        const unfinishedImport = await readUnfinishedImport(uid, needsSetup);
        if (isCurrentSession()) {
          setNeedsOnboardingSetup(needsSetup);
          setOnboardingImport(unfinishedImport);
          if (!hasCachedPersonalOnboarding || mustResolveOnboarding) {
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

  const finishOnboardingSetup = useCallback(() => setNeedsOnboardingSetup(false), []);

  /**
   * Import from this app instead of answering the questions, or switch to it on the import
   * screen. Rejects when the phone can't remember a choice made before signing in.
   */
  const chooseOnboardingImport = useCallback(
    async (source: OnboardingImportSource) => {
      const next: OnboardingImport = onboardingImport?.userId
        ? { ...onboardingImport, source }
        : { source, stage: 'sign-in' };
      try {
        await saveOnboardingImport(next);
      } catch (error) {
        if (!next.userId) throw error;
        console.warn('[Auth] Could not store the chosen import:', error);
      }
      setOnboardingImport(next);
    },
    [onboardingImport]
  );

  /** Go on without the import chosen before signing in. */
  const discardOnboardingImport = useCallback(async () => {
    await discardUnclaimedOnboardingImport();
    setOnboardingImport((current) => (current?.userId ? current : null));
  }, []);

  /** Something was imported, so closing the app now must not bring the questions back. */
  const markOnboardingImported = useCallback(async () => {
    if (!onboardingImport?.userId || onboardingImport.hasImported) return;
    const next = { ...onboardingImport, hasImported: true };
    setOnboardingImport(next);
    await saveOnboardingImport(next).catch((error) =>
      console.warn('[Auth] Could not store the finished import:', error)
    );
  }, [onboardingImport]);

  /**
   * Leave the import screen: on to Home, or to the questions when nothing was imported. Pass
   * `hasImported` for an import that goes on without the app (a Trakt sync).
   */
  const finishOnboardingImport = useCallback(
    async ({ hasImported = false }: { hasImported?: boolean } = {}) => {
      if (!onboardingImport?.userId) return;
      const next = leaveOnboardingImport({
        ...onboardingImport,
        hasImported: hasImported || onboardingImport.hasImported,
      });
      if (next) {
        await saveOnboardingImport(next).catch((error) =>
          console.warn('[Auth] Could not store the onboarding step:', error)
        );
      } else {
        await clearOnboardingImport(onboardingImport.userId);
      }
      setOnboardingImport(next);
    },
    [onboardingImport]
  );

  /** The signed-in user answered the questions: save them behind the setup screen. */
  const finishOnboardingQuestions = useCallback(async () => {
    const userId = auth.currentUser?.uid;
    if (!userId) return;
    // Claimed first, so closing the app in between never loses the answers.
    await claimOnboardingDraft(userId);
    // The answers replace the phone's region and language, if those are still waiting to be saved.
    await clearDeviceDefaultsFlag(userId);
    await clearOnboardingImport(userId);
    setNeedsOnboardingSetup(true);
    setOnboardingImport(null);
  }, []);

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
    onboardingImport,
    chooseOnboardingImport,
    discardOnboardingImport,
    markOnboardingImported,
    finishOnboardingImport,
    finishOnboardingQuestions,
    resetSession,
    refreshProfile,
    signOut,
  };
});
