import { enableScreens } from 'react-native-screens';
enableScreens();

// Initialize i18n early to ensure translations are available throughout the app
import i18n from '@/src/i18n';

import { READ_OPTIMIZATION_FLAGS } from '@/src/config/readOptimization';
import { BASE_STACK_SCREEN_OPTIONS } from '@/src/constants/navigation';
import { COLORS, FONT_FAMILY } from '@/src/constants/theme';
import ErrorBoundary from '@/src/components/ErrorBoundary';
import { UpdateRequiredGate } from '@/src/components/UpdateRequiredGate';
import { DeepLinkHandler } from '@/src/components/DeepLinkHandler';
import { AccentColorProvider, useAccentColor } from '@/src/context/AccentColorProvider';
import { AuthProvider, useAuth } from '@/src/context/auth';
import { GuestAccessProvider } from '@/src/context/GuestAccessContext';
import { LanguageProvider, useLanguage } from '@/src/context/LanguageProvider';
import { PremiumProvider } from '@/src/context/PremiumContext';
import { RegionProvider, useRegion } from '@/src/context/RegionProvider';
import { TraktProvider } from '@/src/context/TraktContext';
import { usePreferences } from '@/src/hooks/usePreferences';
import { setPreferred24HourClock } from '@/src/utils/timeFormat';
import { useQuickActions } from '@/src/hooks/useQuickActions';
import { useWidgetAutoSync } from '@/src/hooks/useWidgetAutoSync';
import {
  getAnalyticsScreenName,
  initializeAnalytics,
  trackOnboardingReengagementTapped,
  trackScreen,
} from '@/src/services/analytics';
import {
  clearFirestoreReadAuditEvents,
  logFirestoreReadAuditReport,
} from '@/src/services/firestoreReadAudit';
import { resetReadBudgetForSession } from '@/src/services/ReadBudgetGuard';
import {
  clearPersistedQueryCache,
  createPersistedQueryCacheSyncController,
  hydratePersistedQueryCache,
  type PersistedQueryCacheSyncController,
} from '@/src/services/queryCachePersistence';
import { configureRevenueCat } from '@/src/services/revenueCat';

import {
  clearReadAuditSession,
  getReadAuditSessionReport,
  logReadAuditSessionReport,
  startReadAuditSession,
} from '@/src/utils/readAuditCollector';
import { initializeReminderSync } from '@/src/utils/reminderSync';
import { useSpoilerSafeReminders } from '@/src/hooks/useSpoilerSafeReminders';
import { useOnboardingAnswersRetry } from '@/src/hooks/useOnboardingAnswersRetry';
import { useNewAccountDeviceDefaults } from '@/src/hooks/useNewAccountDeviceDefaults';
import { ONBOARDING_STEPS } from '@/src/types/onboarding';
import {
  initializeSession as initializeReviewSession,
  recordNegativeEvent,
} from '@/src/services/reviewPromptService';
import { cancelOnboardingReminder } from '@/src/utils/onboardingReminder';

import { dehydrate, hydrate, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  Inter_700Bold_Italic,
  Inter_900Black,
  useFonts,
} from '@expo-google-fonts/inter';
import * as Notifications from 'expo-notifications';
import { Stack, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  AppStateStatus,
  Button,
  Platform,
  Text,
  UIManager,
  View,
} from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

// Enable LayoutAnimation on Android
if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

// Prevent the splash screen from auto-hiding before asset loading is complete.
SplashScreen.preventAutoHideAsync();

// Configure how notifications are handled when app is in foreground
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

const createAppQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: {
        retry: 2,
        staleTime: 1000 * 60 * 60 * 3, // 3 hours
        refetchOnWindowFocus: false, // Reduce unnecessary refetches
        refetchOnReconnect: false, // Prevent reconnect storms from triggering refetches
      },
    },
  });

const queryClient = createAppQueryClient();

const resetClientReadState = () => {
  clearFirestoreReadAuditEvents();
  clearReadAuditSession();
  resetReadBudgetForSession();
};

