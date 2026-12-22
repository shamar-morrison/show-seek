import {
  getReverseTrialState,
  isReverseTrialSwitchedOn as isSwitchedOnAt,
  REVERSE_TRIAL_DAY_MS,
  REVERSE_TRIAL_NOT_ELIGIBLE,
  toEpochMillis,
  type ReverseTrialConfig,
  type ReverseTrialState,
} from '@/functions/src/shared/reverseTrial';
import { READ_OPTIMIZATION_FLAGS } from '@/src/config/readOptimization';
import {
  createPremiumAuthRequiredError,
  resolveNoTrialSubscriptionOption,
  resolvePremiumPlanBillingDetails,
  SUBSCRIPTION_PRODUCT_IDS,
  type PremiumPlanBillingDetails,
  type PremiumPlan,
} from '@/src/context/premiumBilling';
import { auth, db } from '@/src/firebase/config';
import { createUserDocument } from '@/src/firebase/user';
import { auditedOnSnapshot } from '@/src/services/firestoreReadAudit';
import { trackReverseTrial } from '@/src/services/analytics';
import { configureRevenueCat } from '@/src/services/revenueCat';
import {
  fetchReverseTrialConfig,
  readLastReverseTrialConfig,
} from '@/src/services/reverseTrialConfig';
import { recordNegativeEvent as recordReviewNegativeEvent } from '@/src/services/reviewPromptService';
import { getCachedUserDocument } from '@/src/services/UserDocumentCache';
import { isPolarPurchaseBlocked } from '@/src/utils/accountDeletion';
import { reverseTrialCreatedAtKey } from '@/src/utils/reverseTrialStorageKeys';
import createContextHook from '@nkzw/create-context-hook';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { onAuthStateChanged, User } from 'firebase/auth';
import { doc } from 'firebase/firestore';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, type AppStateStatus, Platform } from 'react-native';
import Purchases, {
  PURCHASES_ERROR_CODE,
  type CustomerInfo,
  type PurchasesOffering,
  type PurchasesPackage,
} from 'react-native-purchases';

const PREMIUM_ENTITLEMENT_ID = 'premium';
const OFFERING_NAME = 'Premium';
const EMPTY_PRICES: PremiumPrices = {
  monthly: null,
  yearly: null,
};
const EMPTY_PACKAGES_BY_PLAN: PackagesByPlan = {
  monthly: null,
  yearly: null,
};

const createBillingDetailsByPlan = (
  packagesByPlan: PackagesByPlan
): Record<PremiumPlan, PremiumPlanBillingDetails> => ({
  monthly: resolvePremiumPlanBillingDetails({
    plan: 'monthly',
    platform: Platform.OS,
    product: packagesByPlan.monthly?.product,
  }),
  yearly: resolvePremiumPlanBillingDetails({
    plan: 'yearly',
    platform: Platform.OS,
    product: packagesByPlan.yearly?.product,
  }),
});

interface PremiumPrices {
  monthly: string | null;
  yearly: string | null;
}

interface MonthlyTrialAvailability {
  isEligible: boolean;
  offerToken: string | null;
  reasonKey: string | null;
}

type PackagesByPlan = Record<PremiumPlan, PurchasesPackage | null>;

interface PremiumState {
  billingDetails: Record<PremiumPlan, PremiumPlanBillingDetails>;
  /** Premium features are unlocked: a paid subscription or an active reverse trial. */
  isPremium: boolean;
  /** A paid subscription. Use for anything about billing (paywalls, purchases, restore). */
  isPaidPremium: boolean;
  /** The 7-day reverse trial for this account (see functions/src/shared/reverseTrial.ts). */
  reverseTrial: ReverseTrialState;
  /** The reverse trial is switched on now, so new sign-ups skip the paywall after sign-in. */
  isReverseTrialSwitchedOn: boolean;
  /** The switch has been read (or recalled) for this launch. */
  isReverseTrialConfigReady: boolean;
  isLoading: boolean;
  premiumProvider: 'polar' | 'revenuecat' | null;
  premiumSubscriptionState: string | null;
  premiumSource: 'live' | 'cached';
  purchasePremium: (plan: PremiumPlan, options?: { useTrial?: boolean }) => Promise<boolean>;
  restorePurchases: () => Promise<boolean>;
  prices: PremiumPrices;
  monthlyTrial: MonthlyTrialAvailability;
  checkPremiumFeature: (featureName: string) => boolean;
}

