// Saved Premium settings apply (the user has Premium) unless a test says otherwise.
let mockPremiumSettingsActive = true;
jest.mock('@/src/hooks/usePremiumSettingsActive', () => ({
  usePremiumSettingsActive: () => mockPremiumSettingsActive,
}));

import React from 'react';
import { act, render, waitFor } from '@testing-library/react-native';

let mockSegments: string[] = ['(tabs)', 'home'];
const mockReplace = jest.fn();
const mockTrackScreen = jest.fn();
const mockInitializeAnalytics = jest.fn(() => Promise.resolve());
const mockQueryClientClear = jest.fn();
const mockReactQueryDehydrate = jest.fn((queryClient?: unknown) => ({
  dehydratedFromClientId: (queryClient as { __id?: number } | undefined)?.__id ?? null,
}));
const mockReactQueryHydrate = jest.fn();
const mockClearPersistedQueryCache = jest.fn(() => Promise.resolve());
const mockHydratePersistedQueryCache = jest.fn(
  (_queryClient?: unknown, _expectedOwnerId?: string | null) => Promise.resolve(true)
);
const mockPausePersistedQuerySync = jest.fn(() => Promise.resolve());
const mockResumePersistedQuerySync = jest.fn();
const mockDisposePersistedQuerySync = jest.fn(() => Promise.resolve());
const mockCreatePersistedQueryCacheSyncController = jest.fn(
  (
    _queryClient?: unknown,
    _options?: {
      getOwnerId: () => string | null;
    }
  ) => ({
    pause: mockPausePersistedQuerySync,
    resume: mockResumePersistedQuerySync,
    dispose: mockDisposePersistedQuerySync,
  })
);
const mockClearFirestoreReadAuditEvents = jest.fn();
const mockLogFirestoreReadAuditReport = jest.fn();
const mockResetReadBudgetForSession = jest.fn();
const mockClearReadAuditSession = jest.fn();
const mockLogReadAuditSessionReport = jest.fn();
const mockStartReadAuditSession = jest.fn();
let mockReadAuditSessionReport: Record<string, unknown> | null = null;
let mockDebugInitGateLogs = false;
let mockDebugEnableTimeoutEscapeHatch = false;
let mockDebugInitTimeoutMs = 5000;
let mockEnableStartupReminderSync = false;
let mockDebugDisableAuthTransitionCacheClear = false;
let mockDebugDisableAppStateAuditLogging = false;
let nextMockQueryClientId = 0;
const originalNodeEnv = process.env.NODE_ENV;

const createMockQueryClient = () => {
  let instance: { __id: number; clear: jest.Mock; getQueryCache: () => unknown };
  instance = {
    __id: ++nextMockQueryClientId,
    clear: jest.fn(() => mockQueryClientClear(instance)),
    getQueryCache: () => ({
      subscribe: jest.fn(() => jest.fn()),
    }),
  };
  return instance;
};

const setNodeEnv = (value: string | undefined) => {
  Object.defineProperty(process.env, 'NODE_ENV', {
    value,
    configurable: true,
    enumerable: true,
    writable: true,
  });
};

const flushMicrotasks = async () => {
  await Promise.resolve();
  await Promise.resolve();
};

const createDeferred = <T,>() => {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });

  return { promise, resolve, reject };
};

const mockAuthState = {
  user: null as null | { uid?: string; isAnonymous?: boolean },
  loading: false,
  hasCompletedOnboarding: true as boolean | null,
  hasCompletedPersonalOnboarding: null as boolean | null,
  needsOnboardingSetup: false,
};

const mockPreferencesState = {
  preferences: { defaultLaunchScreen: '/(tabs)/home' },
  isLoading: false,
};

jest.mock('react-native-screens', () => ({
  enableScreens: jest.fn(),
}));

jest.mock('expo-splash-screen', () => ({
  preventAutoHideAsync: jest.fn(),
  hideAsync: jest.fn(),
}));

jest.mock('expo-font', () => ({
  useFonts: () => [true, null],
  loadAsync: jest.fn(() => Promise.resolve()),
  isLoaded: jest.fn(() => true),
}));