interface InitDebugSnapshot {
  loading: boolean;
  hasCompletedOnboarding: boolean | null;
  isLanguageReady: boolean;
  isRegionReady: boolean;
  isAccentReady: boolean;
  preferencesLoading: boolean;
  user: string | null;
  segments: string[];
  gateReasons: string[];
  timestamp: number;
}

const PersistedQuerySyncContext = React.createContext<PersistedQueryCacheSyncController | null>(
  null
);

const usePersistedQuerySync = (): PersistedQueryCacheSyncController => {
  const persistedQuerySyncController = useContext(PersistedQuerySyncContext);

  if (!persistedQuerySyncController) {
    throw new Error('Persisted query sync controller is unavailable.');
  }

  return persistedQuerySyncController;
};

function AppShellLoading({ accentColor }: { accentColor: string }) {
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: COLORS.background,
        justifyContent: 'center',
        alignItems: 'center',
      }}
    >
      <ActivityIndicator size="large" color={accentColor} />
    </View>
  );
}

function QueryCacheBootstrap({ children }: { children: React.ReactNode }) {
  const { loading, user } = useAuth();
  const [isHydrated, setIsHydrated] = useState(false);
  const authenticatedOwnerId = user && !user.isAnonymous ? user.uid : null;
  const ownerIdRef = useRef<string | null>(authenticatedOwnerId);
  const bootstrapSequenceRef = useRef(0);
  const hasHydratedRef = useRef(false);

  ownerIdRef.current = authenticatedOwnerId;

  const persistedQuerySyncController = useMemo(
    () =>
      createPersistedQueryCacheSyncController(queryClient, {
        getOwnerId: () => ownerIdRef.current,
      }),
    []
  );

  useEffect(() => {
    if (loading || hasHydratedRef.current) {
      return;
    }

    let isActive = true;
    const bootstrapSequence = bootstrapSequenceRef.current + 1;
    bootstrapSequenceRef.current = bootstrapSequence;
    const bootstrapOwnerId = authenticatedOwnerId;

    const bootstrap = async () => {
      const bootstrapQueryClient = createAppQueryClient();

      try {
        const didHydratePersistedCache = await hydratePersistedQueryCache(
          bootstrapQueryClient,
          bootstrapOwnerId
        );

        const isCurrentBootstrap =
          isActive &&
          bootstrapSequenceRef.current === bootstrapSequence &&
          ownerIdRef.current === bootstrapOwnerId;

        if (!isCurrentBootstrap) {
          return;
        }

        if (didHydratePersistedCache) {
          hydrate(queryClient, dehydrate(bootstrapQueryClient));
        }
      } finally {
        if (
          isActive &&
          bootstrapSequenceRef.current === bootstrapSequence &&
          ownerIdRef.current === bootstrapOwnerId
        ) {
          hasHydratedRef.current = true;
          persistedQuerySyncController.resume();
          setIsHydrated(true);
        }
      }
    };

    void bootstrap();

    return () => {
      isActive = false;
    };
  }, [authenticatedOwnerId, loading, persistedQuerySyncController]);

  useEffect(() => {
    return () => {
      void persistedQuerySyncController.dispose();
    };
  }, [persistedQuerySyncController]);

  return (
    <PersistedQuerySyncContext.Provider value={persistedQuerySyncController}>
      {isHydrated ? children : <AppShellLoading accentColor={COLORS.primary} />}
    </PersistedQuerySyncContext.Provider>
  );
}

interface ResolvedRootLayoutNavProps {
  accentColor: string;
  hasCompletedOnboarding: boolean | null;
  hasCompletedPersonalOnboarding: boolean | null;
  isAccentReady: boolean;
  isLanguageReady: boolean;
  isRegionReady: boolean;
  loading: boolean;
  needsOnboardingSetup: boolean;
  router: ReturnType<typeof useRouter>;
  segments: readonly string[];
  user: { uid?: string } | null;
}