const resolveHasTrialHistory = (customerInfo: CustomerInfo): boolean => {
  const entitlement = customerInfo.entitlements.all[PREMIUM_ENTITLEMENT_ID];
  if (entitlement?.periodType === 'TRIAL') {
    return true;
  }

  const subscriptions = Object.values(customerInfo.subscriptionsByProductIdentifier ?? {});
  return subscriptions.some((subscription) => subscription.periodType === 'TRIAL');
};

const resolveFirestoreTrialHistory = (premiumData?: Record<string, unknown>): boolean =>
  premiumData?.hasUsedTrial === true ||
  premiumData?.trialConsumedAt != null ||
  premiumData?.trialStartAt != null;

const resolvePremiumProvider = (
  premiumData?: Record<string, unknown>
): 'polar' | 'revenuecat' | null => {
  const provider = premiumData?.provider;
  return provider === 'polar' || provider === 'revenuecat' ? provider : null;
};

const resolvePremiumSubscriptionState = (
  premiumData?: Record<string, unknown>
): string | null => {
  const subscriptionState = premiumData?.subscriptionState;
  return typeof subscriptionState === 'string' ? subscriptionState : null;
};

const resolveOffering = (offeringData: {
  current: PurchasesOffering | null;
  all: Record<string, PurchasesOffering>;
}): PurchasesOffering | null => {
  return offeringData.all[OFFERING_NAME] ?? null;
};

const normalizeStoreProductId = (productId?: string | null): string =>
  String(productId ?? '')
    .split(':')[0]
    .trim();

const resolveAuthenticatedUserKey = (user: User | null): string | null =>
  user != null && !user.isAnonymous ? user.uid : null;

/** setTimeout's ceiling (~24.8 days); longer waits are re-armed when they fire. */
const MAX_TIMEOUT_MS = 2_147_483_647;

const findPackageByProductId = (
  packages: PurchasesPackage[],
  expectedProductId: string
): PurchasesPackage | null => {
  const normalizedExpectedProductId = normalizeStoreProductId(expectedProductId);
  return (
    packages.find((pkg) => {
      const packageProductId = pkg.product.identifier;
      return (
        packageProductId === expectedProductId ||
        normalizeStoreProductId(packageProductId) === normalizedExpectedProductId
      );
    }) ?? null
  );
};

const logOfferingsDebug = (
  offerings: {
    current: PurchasesOffering | null;
    all: Record<string, PurchasesOffering>;
  },
  context: string
): void => {
  const premiumOffering = offerings.all[OFFERING_NAME] ?? null;
  const packageSummaries = (premiumOffering?.availablePackages ?? []).map((pkg) => ({
    identifier: pkg.identifier,
    normalizedProductId: normalizeStoreProductId(pkg.product.identifier),
    productId: pkg.product.identifier,
    productType: (pkg.product as { productType?: unknown }).productType ?? null,
  }));
};

const resolvePackagesByPlan = (
  offering: PurchasesOffering | null
): Record<PremiumPlan, PurchasesPackage | null> => {
  if (!offering) {
    return {
      monthly: null,
      yearly: null,
    };
  }

  const monthly = findPackageByProductId(
    offering.availablePackages,
    SUBSCRIPTION_PRODUCT_IDS.monthly
  );
  const yearly = findPackageByProductId(
    offering.availablePackages,
    SUBSCRIPTION_PRODUCT_IDS.yearly
  );

  return {
    monthly,
    yearly,
  };
};