jest.mock('expo-status-bar', () => ({
  StatusBar: () => null,
}));

jest.mock('react-native-gesture-handler', () => ({
  GestureHandlerRootView: ({ children }: { children: React.ReactNode }) => children,
}));

jest.mock('@tanstack/react-query', () => ({
  QueryClient: jest.fn(() => createMockQueryClient()),
  QueryClientProvider: ({ children }: { children: React.ReactNode }) => children,
  dehydrate: (...args: unknown[]) => mockReactQueryDehydrate(...args),
  hydrate: (...args: unknown[]) => mockReactQueryHydrate(...args),
}));

jest.mock('@/src/config/readOptimization', () => ({
  READ_OPTIMIZATION_FLAGS: {
    get debugInitGateLogs() {
      return mockDebugInitGateLogs;
    },
    get debugEnableTimeoutEscapeHatch() {
      return mockDebugEnableTimeoutEscapeHatch;
    },
    get debugInitTimeoutMs() {
      return mockDebugInitTimeoutMs;
    },
    get enableStartupReminderSync() {
      return mockEnableStartupReminderSync;
    },
    get debugDisableAuthTransitionCacheClear() {
      return mockDebugDisableAuthTransitionCacheClear;
    },
    get debugDisableAppStateAuditLogging() {
      return mockDebugDisableAppStateAuditLogging;
    },
  },
}));

jest.mock('expo-router', () => {
  const React = require('react');
  const Stack = ({ children }: { children: React.ReactNode }) =>
    React.createElement(React.Fragment, null, children);
  Stack.Screen = () => null;

  return {
    useRouter: () => ({
      replace: mockReplace,
      push: jest.fn(),
      back: jest.fn(),
    }),
    useSegments: () => mockSegments,
    Stack,
  };
});

jest.mock('@/src/context/auth', () => ({
  AuthProvider: ({ children }: { children: React.ReactNode }) => children,
  useAuth: () => mockAuthState,
}));

jest.mock('@/src/hooks/usePreferences', () => ({
  usePreferences: () => mockPreferencesState,
}));

jest.mock('@/src/context/LanguageProvider', () => ({
  LanguageProvider: ({ children }: { children: React.ReactNode }) => children,
  useLanguage: () => ({ isLanguageReady: true }),
}));

jest.mock('@/src/context/RegionProvider', () => ({
  RegionProvider: ({ children }: { children: React.ReactNode }) => children,
  useRegion: () => ({ isRegionReady: true }),
}));

jest.mock('@/src/context/AccentColorProvider', () => ({
  AccentColorProvider: ({ children }: { children: React.ReactNode }) => children,
  useAccentColor: () => ({ accentColor: '#ff0000', isAccentReady: true }),
}));

jest.mock('@/src/context/PremiumContext', () => ({
  PremiumProvider: ({ children }: { children: React.ReactNode }) => children,
}));

jest.mock('@/src/context/TraktContext', () => ({
  TraktProvider: ({ children }: { children: React.ReactNode }) => children,
}));

jest.mock('@/src/hooks/useDeepLinking', () => ({
  useDeepLinking: jest.fn(),
}));

jest.mock('@/src/hooks/useQuickActions', () => ({
  useQuickActions: jest.fn(),
}));

jest.mock('@/src/hooks/useOnboardingAnswersRetry', () => ({
  useOnboardingAnswersRetry: jest.fn(),
}));

jest.mock('@/src/utils/reminderSync', () => ({
  initializeReminderSync: jest.fn(() => Promise.resolve()),
}));

jest.mock('@/src/services/analytics', () => ({
  getAnalyticsScreenName: (segments: string[]) =>
    segments.filter((segment) => !segment.startsWith('(') && segment !== 'index').join('/') || null,
  initializeAnalytics: () => mockInitializeAnalytics(),
  trackScreen: (...args: unknown[]) => mockTrackScreen(...args),
}));