function ResolvedRootLayoutNav({
  accentColor,
  hasCompletedOnboarding,
  hasCompletedPersonalOnboarding,
  isAccentReady,
  isLanguageReady,
  isRegionReady,
  loading,
  needsOnboardingSetup,
  router,
  segments,
  user,
}: ResolvedRootLayoutNavProps) {
  // A new account's answers are being saved, or (reverse trial off) the paywall is due.
  const needsAccountSetup =
    !!user && (needsOnboardingSetup || hasCompletedPersonalOnboarding === false);
  const { preferences, isLoading: preferencesLoading } = usePreferences();
  const lastTrackedScreenRef = useRef<string | null>(null);
  const [debugTimeoutTriggered, setDebugTimeoutTriggered] = useState(false);
  const [debugForceContinue, setDebugForceContinue] = useState(false);
  const [debugSnapshot, setDebugSnapshot] = useState<InitDebugSnapshot | null>(null);

  // Load Inter (same family/weights as show-seek-web). On error we proceed
  // anyway and fall back to system fonts rather than blocking startup.
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Inter_700Bold_Italic,
    Inter_900Black,
  });
  const fontsReady = fontsLoaded || !!fontError;

  const gateReasons = useMemo(() => {
    const reasons: string[] = [];
    if (loading) reasons.push('auth-loading');
    if (hasCompletedOnboarding === null) reasons.push('onboarding-null');
    if (!isLanguageReady) reasons.push('language-not-ready');
    if (!isRegionReady) reasons.push('region-not-ready');
    if (!isAccentReady) reasons.push('accent-not-ready');
    if (!fontsReady) reasons.push('fonts-loading');
    if (!!user && preferencesLoading) reasons.push('preferences-loading');
    return reasons;
  }, [
    loading,
    hasCompletedOnboarding,
    isLanguageReady,
    isRegionReady,
    isAccentReady,
    fontsReady,
    user,
    preferencesLoading,
  ]);
  const isInitializing = gateReasons.length > 0;

  useEffect(() => {
    if (!__DEV__ || !READ_OPTIMIZATION_FLAGS.debugInitGateLogs) {
      return;
    }

    console.log('[RootLayout] Init gate check:', {
      isInitializing,
      gateReasons,
      user: user?.uid ?? 'none',
      loading,
      hasCompletedOnboarding,
      isLanguageReady,
      isRegionReady,
      isAccentReady,
      preferencesLoading,
      timestamp: Date.now(),
    });
  }, [
    isInitializing,
    gateReasons,
    user?.uid,
    loading,
    hasCompletedOnboarding,
    isLanguageReady,
    isRegionReady,
    isAccentReady,
    preferencesLoading,
  ]);

  useEffect(() => {
    if (!__DEV__) {
      return;
    }

    (globalThis as any).__APP_INIT_DEBUG__ = {
      snapshot: (): InitDebugSnapshot => ({
        loading,
        hasCompletedOnboarding,
        isLanguageReady,
        isRegionReady,
        isAccentReady,
        preferencesLoading,
        user: user?.uid ?? null,
        segments: segments.map(String),
        gateReasons,
        timestamp: Date.now(),
      }),
      gateReasons: (): string[] => [...gateReasons],
    };

    return () => {
      delete (globalThis as any).__APP_INIT_DEBUG__;
    };
  }, [
    loading,
    hasCompletedOnboarding,
    isLanguageReady,
    isRegionReady,
    isAccentReady,
    preferencesLoading,
    user?.uid,
    segments,
    gateReasons,
  ]);

  useEffect(() => {
    const waitingForPreferences = !!user && preferencesLoading;

    if (
      loading ||
      hasCompletedOnboarding === null ||
      !isLanguageReady ||
      !isRegionReady ||
      !isAccentReady ||
      waitingForPreferences
    ) {
      return;
    }

    const inAuthGroup = segments[0] === '(auth)';
    const isOnboarding = segments[0] === 'onboarding';
    const isPersonalOnboarding = segments[0] === 'personalized-onboarding';
    const shouldRedirect =
      (!hasCompletedOnboarding && !user && !isOnboarding) ||
      (hasCompletedOnboarding && !user && !inAuthGroup) ||
      (!!user && (inAuthGroup || isOnboarding)) ||
      (needsAccountSetup && !isPersonalOnboarding);

    if (shouldRedirect) {
      return;
    }

    const nextScreenName = getAnalyticsScreenName(segments.map(String));
    if (!nextScreenName || lastTrackedScreenRef.current === nextScreenName) {
      return;
    }

    lastTrackedScreenRef.current = nextScreenName;
    void trackScreen(segments.map(String));
  }, [
    segments,
    user,
    loading,
    hasCompletedOnboarding,
    isLanguageReady,
    isRegionReady,
    isAccentReady,
    needsAccountSetup,
    preferencesLoading,
  ]);

  useEffect(() => {
    if (!__DEV__ || !READ_OPTIMIZATION_FLAGS.debugEnableTimeoutEscapeHatch) {
      return;
    }

    if (!isInitializing || debugForceContinue || debugTimeoutTriggered) {
      return;
    }

    const timer = setTimeout(() => {
      const snapshot: InitDebugSnapshot = {
        loading,
        hasCompletedOnboarding,
        isLanguageReady,
        isRegionReady,
        isAccentReady,
        preferencesLoading,
        user: user?.uid ?? null,
        segments: segments.map(String),
        gateReasons: [...gateReasons],
        timestamp: Date.now(),
      };

      console.error('[RootLayout] TIMEOUT - App stuck loading for 5+ seconds', snapshot);
      setDebugSnapshot(snapshot);
      setDebugTimeoutTriggered(true);
    }, READ_OPTIMIZATION_FLAGS.debugInitTimeoutMs);

    return () => clearTimeout(timer);
  }, [
    isInitializing,
    debugForceContinue,
    debugTimeoutTriggered,
    loading,
    hasCompletedOnboarding,
    isLanguageReady,
    isRegionReady,
    isAccentReady,
    preferencesLoading,
    user?.uid,
    segments,
    gateReasons,
  ]);

  useEffect(() => {
    if (isInitializing) {
      return;
    }

    if (debugTimeoutTriggered) {
      setDebugTimeoutTriggered(false);
    }
    if (debugForceContinue) {
      setDebugForceContinue(false);
    }
  }, [isInitializing, debugTimeoutTriggered, debugForceContinue]);

  useEffect(() => {
    const waitingForPreferences = !!user && preferencesLoading;
    if (
      loading ||
      !isLanguageReady ||
      !isRegionReady ||
      !isAccentReady ||
      !fontsReady ||
      waitingForPreferences
    ) {
      return;
    }

    // Hide splash screen once we know the auth state and language/region are ready
    SplashScreen.hideAsync();

    const inAuthGroup = segments[0] === '(auth)';
    const isOnboarding = segments[0] === 'onboarding';
    const isPersonalOnboarding = segments[0] === 'personalized-onboarding';

    if (!hasCompletedOnboarding && !user && !isOnboarding) {
      // First launch: the onboarding questions come before sign-in
      router.replace('/onboarding');
    } else if (hasCompletedOnboarding && !user && !inAuthGroup) {
      // If onboarded but not logged in, go to sign-in
      router.replace('/(auth)/sign-in');
    } else if (needsAccountSetup && !isPersonalOnboarding) {
      // hasCompletedPersonalOnboarding is tri-state: null (unresolved), true, false.
      // === false is intentional: only redirect when Firestore has confirmed the user hasn't
      // completed onboarding. null (timeout/unresolved) must NOT trigger a redirect.
      router.replace('/personalized-onboarding');
    } else if (user && (inAuthGroup || isOnboarding)) {
      // If logged in and in auth/onboarding, go to preferred launch screen
      const destination = preferences?.defaultLaunchScreen || '/(tabs)/home';
      router.replace(destination as any);
    }
  }, [
    user,
    loading,
    hasCompletedOnboarding,
    needsAccountSetup,
    segments,
    router,
    isLanguageReady,
    isRegionReady,
    isAccentReady,
    fontsReady,
    preferences,
    preferencesLoading,
  ]);

  if (debugTimeoutTriggered && debugSnapshot) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: COLORS.background,
          justifyContent: 'center',
          paddingHorizontal: 20,
          gap: 12,
        }}
      >
        <Text style={{ color: COLORS.text, fontSize: 20, fontFamily: FONT_FAMILY.bold }}>
          Debug: App Stuck Loading
        </Text>
        <Text style={{ color: COLORS.textSecondary }}>
          Snapshot captured after {READ_OPTIMIZATION_FLAGS.debugInitTimeoutMs}ms
        </Text>
        <Text
          selectable
          style={{
            color: COLORS.text,
            fontSize: 12,
            fontFamily: Platform.select({
              ios: 'Menlo',
              android: 'monospace',
              default: 'monospace',
            }),
          }}
        >
          {JSON.stringify(debugSnapshot, null, 2)}
        </Text>
        <Button
          title="Force Continue (Debug)"
          onPress={() => {
            setDebugForceContinue(true);
            setDebugTimeoutTriggered(false);
          }}
        />
        <Button
          title="Reload App"
          onPress={async () => {
            try {
              if (Platform.OS === 'web' && typeof window !== 'undefined') {
                window.location.reload();
                return;
              }
              const updatesModule = await import('expo-updates');
              await updatesModule.reloadAsync();
            } catch (error) {
              console.error('[RootLayout] Failed to reload app from debug panel', error);
            }
          }}
        />
      </View>
    );
  }

  const shouldBlockRender = isInitializing && !debugForceContinue;
  if (shouldBlockRender) {
    if (__DEV__ && READ_OPTIMIZATION_FLAGS.debugInitGateLogs) {
      console.log('[RootLayout] BLOCKING RENDER - Init gate active', {
        gateReasons,
        user: user?.uid ?? 'none',
        timestamp: Date.now(),
      });
    }

    return <AppShellLoading accentColor={accentColor} />;
  }

  return (
    <>
      <StatusBar style="light" backgroundColor={COLORS.background} translucent={false} />

      <Stack screenOptions={BASE_STACK_SCREEN_OPTIONS}>
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
        <Stack.Screen name="onboarding" options={{ headerShown: false, gestureEnabled: false }} />
        <Stack.Screen
          name="personalized-onboarding"
          options={{ headerShown: false, gestureEnabled: false }}
        />
      </Stack>
    </>
  );
}