export const [PremiumProvider, usePremium] = createContextHook<PremiumState>(() => {
  const initialUser = auth.currentUser;
  const initialAuthenticatedUserKey = resolveAuthenticatedUserKey(initialUser);
  const [isPremiumFromRevenueCat, setIsPremiumFromRevenueCat] = useState(false);
  const [hasUsedTrialFromRevenueCat, setHasUsedTrialFromRevenueCat] = useState(false);
  const [isRevenueCatLoading, setIsRevenueCatLoading] = useState(
    Platform.OS === 'android' && initialAuthenticatedUserKey != null
  );

  const [isPremiumFromFirestore, setIsPremiumFromFirestore] = useState(false);
  const [hasUsedTrialFromFirestore, setHasUsedTrialFromFirestore] = useState(false);
  const [premiumProvider, setPremiumProvider] = useState<'polar' | 'revenuecat' | null>(null);
  const [premiumSubscriptionState, setPremiumSubscriptionState] = useState<string | null>(null);
  const [premiumSource, setPremiumSource] = useState<'live' | 'cached'>('cached');
  const [isFirestoreLoading, setIsFirestoreLoading] = useState(initialAuthenticatedUserKey != null);
  const [cachedPremiumStatus, setCachedPremiumStatus] = useState<boolean | null>(null);
  const [isCachedPremiumLoading, setIsCachedPremiumLoading] = useState(
    initialAuthenticatedUserKey != null
  );

  // Reverse trial: the account's creation time (user document `createdAt`), the switch
  // document, and a clock that moves forward when the trial's day count changes.
  const [accountCreatedAtMs, setAccountCreatedAtMs] = useState<number | null>(null);
  const [reverseTrialConfig, setReverseTrialConfig] = useState<ReverseTrialConfig | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [prices, setPrices] = useState<PremiumPrices>({
    ...EMPTY_PRICES,
  });
  const [packagesByPlan, setPackagesByPlan] =
    useState<Record<PremiumPlan, PurchasesPackage | null>>(EMPTY_PACKAGES_BY_PLAN);
  const [billingDetails, setBillingDetails] = useState<
    Record<PremiumPlan, PremiumPlanBillingDetails>
  >(() => createBillingDetailsByPlan(EMPTY_PACKAGES_BY_PLAN));

  const [user, setUser] = useState<User | null>(initialUser);
  const [premiumStateUserKey, setPremiumStateUserKey] = useState<string | null>(
    initialAuthenticatedUserKey
  );
  const latestUserRef = useRef<User | null>(initialUser);

  const isExpectedAuthenticatedUser = useCallback((expectedUserId: string): boolean => {
    const liveUser = latestUserRef.current;
    return liveUser != null && !liveUser.isAnonymous && liveUser.uid === expectedUserId;
  }, []);

  const resetPremiumStateForUser = useCallback((nextUser: User | null) => {
    const nextAuthenticatedUserKey = resolveAuthenticatedUserKey(nextUser);
    const isAuthenticatedUser = nextAuthenticatedUserKey != null;

    setIsPremiumFromRevenueCat(false);
    setHasUsedTrialFromRevenueCat(false);
    setIsRevenueCatLoading(isAuthenticatedUser && Platform.OS === 'android');
    setIsPremiumFromFirestore(false);
    setHasUsedTrialFromFirestore(false);
    setPremiumProvider(null);
    setPremiumSubscriptionState(null);
    setPremiumSource('cached');
    setIsFirestoreLoading(isAuthenticatedUser);
    setCachedPremiumStatus(null);
    setIsCachedPremiumLoading(isAuthenticatedUser);
    setAccountCreatedAtMs(null);
    setPrices(EMPTY_PRICES);
    setPackagesByPlan(EMPTY_PACKAGES_BY_PLAN);
    setBillingDetails(createBillingDetailsByPlan(EMPTY_PACKAGES_BY_PLAN));
    setPremiumStateUserKey(nextAuthenticatedUserKey);
  }, []);

  const applyCustomerInfo = useCallback(async (customerInfo: CustomerInfo, userId?: string) => {
    const isPremium = customerInfo.entitlements.active[PREMIUM_ENTITLEMENT_ID] != null;
    const hasTrialHistory = resolveHasTrialHistory(customerInfo);

    setIsPremiumFromRevenueCat(isPremium);
    setHasUsedTrialFromRevenueCat(hasTrialHistory);
    setCachedPremiumStatus(isPremium);

    if (userId) {
      try {
        await AsyncStorage.setItem(`isPremium_${userId}`, String(isPremium));
      } catch (err) {
        console.warn('Failed to write premium cache:', err);
      }
    }
  }, []);

  /** Record the account's creation time from the user document and keep a device copy. */
  const applyAccountCreatedAt = useCallback((userId: string, createdAt: unknown) => {
    const createdAtMs = toEpochMillis(createdAt);
    if (createdAtMs === null) {
      return;
    }

    setAccountCreatedAtMs(createdAtMs);
    // The clock only moves on foreground and trial timers; bring it up to date so an account
    // made after a long session isn't measured against an old time (and seen as "future").
    setNowMs(Date.now());
    void AsyncStorage.setItem(reverseTrialCreatedAtKey(userId), String(createdAtMs)).catch(
      () => {
        // The device copy is best effort.
      }
    );
  }, []);

  const applyOfferingsState = useCallback(
    (
      offerings: {
        current: PurchasesOffering | null;
        all: Record<string, PurchasesOffering>;
      },
      context: string
    ): PackagesByPlan => {
      logOfferingsDebug(offerings, `${context}:before-resolve`);

      const resolvedOffering = resolveOffering(offerings);
      if (!resolvedOffering) {
        const clearedPackages = {
          monthly: null,
          yearly: null,
        };
        setPackagesByPlan(clearedPackages);
        setBillingDetails(createBillingDetailsByPlan(clearedPackages));
        setPrices({
          monthly: null,
          yearly: null,
        });

        console.error(`RevenueCat offering "${OFFERING_NAME}" not found. Available offerings:`, {
          availableOfferingKeys: Object.keys(offerings.all),
        });
        throw new Error(`RevenueCat offering "${OFFERING_NAME}" not found`);
      }

      const nextPackages = resolvePackagesByPlan(resolvedOffering);
      setPackagesByPlan(nextPackages);
      setBillingDetails(createBillingDetailsByPlan(nextPackages));
      setPrices({
        monthly: nextPackages.monthly?.product.priceString ?? null,
        yearly: nextPackages.yearly?.product.priceString ?? null,
      });
      return nextPackages;
    },
    []
  );

  const refreshOfferings = useCallback(
    async (
      context = 'refreshOfferings',
      shouldApplyState?: () => boolean
    ): Promise<PackagesByPlan> => {
      const offerings = await Purchases.getOfferings();
      if (shouldApplyState && !shouldApplyState()) {
        return {
          monthly: null,
          yearly: null,
        };
      }
      return applyOfferingsState(offerings, context);
    },
    [applyOfferingsState]
  );

  const syncRevenueCatForUser = useCallback(
    async (nextUser: User, shouldApplyState: () => boolean = () => true) => {
      if (Platform.OS !== 'android') {
        if (shouldApplyState()) {
          setIsRevenueCatLoading(false);
        }
        return;
      }

      if (!shouldApplyState()) {
        return;
      }

      setIsRevenueCatLoading(true);
      try {
        const configured = await configureRevenueCat();
        if (!shouldApplyState()) {
          return;
        }
        if (!configured) {
          return;
        }

        await Purchases.logIn(nextUser.uid);
        if (!shouldApplyState()) {
          return;
        }

        const customerInfo = await Purchases.getCustomerInfo();
        if (!shouldApplyState()) {
          return;
        }
        await applyCustomerInfo(customerInfo, nextUser.uid);
        if (!shouldApplyState()) {
          return;
        }

        try {
          await refreshOfferings('syncRevenueCatForUser', shouldApplyState);
        } catch (offeringsError) {}
      } catch (err) {
        console.error('RevenueCat sync failed:', err);
      } finally {
        if (shouldApplyState()) {
          setIsRevenueCatLoading(false);
        }
      }
    },
    [applyCustomerInfo, refreshOfferings]
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (newUser) => {
      latestUserRef.current = newUser;
      setUser(newUser);
    });

    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!user || user.isAnonymous) {
      resetPremiumStateForUser(null);

      if (Platform.OS === 'android') {
        void Purchases.logOut().catch(() => {
          // Ignore logOut failures when SDK is not configured yet.
        });
      }
      return;
    }

    let isCancelled = false;
    const currentUserId = user.uid;
    const shouldApplyForCurrentUser = () =>
      !isCancelled && isExpectedAuthenticatedUser(currentUserId);

    resetPremiumStateForUser(user);

    void AsyncStorage.getItem(`isPremium_${currentUserId}`)
      .then((storedValue) => {
        if (!shouldApplyForCurrentUser()) {
          return;
        }

        if (storedValue === 'true') {
          setCachedPremiumStatus(true);
          return;
        }

        if (storedValue === 'false') {
          setCachedPremiumStatus(false);
          return;
        }

        setCachedPremiumStatus(null);
      })
      .catch((error) => {
        if (!shouldApplyForCurrentUser()) {
          return;
        }
        console.warn('[PremiumContext] Failed to read premium cache:', error);
      })
      .finally(() => {
        if (shouldApplyForCurrentUser()) {
          setIsCachedPremiumLoading(false);
        }
      });

    // The account's creation time from the last run, until the user document arrives.
    void AsyncStorage.getItem(reverseTrialCreatedAtKey(currentUserId))
      .then((storedValue) => {
        const storedMs = storedValue === null ? null : toEpochMillis(Number(storedValue));
        if (storedMs !== null && shouldApplyForCurrentUser()) {
          setAccountCreatedAtMs((current) => current ?? storedMs);
          setNowMs(Date.now());
        }
      })
      .catch(() => {
        // Without it the trial waits for the user document.
      });

    void createUserDocument(user);
    void syncRevenueCatForUser(user, shouldApplyForCurrentUser);

    return () => {
      isCancelled = true;
    };
  }, [isExpectedAuthenticatedUser, resetPremiumStateForUser, syncRevenueCatForUser, user]);

  useEffect(() => {
    if (!user || user.isAnonymous || Platform.OS !== 'android' || isRevenueCatLoading) {
      return;
    }

    const expectedUid = user.uid;
    const listener = (customerInfo: CustomerInfo) => {
      if (!isExpectedAuthenticatedUser(expectedUid)) {
        return;
      }

      void applyCustomerInfo(customerInfo, expectedUid);
    };

    Purchases.addCustomerInfoUpdateListener(listener);
    return () => {
      Purchases.removeCustomerInfoUpdateListener(listener);
    };
  }, [applyCustomerInfo, isExpectedAuthenticatedUser, isRevenueCatLoading, user]);

  useEffect(() => {
    if (!user?.uid || user.isAnonymous || Platform.OS !== 'android' || isRevenueCatLoading) {
      return;
    }

    const refreshCustomerInfoOnForeground = async (nextState: AppStateStatus): Promise<void> => {
      if (nextState !== 'active') {
        return;
      }

      const capturedUid = user.uid;

      try {
        const customerInfo = await Purchases.getCustomerInfo();
        if (!isExpectedAuthenticatedUser(capturedUid)) {
          return;
        }

        await applyCustomerInfo(customerInfo, capturedUid);
      } catch (err) {
        if (!isExpectedAuthenticatedUser(capturedUid)) {
          return;
        }

        console.warn('Failed to refresh customer info on foreground:', err);
      }
    };

    const appStateSubscription = AppState?.addEventListener?.('change', (nextState) => {
      void refreshCustomerInfoOnForeground(nextState);
    });

    return () => {
      appStateSubscription?.remove?.();
    };
  }, [
    applyCustomerInfo,
    isExpectedAuthenticatedUser,
    isRevenueCatLoading,
    user?.isAnonymous,
    user?.uid,
  ]);

  useEffect(() => {
    if (!user?.uid || user.isAnonymous) {
      setIsPremiumFromFirestore(false);
      setHasUsedTrialFromFirestore(false);
      setPremiumProvider(null);
      setPremiumSubscriptionState(null);
      setPremiumSource('cached');
      setIsFirestoreLoading(false);
      return;
    }

    const userId = user.uid;
    setIsPremiumFromFirestore(false);
    setHasUsedTrialFromFirestore(false);
    setIsFirestoreLoading(true);

    if (READ_OPTIMIZATION_FLAGS.enablePremiumRealtimeListener) {
      let isActive = true;
      const shouldApplyRealtimeResult = () => isActive && isExpectedAuthenticatedUser(userId);

      const unsubscribe = auditedOnSnapshot(
        doc(db, 'users', userId),
        async (snapshot) => {
          if (!shouldApplyRealtimeResult()) {
            return;
          }

          if (!snapshot.exists()) {
            setIsPremiumFromFirestore(false);
            setHasUsedTrialFromFirestore(false);
            setPremiumProvider(null);
            setPremiumSubscriptionState(null);
            setPremiumSource(snapshot.metadata?.fromCache === true ? 'cached' : 'live');
            setCachedPremiumStatus(false);
            setIsFirestoreLoading(false);
            return;
          }

          // 'estimate' turns a just-written serverTimestamp() createdAt into the local
          // time instead of null, so the trial starts right after sign-up.
          const data = snapshot.data({ serverTimestamps: 'estimate' }) as
            | Record<string, unknown>
            | undefined;
          const premiumData = data?.premium as Record<string, unknown> | undefined;
          const premiumStatus = premiumData?.isPremium === true;
          const hasTrialHistory = resolveFirestoreTrialHistory(premiumData);

          applyAccountCreatedAt(userId, data?.createdAt);
          setIsPremiumFromFirestore(premiumStatus);
          setHasUsedTrialFromFirestore(hasTrialHistory);
          setPremiumProvider(resolvePremiumProvider(premiumData));
          setPremiumSubscriptionState(resolvePremiumSubscriptionState(premiumData));
          setPremiumSource(snapshot.metadata?.fromCache === true ? 'cached' : 'live');
          setCachedPremiumStatus(premiumStatus);
          setIsFirestoreLoading(false);

          try {
            if (!shouldApplyRealtimeResult()) {
              return;
            }
            await AsyncStorage.setItem(`isPremium_${userId}`, String(premiumStatus));
          } catch (cacheError) {
            if (!shouldApplyRealtimeResult()) {
              return;
            }
            console.warn('[PremiumContext] Cache write failed:', cacheError);
          }
        },
        (error) => {
          if (!shouldApplyRealtimeResult()) {
            return;
          }

          console.error('[PremiumContext] Premium listener error:', error);
          setIsPremiumFromFirestore(false);
          setHasUsedTrialFromFirestore(false);
          setPremiumProvider(null);
          setPremiumSubscriptionState(null);
          setPremiumSource('cached');
          setIsFirestoreLoading(false);
        },
        {
          path: `users/${userId}`,
          queryKey: 'premium-status',
          callsite: 'PremiumContext.premiumListener',
        }
      );

      return () => {
        isActive = false;
        unsubscribe();
      };
    }

    let isCancelled = false;
    let lastForegroundRefresh = 0;
    const FOREGROUND_REFRESH_COOLDOWN_MS = 5 * 60 * 1000;
    const shouldApplyForCurrentUser = () => !isCancelled && isExpectedAuthenticatedUser(userId);

    const refreshPremiumFromFirestore = async (forceRefresh = false) => {
      if (!shouldApplyForCurrentUser()) {
        return;
      }

      const now = Date.now();
      if (!forceRefresh && now - lastForegroundRefresh < FOREGROUND_REFRESH_COOLDOWN_MS) {
        return;
      }
      lastForegroundRefresh = now;

      try {
        const userData = await getCachedUserDocument(userId, {
          forceRefresh,
          callsite: 'PremiumContext.refreshPremiumFromFirestore',
        });

        if (!shouldApplyForCurrentUser()) {
          return;
        }

        if (!userData) {
          setCachedPremiumStatus(false);
          setPremiumProvider(null);
          setPremiumSubscriptionState(null);
          setPremiumSource('cached');
          setIsFirestoreLoading(false);
          return;
        }

        const premiumData = userData.premium as Record<string, unknown> | undefined;
        const premiumStatus = premiumData?.isPremium === true;
        const hasTrialHistory = resolveFirestoreTrialHistory(premiumData);

        applyAccountCreatedAt(userId, userData.createdAt);
        setIsPremiumFromFirestore(premiumStatus);
        setHasUsedTrialFromFirestore(hasTrialHistory);
        setPremiumProvider(resolvePremiumProvider(premiumData));
        setPremiumSubscriptionState(resolvePremiumSubscriptionState(premiumData));
        setPremiumSource('cached');
        setCachedPremiumStatus(premiumStatus);
        setIsFirestoreLoading(false);

        try {
          await AsyncStorage.setItem(`isPremium_${userId}`, String(premiumStatus));
        } catch (cacheError) {
          console.warn('Failed to write premium cache:', cacheError);
        }
      } catch (err) {
        if (!shouldApplyForCurrentUser()) {
          return;
        }
        console.error('Error fetching premium status:', err);
        setPremiumProvider(null);
        setPremiumSubscriptionState(null);
        setPremiumSource('cached');
        setIsFirestoreLoading(false);
      }
    };

    void refreshPremiumFromFirestore(true);

    const appStateSubscription = AppState?.addEventListener?.('change', (nextState) => {
      if (nextState === 'active') {
        void refreshPremiumFromFirestore();
      }
    });

    return () => {
      isCancelled = true;
      appStateSubscription?.remove?.();
    };
  }, [applyAccountCreatedAt, isExpectedAuthenticatedUser, user?.isAnonymous, user?.uid]);

  // The switch: the last value seen right away, then Firestore's (once per launch).
  useEffect(() => {
    let isActive = true;

    void readLastReverseTrialConfig().then((lastConfig) => {
      if (isActive && lastConfig) {
        setReverseTrialConfig((current) => current ?? lastConfig);
      }
    });
    void fetchReverseTrialConfig().then((config) => {
      if (isActive) {
        setReverseTrialConfig(config);
      }
    });

    return () => {
      isActive = false;
    };
  }, []);

  // Move the clock forward when coming back to the app (the trial may have ended meanwhile).
  useEffect(() => {
    const subscription = AppState?.addEventListener?.('change', (nextState) => {
      if (nextState === 'active') {
        setNowMs(Date.now());
      }
    });
    return () => {
      subscription?.remove?.();
    };
  }, []);

  const authenticatedUserKey = resolveAuthenticatedUserKey(user);
  const isPremiumStateAligned = premiumStateUserKey === authenticatedUserKey;
  const livePremium = isPremiumFromRevenueCat || isPremiumFromFirestore;
  const baseLoading = isRevenueCatLoading || isFirestoreLoading || isCachedPremiumLoading;
  const isReverseTrialConfigReady = reverseTrialConfig !== null;
  // Signed-in users wait for the switch too, so a trial account never flashes as free.
  const isLoading =
    !isPremiumStateAligned ||
    baseLoading ||
    (authenticatedUserKey !== null && !isReverseTrialConfigReady);
  const isPaidPremium =
    isPremiumStateAligned && (livePremium || (cachedPremiumStatus === true && !baseLoading));

  const reverseTrial = useMemo<ReverseTrialState>(() => {
    if (!authenticatedUserKey || !isPremiumStateAligned || !reverseTrialConfig) {
      return REVERSE_TRIAL_NOT_ELIGIBLE;
    }
    return getReverseTrialState({
      createdAt: accountCreatedAtMs,
      config: reverseTrialConfig,
      nowMs,
    });
  }, [accountCreatedAtMs, authenticatedUserKey, isPremiumStateAligned, nowMs, reverseTrialConfig]);

  const isPremium = isPaidPremium || reverseTrial.isActive;
  const isReverseTrialSwitchedOn =
    reverseTrialConfig !== null && isSwitchedOnAt(reverseTrialConfig, nowMs);

  // Re-render when the day count drops and when the trial ends, even with the app open.
  useEffect(() => {
    if (!reverseTrial.isActive) {
      return;
    }
    const msUntilNextDay =
      reverseTrial.msLeft - (reverseTrial.daysLeft - 1) * REVERSE_TRIAL_DAY_MS;
    const delay = Math.min(Math.max(msUntilNextDay, 0) + 50, MAX_TIMEOUT_MS);
    const timer = setTimeout(() => setNowMs(Date.now()), delay);
    return () => clearTimeout(timer);
  }, [reverseTrial.daysLeft, reverseTrial.isActive, reverseTrial.msLeft]);

  const hasUsedTrial = hasUsedTrialFromRevenueCat || hasUsedTrialFromFirestore;
  // The Google Play monthly free trial is off while the reverse trial is switched on, and
  // for any account that already had the reverse trial (so nobody gets two). Switching the
  // reverse trial off brings it back for everyone else.
  const isStoreTrialAllowed = !isReverseTrialSwitchedOn && !reverseTrial.isEligible;

  const purchasePremium = useCallback(
    async (plan: PremiumPlan): Promise<boolean> => {
      // Polar subscribers must manage billing on the web: a Play purchase here
      // would be ignored by the RevenueCat webhook while Polar isPremium is true
      // (double-billing with no change in the app). Return false like a
      // user-cancelled purchase — callers treat it as a silent no-op. Applies to
      // live and cached data alike, with no CANCELLED exemption.
      // Paid status only: a reverse-trial user must always be able to buy.
      if (isPolarPurchaseBlocked({ isPremium: isPaidPremium, provider: premiumProvider })) {
        return false;
      }

      if (Platform.OS !== 'android') {
        throw new Error('Subscriptions are only configured on Android right now.');
      }

      if (!user) {
        throw createPremiumAuthRequiredError();
      }

      if (user.isAnonymous) {
        throw createPremiumAuthRequiredError();
      }

      try {
        const configured = await configureRevenueCat();
        if (!configured) {
          throw new Error('RevenueCat SDK key is missing.');
        }

        let selectedPackage = packagesByPlan[plan];
        if (!selectedPackage) {
          const refreshedPackagesByPlan = await refreshOfferings('purchasePremium:fallback');
          selectedPackage = refreshedPackagesByPlan[plan];
        }

        if (!selectedPackage) {
          throw new Error('No subscription package available for selected plan.');
        }

        // Without the store trial, buy the plain base plan: purchasePackage would let
        // Google Play apply the free-trial offer on its own.
        const noTrialOption = isStoreTrialAllowed
          ? null
          : resolveNoTrialSubscriptionOption(selectedPackage.product);
        if (!isStoreTrialAllowed && selectedPackage.product.defaultOption?.freePhase && !noTrialOption) {
          console.warn('[PremiumContext] No base plan without a free trial; buying the default option.');
        }
        const { customerInfo } = noTrialOption
          ? await Purchases.purchaseSubscriptionOption(noTrialOption)
          : await Purchases.purchasePackage(selectedPackage);
        await applyCustomerInfo(customerInfo, user.uid);

        const purchased = customerInfo.entitlements.active[PREMIUM_ENTITLEMENT_ID] != null;
        if (purchased && reverseTrial.isEligible) {
          void trackReverseTrial({
            action: reverseTrial.isActive ? 'purchased_during_trial' : 'purchased_after_trial',
          });
        }
        return purchased;
      } catch (err: unknown) {
        const purchaseError = err as { code?: string; userCancelled?: boolean };
        if (
          purchaseError.userCancelled === true ||
          purchaseError.code === PURCHASES_ERROR_CODE.PURCHASE_CANCELLED_ERROR
        ) {
          return false;
        }

        void recordReviewNegativeEvent();
        throw err;
      }
    },
    [
      applyCustomerInfo,
      isPaidPremium,
      isStoreTrialAllowed,
      packagesByPlan,
      premiumProvider,
      refreshOfferings,
      reverseTrial.isActive,
      reverseTrial.isEligible,
      user,
    ]
  );

  const restorePurchases = useCallback(async (): Promise<boolean> => {
    if (Platform.OS !== 'android') {
      return false;
    }

    if (!user) {
      throw createPremiumAuthRequiredError();
    }

    if (user.isAnonymous) {
      throw createPremiumAuthRequiredError();
    }

    const configured = await configureRevenueCat();
    if (!configured) {
      return false;
    }

    try {
      const customerInfo = await Purchases.restorePurchases();
      await applyCustomerInfo(customerInfo, user.uid);
      const hasRevenueCatPremium = customerInfo.entitlements.active[PREMIUM_ENTITLEMENT_ID] != null;
      return hasRevenueCatPremium;
    } catch (error) {
      console.error('[PremiumContext] Restore failed:', error);
      void recordReviewNegativeEvent();
      throw error;
    }
  }, [applyCustomerInfo, user]);

  const monthlyTrial = useMemo<MonthlyTrialAvailability>(() => {
    const hasMonthlyIntroOffer = billingDetails.monthly.hasTrialAvailable;

    if (!isStoreTrialAllowed) {
      return {
        isEligible: false,
        offerToken: null,
        reasonKey: null,
      };
    }

    if (hasUsedTrial) {
      return {
        isEligible: false,
        offerToken: null,
        reasonKey: 'premium.freeTrialUsedMessage',
      };
    }

    if (!hasMonthlyIntroOffer) {
      return {
        isEligible: false,
        offerToken: null,
        reasonKey: 'premium.freeTrialUnavailableMessage',
      };
    }

    return {
      isEligible: true,
      offerToken: null,
      reasonKey: null,
    };
  }, [billingDetails.monthly.hasTrialAvailable, hasUsedTrial, isStoreTrialAllowed]);

  return {
    billingDetails,
    isPremium,
    isPaidPremium,
    reverseTrial,
    isReverseTrialSwitchedOn,
    isReverseTrialConfigReady,
    isLoading,
    premiumProvider,
    premiumSubscriptionState,
    premiumSource,
    purchasePremium,
    restorePurchases,
    prices,
    monthlyTrial,
    checkPremiumFeature: (_featureName: string) => isPremium,
  };
});