jest.mock('@/src/services/firestoreReadAudit', () => ({
  clearFirestoreReadAuditEvents: () => mockClearFirestoreReadAuditEvents(),
  logFirestoreReadAuditReport: (...args: unknown[]) => mockLogFirestoreReadAuditReport(...args),
}));

jest.mock('@/src/services/ReadBudgetGuard', () => ({
  resetReadBudgetForSession: () => mockResetReadBudgetForSession(),
}));

jest.mock('@/src/services/revenueCat', () => ({
  configureRevenueCat: jest.fn(() => Promise.resolve(false)),
}));

jest.mock('@/src/services/queryCachePersistence', () => ({
  clearPersistedQueryCache: () => mockClearPersistedQueryCache(),
  createPersistedQueryCacheSyncController: (
    queryClient: unknown,
    options: { getOwnerId: () => string | null }
  ) => mockCreatePersistedQueryCacheSyncController(queryClient, options),
  hydratePersistedQueryCache: (queryClient: unknown, expectedOwnerId: string | null) =>
    mockHydratePersistedQueryCache(queryClient, expectedOwnerId),
}));

jest.mock('@/src/i18n', () => ({
  t: jest.fn(() => 'Notifications'),
}));

jest.mock('@/src/utils/readAuditCollector', () => ({
  clearReadAuditSession: () => mockClearReadAuditSession(),
  getReadAuditSessionReport: () => mockReadAuditSessionReport,
  logReadAuditSessionReport: (...args: unknown[]) => mockLogReadAuditSessionReport(...args),
  startReadAuditSession: (...args: unknown[]) => mockStartReadAuditSession(...args),
}));

jest.mock('@/src/components/DeepLinkHandler', () => ({
  DeepLinkHandler: () => null,
}));

import RootLayout from '@/app/_layout';

beforeAll(() => {
  global.requestAnimationFrame = (cb: FrameRequestCallback) => {
    cb(0);
    return 0;
  };
});

afterAll(() => {
  // @ts-expect-error - cleanup test shim
  delete global.requestAnimationFrame;
});