function RootLayoutNav() {
  const {
    loading,
    user,
    hasCompletedOnboarding,
    hasCompletedPersonalOnboarding,
    needsOnboardingSetup,
  } = useAuth();
  // Same cached preferences query the rest of the app uses (30m stale,
  // deduped by query key) — only read here to thread the talk-shows toggle
  // into background widget syncs. No extra network in steady state.
  const { preferences: rootPreferences } = usePreferences();
  const preferred24HourClock = rootPreferences?.use24HourTime;
  // Clock times are formatted outside React, so hand them the 24-hour time preference.
  useEffect(() => {
    setPreferred24HourClock(preferred24HourClock);
  }, [preferred24HourClock]);
  const { isLanguageReady } = useLanguage();
  const { isRegionReady } = useRegion();
  const { accentColor, isAccentReady } = useAccentColor();
  const segments = useSegments();
  const router = useRouter();
  const persistedQuerySyncController = usePersistedQuerySync();
  const previousUidRef = useRef<string | null>(user?.uid ?? null);
  const authTransitionCleanupRef = useRef<Promise<void>>(Promise.resolve());
  const authTransitionCleanupSequenceRef = useRef(0);
  const appStateRef = useRef<AppStateStatus>(AppState?.currentState ?? 'active');
  const [isAuthTransitioning, setIsAuthTransitioning] = useState(false);
  const hasInitializedReviewSessionRef = useRef(false);

  const currentUid = user?.uid ?? null;
  const previousUid = previousUidRef.current;
  const isSignOut = !!previousUid && !currentUid;
  const isAccountSwitch = !!previousUid && !!currentUid && previousUid !== currentUid;
  const shouldBlockForAuthTransition = isAuthTransitioning || isSignOut || isAccountSwitch;

  // Initialize review prompt session counter once per cold start.
  // Lives in RootLayoutNav (not ResolvedRootLayoutNav) so auth transitions
  // — which unmount ResolvedRootLayoutNav — cannot reset the guard ref.
  // Gated on initialization state so it only fires after all startup gates clear.
  useEffect(() => {
    if (hasInitializedReviewSessionRef.current) {
      return;
    }

    if (
      loading ||
      hasCompletedOnboarding === null ||
      !isLanguageReady ||
      !isRegionReady ||
      !isAccentReady
    ) {
      return;
    }

    hasInitializedReviewSessionRef.current = true;
    void initializeReviewSession();
  }, [loading, hasCompletedOnboarding, isLanguageReady, isRegionReady, isAccentReady]);

  useQuickActions();
  useWidgetAutoSync(user?.uid ?? null, !!rootPreferences?.hideTalkShowsAndAwards);
  useSpoilerSafeReminders(user && !user.isAnonymous ? user.uid : null);
  useNewAccountDeviceDefaults(user && !user.isAnonymous ? user.uid : null);
  useOnboardingAnswersRetry(loading || !user || user.isAnonymous ? null : user.uid);

  // Handle notification taps
  useEffect(() => {
    const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = response.notification.request.content.data;

      if (data.type === 'reminder' && data.mediaType && data.mediaId) {
        // Navigate to movie detail screen
        // Use timeout to ensure navigation is ready
        setTimeout(() => {
          router.push(`/(tabs)/home/${data.mediaType}/${data.mediaId}` as any);
        }, 100);
      }

      if (data.type === 'onboarding_reengagement') {
        const stepIndex = typeof data.stepIndex === 'number' ? data.stepIndex : 0;
        const stepId = ONBOARDING_STEPS[stepIndex]?.id ?? 'unknown';
        // Opening the app is enough: the questions reopen where they were left.
        void trackOnboardingReengagementTapped({ stepIndex, stepId });
      }
    });

    return () => subscription.remove();
  }, [router]);

  // Initialize reminder sync on app launch
  useEffect(() => {
    if (!READ_OPTIMIZATION_FLAGS.enableStartupReminderSync) {
      return;
    }

    initializeReminderSync().catch((error) => {
      console.error('[reminderSync] Failed to initialize', error);
    });
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'android') return;

    Notifications.setNotificationChannelAsync('default', {
      name: i18n.t('notifications.channelName'),
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: accentColor,
      sound: 'default',
    }).catch((error) => {
      console.error('[NotificationChannel] Failed to create default channel', error);
    });
  }, [accentColor]);

  useEffect(() => {
    const authChanged = previousUid !== currentUid;

    if (authChanged) {
      const context = `auth-transition:${previousUid ?? 'none'}->${currentUid ?? 'none'}`;
      logFirestoreReadAuditReport(context);
      logReadAuditSessionReport(context);
    }

    if (isSignOut || isAccountSwitch) {
      const cleanupSequence = authTransitionCleanupSequenceRef.current + 1;
      authTransitionCleanupSequenceRef.current = cleanupSequence;
      setIsAuthTransitioning(true);

      authTransitionCleanupRef.current = authTransitionCleanupRef.current
        .catch(() => undefined)
        .then(async () => {
          let syncPaused = false;

          try {
            await persistedQuerySyncController.pause();
            syncPaused = true;

            const canSkipAuthTransitionCacheClear =
              READ_OPTIMIZATION_FLAGS.debugDisableAuthTransitionCacheClear &&
              process.env.NODE_ENV !== 'production';

            if (canSkipAuthTransitionCacheClear) {
              if (READ_OPTIMIZATION_FLAGS.debugInitGateLogs) {
                console.log('[RootLayout] queryClient.clear() skipped by debug flag', {
                  previousUid,
                  currentUid,
                });
              }
            } else if (typeof (queryClient as { clear?: () => void }).clear === 'function') {
              queryClient.clear();
            }

            await clearPersistedQueryCache();
          } catch (error) {
            console.error(
              '[RootLayout] Failed to clear persisted query cache during auth transition:',
              {
                error,
                previousUid,
                currentUid,
              }
            );
          } finally {
            resetClientReadState();

            if (authTransitionCleanupSequenceRef.current === cleanupSequence) {
              startReadAuditSession(currentUid ?? undefined);
              if (syncPaused) {
                persistedQuerySyncController.resume();
              }
              setIsAuthTransitioning(false);
            }
          }
        });
    }

    if (!authChanged && !getReadAuditSessionReport()) {
      startReadAuditSession(currentUid ?? undefined);
    }

    previousUidRef.current = currentUid;
  }, [currentUid, isAccountSwitch, isSignOut, persistedQuerySyncController, previousUid]);

  // Cancel a pending "finish setup" reminder on cold start
  useEffect(() => {
    void cancelOnboardingReminder();
  }, []);

  useEffect(() => {
    if (READ_OPTIMIZATION_FLAGS.debugDisableAppStateAuditLogging) {
      return;
    }

    if (!AppState?.addEventListener) {
      return;
    }

    const subscription = AppState.addEventListener('change', (nextState) => {
      const previousState = appStateRef.current;
      const isBackgroundTransition =
        previousState === 'active' && (nextState === 'inactive' || nextState === 'background');
      const isForegroundTransition =
        (previousState === 'inactive' || previousState === 'background') && nextState === 'active';

      if (isBackgroundTransition) {
        logFirestoreReadAuditReport('app-background');
        logReadAuditSessionReport('app-background');
      }

      if (isForegroundTransition) {
        void cancelOnboardingReminder();
        logFirestoreReadAuditReport('app-foreground');
        logReadAuditSessionReport('app-foreground');
      }

      appStateRef.current = nextState;
    });

    return () => subscription.remove();
  }, []);

  if (shouldBlockForAuthTransition) {
    return <AppShellLoading accentColor={accentColor} />;
  }

  return (
    <ResolvedRootLayoutNav
      accentColor={accentColor}
      hasCompletedOnboarding={hasCompletedOnboarding}
      hasCompletedPersonalOnboarding={hasCompletedPersonalOnboarding}
      isAccentReady={isAccentReady}
      isLanguageReady={isLanguageReady}
      isRegionReady={isRegionReady}
      loading={loading}
      needsOnboardingSetup={needsOnboardingSetup}
      router={router}
      segments={segments}
      user={user}
    />
  );
}

export default function RootLayout() {
  useEffect(() => {
    void initializeAnalytics();
    void configureRevenueCat().catch((error) => {
      console.error('[RootLayout] RevenueCat configuration failed', error);
    });
  }, []);

  return (
    <ErrorBoundary
      onError={() => {
        void recordNegativeEvent();
      }}
    >
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <QueryCacheBootstrap>
            <GuestAccessProvider>
              <PremiumProvider>
                <TraktProvider>
                  <LanguageProvider>
                    <RegionProvider>
                      <AccentColorProvider>
                        <GestureHandlerRootView
                          style={{ flex: 1, backgroundColor: COLORS.background }}
                        >
                          <UpdateRequiredGate>
                            <DeepLinkHandler />
                            <RootLayoutNav />
                          </UpdateRequiredGate>
                        </GestureHandlerRootView>
                      </AccentColorProvider>
                    </RegionProvider>
                  </LanguageProvider>
                </TraktProvider>
              </PremiumProvider>
            </GuestAccessProvider>
          </QueryCacheBootstrap>
        </AuthProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