describe('RootLayout routing', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    setNodeEnv(originalNodeEnv);
    mockSegments = ['(tabs)', 'home'];
    mockAuthState.user = null;
    mockAuthState.loading = false;
    mockAuthState.hasCompletedOnboarding = true;
    mockAuthState.hasCompletedPersonalOnboarding = null;
    mockAuthState.needsOnboardingSetup = false;
    mockPreferencesState.preferences = { defaultLaunchScreen: '/(tabs)/home' };
    mockPreferencesState.isLoading = false;
    mockReadAuditSessionReport = null;
    mockDebugInitGateLogs = false;
    mockDebugEnableTimeoutEscapeHatch = false;
    mockDebugInitTimeoutMs = 5000;
    mockEnableStartupReminderSync = false;
    mockDebugDisableAuthTransitionCacheClear = false;
    mockDebugDisableAppStateAuditLogging = false;
    mockClearPersistedQueryCache.mockResolvedValue(undefined);
    mockHydratePersistedQueryCache.mockResolvedValue(true);
    mockPausePersistedQuerySync.mockResolvedValue(undefined);
    mockDisposePersistedQuerySync.mockResolvedValue(undefined);
    mockCreatePersistedQueryCacheSyncController.mockReturnValue({
      pause: mockPausePersistedQuerySync,
      resume: mockResumePersistedQuerySync,
      dispose: mockDisposePersistedQuerySync,
    });
  });

  afterEach(() => {
    setNodeEnv(originalNodeEnv);
  });

  it('redirects to onboarding when onboarding is incomplete', async () => {
    mockAuthState.hasCompletedOnboarding = false;
    mockSegments = ['(tabs)', 'home'];

    render(<RootLayout />);

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith('/onboarding');
    });
    expect(mockTrackScreen).not.toHaveBeenCalled();
  });

  it('never sends a signed-in user to the first-launch questions', async () => {
    mockAuthState.user = { uid: 'user-1' };
    mockAuthState.hasCompletedOnboarding = false;
    mockAuthState.hasCompletedPersonalOnboarding = true;

    render(<RootLayout />);

    await waitFor(() => expect(mockTrackScreen).toHaveBeenCalled());
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it.each([
    ['its onboarding answers are being saved', { needsOnboardingSetup: true, done: true }],
    ['the paywall is due (reverse trial off)', { needsOnboardingSetup: false, done: false }],
  ])('sends a new account to the setup screen when %s', async (_why, state) => {
    mockAuthState.user = { uid: 'user-1' };
    mockAuthState.needsOnboardingSetup = state.needsOnboardingSetup;
    mockAuthState.hasCompletedPersonalOnboarding = state.done;
    mockSegments = ['(auth)', 'sign-in'];

    render(<RootLayout />);

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/personalized-onboarding'));
    expect(mockReplace).not.toHaveBeenCalledWith('/(tabs)/home');
  });

  it('redirects to sign-in when onboarded but not authenticated', async () => {
    mockAuthState.hasCompletedOnboarding = true;
    mockAuthState.user = null;
    mockSegments = ['(tabs)', 'home'];

    render(<RootLayout />);

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith('/(auth)/sign-in');
    });
    expect(mockTrackScreen).not.toHaveBeenCalled();
  });

  it('redirects authenticated users in auth flow to preferred launch screen', async () => {
    mockAuthState.hasCompletedOnboarding = true;
    mockAuthState.user = { uid: 'user-1' };
    mockSegments = ['(auth)', 'sign-in'];
    mockPreferencesState.preferences = { defaultLaunchScreen: '/(tabs)/stats' };

    render(<RootLayout />);

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith('/(tabs)/stats');
    });
    expect(mockTrackScreen).not.toHaveBeenCalled();
  });

  it('redirects to sign-in when auth transitions from authenticated to unauthenticated on tabs', async () => {
    mockAuthState.hasCompletedOnboarding = true;
    mockAuthState.user = { uid: 'user-1' };
    mockSegments = ['(tabs)', 'home'];

    const { rerender } = render(<RootLayout />);

    await waitFor(() => {
      expect(mockTrackScreen).toHaveBeenCalledWith(['(tabs)', 'home']);
    });
    expect(mockReplace).not.toHaveBeenCalled();

    mockAuthState.user = null;
    rerender(<RootLayout />);

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith('/(auth)/sign-in');
    });
  });

  it('waits for auth loading to settle before hydrating persisted query cache', async () => {
    mockAuthState.loading = true;
    mockAuthState.user = { uid: 'user-1', isAnonymous: false };

    const { rerender } = render(<RootLayout />);

    expect(mockHydratePersistedQueryCache).not.toHaveBeenCalled();
    expect(mockResumePersistedQuerySync).not.toHaveBeenCalled();

    mockAuthState.loading = false;
    rerender(<RootLayout />);

    await waitFor(() => {
      expect(mockHydratePersistedQueryCache).toHaveBeenCalledWith(expect.anything(), 'user-1');
    });
    await waitFor(() => {
      expect(mockResumePersistedQuerySync).toHaveBeenCalledTimes(1);
    });
  });

  it('drops stale bootstrap hydration results when auth changes before hydration finishes', async () => {
    const userAHydration = createDeferred<boolean>();
    const userBHydration = createDeferred<boolean>();
    mockAuthState.user = { uid: 'user-a', isAnonymous: false };
    mockReadAuditSessionReport = { sessionId: 'existing-session' };
    mockHydratePersistedQueryCache.mockImplementation((_queryClient, expectedOwnerId) => {
      if (expectedOwnerId === 'user-a') {
        return userAHydration.promise;
      }

      if (expectedOwnerId === 'user-b') {
        return userBHydration.promise;
      }

      return Promise.resolve(false);
    });

    const { rerender } = render(<RootLayout />);

    await waitFor(() => {
      expect(mockHydratePersistedQueryCache).toHaveBeenCalledWith(expect.anything(), 'user-a');
    });

    const bootstrapClientA = mockHydratePersistedQueryCache.mock.calls[0]?.[0] as { __id: number };
    const sharedQueryClient = mockCreatePersistedQueryCacheSyncController.mock.calls[0]?.[0] as {
      __id: number;
    };

    mockAuthState.user = { uid: 'user-b', isAnonymous: false };
    rerender(<RootLayout />);

    await waitFor(() => {
      expect(mockHydratePersistedQueryCache).toHaveBeenCalledWith(expect.anything(), 'user-b');
    });

    const bootstrapClientB = mockHydratePersistedQueryCache.mock.calls[1]?.[0] as { __id: number };

    expect(bootstrapClientA).toBeDefined();
    expect(bootstrapClientB).toBeDefined();
    expect(bootstrapClientB).not.toBe(bootstrapClientA);
    expect(bootstrapClientA).not.toBe(sharedQueryClient);
    expect(bootstrapClientB).not.toBe(sharedQueryClient);

    mockReactQueryDehydrate.mockClear();
    mockReactQueryHydrate.mockClear();
    mockResumePersistedQuerySync.mockClear();

    await act(async () => {
      userAHydration.resolve(true);
      await flushMicrotasks();
    });

    expect(mockReactQueryDehydrate).not.toHaveBeenCalled();
    expect(mockReactQueryHydrate).not.toHaveBeenCalled();
    expect(mockResumePersistedQuerySync).not.toHaveBeenCalled();

    await act(async () => {
      userBHydration.resolve(true);
      await flushMicrotasks();
    });

    expect(mockReactQueryDehydrate).toHaveBeenCalledWith(bootstrapClientB);
    expect(mockReactQueryHydrate).toHaveBeenCalledWith(sharedQueryClient, {
      dehydratedFromClientId: bootstrapClientB.__id,
    });
    expect(mockResumePersistedQuerySync).toHaveBeenCalledTimes(1);
  });

  it('tracks a settled screen only once across rerenders', async () => {
    mockAuthState.user = { uid: 'user-1' };
    mockSegments = ['(tabs)', 'discover'];

    const { rerender } = render(<RootLayout />);

    await waitFor(() => {
      expect(mockTrackScreen).toHaveBeenCalledWith(['(tabs)', 'discover']);
    });

    rerender(<RootLayout />);

    await waitFor(() => {
      expect(mockTrackScreen).toHaveBeenCalledTimes(1);
    });
  });

  it('logs persisted cache clear failures without interrupting auth transition cleanup', async () => {
    const consoleSpy = jest.spyOn(console, 'error').mockImplementation();
    mockAuthState.user = { uid: 'user-1' };
    mockSegments = ['(tabs)', 'home'];
    mockClearPersistedQueryCache.mockRejectedValueOnce(new Error('persist clear failed'));

    const { rerender } = render(<RootLayout />);

    await waitFor(() => {
      expect(mockTrackScreen).toHaveBeenCalledWith(['(tabs)', 'home']);
    });

    mockAuthState.user = null;
    rerender(<RootLayout />);

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith('/(auth)/sign-in');
    });

    expect(mockClearPersistedQueryCache).toHaveBeenCalledTimes(1);

    await waitFor(() => {
      expect(consoleSpy).toHaveBeenCalledWith(
        '[RootLayout] Failed to clear persisted query cache during auth transition:',
        expect.objectContaining({
          error: expect.any(Error),
          previousUid: 'user-1',
          currentUid: null,
        })
      );
    });

    consoleSpy.mockRestore();
  });

  it('pauses sync before clearing persisted cache during auth transitions', async () => {
    let resolvePause: (() => void) | null = null;
    mockAuthState.user = { uid: 'user-1' };
    mockSegments = ['(tabs)', 'home'];
    mockPausePersistedQuerySync.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolvePause = resolve;
        })
    );

    const { rerender } = render(<RootLayout />);

    await waitFor(() => {
      expect(mockTrackScreen).toHaveBeenCalledWith(['(tabs)', 'home']);
    });

    mockResumePersistedQuerySync.mockClear();
    mockAuthState.user = { uid: 'user-2' };
    rerender(<RootLayout />);

    await waitFor(() => {
      expect(mockPausePersistedQuerySync).toHaveBeenCalledTimes(1);
    });
    expect(mockQueryClientClear).not.toHaveBeenCalled();
    expect(mockClearPersistedQueryCache).not.toHaveBeenCalled();

    await act(async () => {
      resolvePause?.();
      await flushMicrotasks();
    });

    await waitFor(() => {
      expect(mockClearPersistedQueryCache).toHaveBeenCalledTimes(1);
    });
  });

  it('starts a new read-audit session only after auth transition cleanup resets client state', async () => {
    const clearDeferred = createDeferred<void>();
    mockAuthState.user = { uid: 'user-1' };
    mockReadAuditSessionReport = { sessionId: 'existing-session' };
    mockClearPersistedQueryCache.mockImplementationOnce(() => clearDeferred.promise);

    const { rerender } = render(<RootLayout />);

    await waitFor(() => {
      expect(mockTrackScreen).toHaveBeenCalledWith(['(tabs)', 'home']);
    });

    mockStartReadAuditSession.mockClear();
    mockClearFirestoreReadAuditEvents.mockClear();
    mockClearReadAuditSession.mockClear();
    mockResetReadBudgetForSession.mockClear();
    mockResumePersistedQuerySync.mockClear();

    mockAuthState.user = null;
    rerender(<RootLayout />);

    await waitFor(() => {
      expect(mockClearPersistedQueryCache).toHaveBeenCalledTimes(1);
    });

    expect(mockStartReadAuditSession).not.toHaveBeenCalled();

    await act(async () => {
      clearDeferred.resolve(undefined);
      await flushMicrotasks();
    });

    await waitFor(() => {
      expect(mockStartReadAuditSession).toHaveBeenCalledWith(undefined);
    });

    expect(mockClearFirestoreReadAuditEvents).toHaveBeenCalledTimes(1);
    expect(mockClearReadAuditSession).toHaveBeenCalledTimes(1);
    expect(mockResetReadBudgetForSession).toHaveBeenCalledTimes(1);
    expect(mockStartReadAuditSession.mock.invocationCallOrder[0]).toBeGreaterThan(
      mockClearFirestoreReadAuditEvents.mock.invocationCallOrder[0] ?? 0
    );
    expect(mockStartReadAuditSession.mock.invocationCallOrder[0]).toBeGreaterThan(
      mockClearReadAuditSession.mock.invocationCallOrder[0] ?? 0
    );
    expect(mockStartReadAuditSession.mock.invocationCallOrder[0]).toBeGreaterThan(
      mockResetReadBudgetForSession.mock.invocationCallOrder[0] ?? 0
    );
    expect(mockResumePersistedQuerySync.mock.invocationCallOrder[0]).toBeGreaterThan(
      mockStartReadAuditSession.mock.invocationCallOrder[0] ?? 0
    );
  });

  it('starts a read-audit session during non-transition renders when no session exists', async () => {
    mockAuthState.user = null;
    mockReadAuditSessionReport = null;

    render(<RootLayout />);

    await waitFor(() => {
      expect(mockStartReadAuditSession).toHaveBeenCalledWith(undefined);
    });
  });

  it('still clears the shared query client in production when the debug bypass flag is enabled', async () => {
    mockAuthState.user = { uid: 'user-1' };
    mockReadAuditSessionReport = { sessionId: 'existing-session' };
    mockDebugDisableAuthTransitionCacheClear = true;
    setNodeEnv('production');

    const { rerender } = render(<RootLayout />);

    await waitFor(() => {
      expect(mockTrackScreen).toHaveBeenCalledWith(['(tabs)', 'home']);
    });

    mockQueryClientClear.mockClear();

    mockAuthState.user = null;
    rerender(<RootLayout />);

    await waitFor(() => {
      expect(mockQueryClientClear).toHaveBeenCalledTimes(1);
    });
  });

  it('resumes sync only after persisted cache clear completes', async () => {
    let resolveClear: (() => void) | null = null;
    mockAuthState.user = { uid: 'user-1' };
    mockSegments = ['(tabs)', 'home'];
    mockClearPersistedQueryCache.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveClear = resolve;
        })
    );

    const { rerender } = render(<RootLayout />);

    await waitFor(() => {
      expect(mockTrackScreen).toHaveBeenCalledWith(['(tabs)', 'home']);
    });

    mockResumePersistedQuerySync.mockClear();
    mockAuthState.user = null;
    rerender(<RootLayout />);

    await waitFor(() => {
      expect(mockClearPersistedQueryCache).toHaveBeenCalledTimes(1);
    });
    expect(mockResumePersistedQuerySync).not.toHaveBeenCalled();

    await act(async () => {
      resolveClear?.();
      await flushMicrotasks();
    });

    await waitFor(() => {
      expect(mockResumePersistedQuerySync).toHaveBeenCalledTimes(1);
    });
  });

  it('keeps auth transition redirects blocked until cleanup resumes sync', async () => {
    let resolveClear: (() => void) | null = null;
    mockAuthState.user = { uid: 'user-1' };
    mockSegments = ['(tabs)', 'home'];
    mockClearPersistedQueryCache.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveClear = resolve;
        })
    );

    const { rerender } = render(<RootLayout />);

    await waitFor(() => {
      expect(mockTrackScreen).toHaveBeenCalledWith(['(tabs)', 'home']);
    });

    mockReplace.mockClear();
    mockResumePersistedQuerySync.mockClear();
    mockAuthState.user = null;
    rerender(<RootLayout />);

    await waitFor(() => {
      expect(mockClearPersistedQueryCache).toHaveBeenCalledTimes(1);
    });

    expect(mockReplace).not.toHaveBeenCalled();

    await act(async () => {
      resolveClear?.();
      await flushMicrotasks();
    });

    await waitFor(() => {
      expect(mockResumePersistedQuerySync).toHaveBeenCalledTimes(1);
      expect(mockReplace).toHaveBeenCalledWith('/(auth)/sign-in');
    });
  });

  it('does not resume sync early when auth cleanup transitions overlap', async () => {
    const clearResolvers: Array<() => void> = [];
    mockAuthState.user = { uid: 'user-1' };
    mockSegments = ['(tabs)', 'home'];
    mockClearPersistedQueryCache.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          clearResolvers.push(resolve);
        })
    );

    const { rerender } = render(<RootLayout />);

    await waitFor(() => {
      expect(mockTrackScreen).toHaveBeenCalledWith(['(tabs)', 'home']);
    });

    mockResumePersistedQuerySync.mockClear();
    mockAuthState.user = { uid: 'user-2' };
    rerender(<RootLayout />);

    await waitFor(() => {
      expect(mockClearPersistedQueryCache).toHaveBeenCalledTimes(1);
    });

    mockAuthState.user = { uid: 'user-3' };
    rerender(<RootLayout />);

    expect(mockResumePersistedQuerySync).not.toHaveBeenCalled();

    await act(async () => {
      clearResolvers[0]?.();
      await flushMicrotasks();
    });

    await waitFor(() => {
      expect(mockPausePersistedQuerySync).toHaveBeenCalledTimes(2);
    });
    await waitFor(() => {
      expect(mockClearPersistedQueryCache).toHaveBeenCalledTimes(2);
    });
    expect(mockResumePersistedQuerySync).not.toHaveBeenCalled();

    await act(async () => {
      clearResolvers[1]?.();
      await flushMicrotasks();
    });

    await waitFor(() => {
      expect(mockResumePersistedQuerySync).toHaveBeenCalledTimes(1);
    });
  });

  it('does not resume persisted cache sync after bootstrap unmounts early', async () => {
    let resolveHydration: ((value: boolean) => void) | null = null;
    mockHydratePersistedQueryCache.mockImplementation(
      () =>
        new Promise<boolean>((resolve) => {
          resolveHydration = resolve;
        })
    );

    const { unmount } = render(<RootLayout />);

    await waitFor(() => {
      expect(mockHydratePersistedQueryCache).toHaveBeenCalledTimes(1);
    });

    unmount();

    await act(async () => {
      resolveHydration?.(true);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockResumePersistedQuerySync).not.toHaveBeenCalled();
  });
});
