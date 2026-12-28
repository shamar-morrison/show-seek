import { WHATS_NEW_LAST_SEEN_KEY } from '@/src/services/whatsNewService';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { onAuthStateChanged, signOut as firebaseSignOut, updateCurrentUser } from 'firebase/auth';
import { getDoc, setDoc } from 'firebase/firestore';
import React from 'react';
import { signOutGoogle } from '@/src/firebase/auth';
import { READ_OPTIMIZATION_FLAGS } from '@/src/config/readOptimization';
import { newAccountDeviceDefaultsKey } from '@/src/utils/reverseTrialStorageKeys';

// Capture the auth state callback so we can trigger it in tests
let capturedAuthCallback: ((user: any) => void) | null = null;
let mockCurrentUser: any = null;
const mockUnsubscribe = jest.fn();

// Mock firebase/auth
jest.mock('@/src/constants/whatsNew', () => ({
  CURRENT_WHATS_NEW: { id: 'test-announcement', sections: [] },
}));
jest.mock('firebase/auth', () => ({
  onAuthStateChanged: jest.fn((auth, callback) => {
    capturedAuthCallback = callback;
    return mockUnsubscribe;
  }),
  signOut: jest.fn(),
  updateCurrentUser: jest.fn(),
}));

jest.mock('@/src/firebase/auth', () => ({
  signOutGoogle: jest.fn().mockResolvedValue(undefined),
}));

// Mock the firebase config
jest.mock('@/src/firebase/config', () => ({
  auth: {
    get currentUser() {
      return mockCurrentUser;
    },
  },
}));

const mockShouldSkipPersonalOnboarding = jest.fn();
const mockMarkPersonalOnboardingSkipped = jest.fn();
jest.mock('@/src/services/reverseTrialOnboarding', () => ({
  shouldSkipPersonalOnboarding: (...args: unknown[]) => mockShouldSkipPersonalOnboarding(...args),
  markPersonalOnboardingSkipped: (...args: unknown[]) => mockMarkPersonalOnboardingSkipped(...args),
}));

// Import after mocks are set up
import { AuthProvider, useAuth } from '@/src/context/auth';

describe('AuthProvider', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    capturedAuthCallback = null;
    mockCurrentUser = null;
    (AsyncStorage.getItem as jest.Mock).mockResolvedValue(null);
    (AsyncStorage.setItem as jest.Mock).mockResolvedValue(undefined);
    (AsyncStorage.removeItem as jest.Mock).mockResolvedValue(undefined);
    (getDoc as jest.Mock).mockResolvedValue({
      data: () => ({ hasCompletedPersonalOnboarding: false }),
    });
    (setDoc as jest.Mock).mockResolvedValue(undefined);
    // Reverse trial switched off unless a test turns it on.
    mockShouldSkipPersonalOnboarding.mockResolvedValue(false);
    mockMarkPersonalOnboardingSkipped.mockResolvedValue(undefined);
  });

  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <AuthProvider>{children}</AuthProvider>
  );

  describe('refreshProfile', () => {
    const signIn = async () => {
      const mockUser = { uid: 'user-1', displayName: 'Old Name' };
      mockCurrentUser = mockUser;
      const hook = renderHook(() => useAuth(), { wrapper });
      await act(async () => {
        capturedAuthCallback?.(mockUser);
      });
      return { ...hook, mockUser };
    };

    it('exposes a new user object so memoized consumers pick up the change', async () => {
      const { result, mockUser } = await signIn();
      expect(result.current.user).toBe(mockUser);

      // Mirrors Firebase, which swaps auth.currentUser for a copy of the user.
      const copy = { uid: 'user-1', displayName: 'New Name' };
      (updateCurrentUser as jest.Mock).mockImplementationOnce(async () => {
        mockCurrentUser = copy;
      });

      await act(async () => {
        await result.current.refreshProfile();
      });

      expect(updateCurrentUser).toHaveBeenCalledWith(expect.anything(), mockUser);
      expect(result.current.user).toBe(copy);
      expect(result.current.user).not.toBe(mockUser);
    });

    it('keeps the current user and does not throw when the refresh fails', async () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
      const { result, mockUser } = await signIn();
      (updateCurrentUser as jest.Mock).mockRejectedValueOnce(new Error('offline'));

      await act(async () => {
        await expect(result.current.refreshProfile()).resolves.toBeUndefined();
      });

      expect(result.current.user).toBe(mockUser);
      warn.mockRestore();
    });

    it('still shows the new profile when saving it for the next app start fails', async () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
      const { result } = await signIn();
      // Mirrors Firebase, which assigns the copy before it writes to persistence.
      const copy = { uid: 'user-1', displayName: 'New Name' };
      (updateCurrentUser as jest.Mock).mockImplementationOnce(async () => {
        mockCurrentUser = copy;
        throw new Error('storage full');
      });

      await act(async () => {
        await result.current.refreshProfile();
      });

      expect(result.current.user).toBe(copy);
      warn.mockRestore();
    });

    it('does nothing when signed out', async () => {
      const { result } = renderHook(() => useAuth(), { wrapper });

      await act(async () => {
        await result.current.refreshProfile();
      });

      expect(updateCurrentUser).not.toHaveBeenCalled();
    });
  });

  describe('auth state subscription', () => {
    it('should update user state when onAuthStateChanged fires with user', async () => {
      const mockUser = { uid: 'test-user-123', email: 'test@example.com' };
      mockCurrentUser = mockUser;

      const { result } = renderHook(() => useAuth(), { wrapper });

      // Initially loading should be true
      expect(result.current.loading).toBe(true);

      // Simulate auth state change with a user
      await act(async () => {
        capturedAuthCallback?.(mockUser);
      });

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      expect(result.current.user).toEqual(mockUser);
      expect(AsyncStorage.setItem).toHaveBeenCalledWith('userId', mockUser.uid);
    });

    it('should update user state to null when user signs out', async () => {
      const mockUser = { uid: 'test-user-123', email: 'test@example.com' };
      mockCurrentUser = mockUser;

      const { result } = renderHook(() => useAuth(), { wrapper });

      // First, simulate user being logged in
      await act(async () => {
        capturedAuthCallback?.(mockUser);
      });

      await waitFor(() => {
        expect(result.current.user).toEqual(mockUser);
      });

      // Now simulate sign out
      await act(async () => {
        capturedAuthCallback?.(null);
      });

      expect(result.current.user).toBeNull();
      expect(AsyncStorage.removeItem).toHaveBeenCalledWith('userId');
    });

    it('should keep anonymous auth state for guest sessions', async () => {
      const anonymousUser = { uid: 'anon-1', isAnonymous: true };

      const { result } = renderHook(() => useAuth(), { wrapper });

      await act(async () => {
        capturedAuthCallback?.(anonymousUser);
      });

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      expect(result.current.user).toEqual(anonymousUser);
      expect(result.current.isGuest).toBe(true);
      expect(result.current.hasCompletedPersonalOnboarding).toBe(true);
      expect(getDoc).not.toHaveBeenCalled();
      expect(firebaseSignOut).not.toHaveBeenCalled();
      expect(AsyncStorage.setItem).toHaveBeenCalledWith('userId', anonymousUser.uid);
    });

    it('should return cached personal onboarding immediately and still refresh from Firestore', async () => {
      const mockUser = { uid: 'test-user-123', email: 'test@example.com' };
      let resolveGetDoc:
        | ((value: { data: () => { hasCompletedPersonalOnboarding: boolean } }) => void)
        | null = null;

      mockCurrentUser = mockUser;
      (AsyncStorage.getItem as jest.Mock).mockImplementation(async (key: string) => {
        if (key === 'hasCompletedPersonalOnboarding:test-user-123') {
          return 'true';
        }
        return null;
      });
      (getDoc as jest.Mock).mockImplementation(
        () =>
          new Promise<{ data: () => { hasCompletedPersonalOnboarding: boolean } }>((resolve) => {
            resolveGetDoc = resolve;
          })
      );

      const { result } = renderHook(() => useAuth(), { wrapper });

      await act(async () => {
        capturedAuthCallback?.(mockUser);
      });

      expect(result.current.user).toEqual(mockUser);
      expect(result.current.hasCompletedPersonalOnboarding).toBe(true);
      expect(result.current.loading).toBe(false);
      expect(getDoc).toHaveBeenCalledTimes(1);

      await act(async () => {
        resolveGetDoc?.({
          data: () => ({ hasCompletedPersonalOnboarding: false }),
        });
      });

      await waitFor(() => {
        expect(result.current.hasCompletedPersonalOnboarding).toBe(false);
      });
      expect(AsyncStorage.setItem).toHaveBeenCalledWith(
        'hasCompletedPersonalOnboarding:test-user-123',
        'false'
      );
    });

    it('should leave personal onboarding unresolved (null) when Firestore check times out without cache', async () => {
      jest.useFakeTimers();
      const consoleWarnSpy = jest.spyOn(console, 'warn').mockImplementation();
      const mockUser = { uid: 'test-user-123', email: 'test@example.com' };

      try {
        mockCurrentUser = mockUser;
        (getDoc as jest.Mock).mockImplementation(() => new Promise(() => {}));

        const { result } = renderHook(() => useAuth(), { wrapper });

        await act(async () => {
          capturedAuthCallback?.(mockUser);
          await Promise.resolve();
        });

        // Advance past first timeout (triggers retry)
        await act(async () => {
          jest.advanceTimersByTime(READ_OPTIMIZATION_FLAGS.initTimeoutMs);
          await Promise.resolve();
        });

        // Advance past retry timeout
        await act(async () => {
          jest.advanceTimersByTime(READ_OPTIMIZATION_FLAGS.initTimeoutMs);
          await Promise.resolve();
        });

        expect(result.current.loading).toBe(false);
        // Should be null (unresolved), not false — mirrors PremiumContext's pattern
        expect(result.current.hasCompletedPersonalOnboarding).toBeNull();
        expect(consoleWarnSpy).toHaveBeenCalledWith(
          '[Auth] Personal onboarding check failed after retry, leaving unresolved (null):',
          expect.any(Error)
        );
        // Should have attempted getDoc twice (initial + retry)
        expect(getDoc).toHaveBeenCalledTimes(2);
      } finally {
        consoleWarnSpy.mockRestore();
        jest.useRealTimers();
      }
    });

    it('should keep cached completed personal onboarding when Firestore refresh times out', async () => {
      jest.useFakeTimers();
      const consoleWarnSpy = jest.spyOn(console, 'warn').mockImplementation();
      const mockUser = { uid: 'test-user-123', email: 'test@example.com' };

      try {
        mockCurrentUser = mockUser;
        (AsyncStorage.getItem as jest.Mock).mockImplementation(async (key: string) => {
          if (key === 'hasCompletedPersonalOnboarding:test-user-123') {
            return 'true';
          }
          return null;
        });
        (getDoc as jest.Mock).mockImplementation(() => new Promise(() => {}));

        const { result } = renderHook(() => useAuth(), { wrapper });

        await act(async () => {
          capturedAuthCallback?.(mockUser);
          await Promise.resolve();
        });

        expect(result.current.loading).toBe(false);
        expect(result.current.hasCompletedPersonalOnboarding).toBe(true);

        // Advance past first timeout (triggers retry)
        await act(async () => {
          jest.advanceTimersByTime(READ_OPTIMIZATION_FLAGS.initTimeoutMs);
          await Promise.resolve();
        });

        // Advance past retry timeout
        await act(async () => {
          jest.advanceTimersByTime(READ_OPTIMIZATION_FLAGS.initTimeoutMs);
          await Promise.resolve();
        });

        expect(result.current.loading).toBe(false);
        expect(result.current.hasCompletedPersonalOnboarding).toBe(true);
        expect(consoleWarnSpy).toHaveBeenCalledWith(
          '[Auth] Personal onboarding check failed, keeping cached state:',
          expect.any(Error)
        );
      } finally {
        consoleWarnSpy.mockRestore();
        jest.useRealTimers();
      }
    });

    it('should succeed on retry when first Firestore read times out', async () => {
      jest.useFakeTimers();
      const mockUser = { uid: 'test-user-123', email: 'test@example.com' };
      let callCount = 0;

      try {
        mockCurrentUser = mockUser;
        (getDoc as jest.Mock).mockImplementation(() => {
          callCount++;
          if (callCount === 1) {
            // First call: never resolves (will timeout)
            return new Promise(() => {});
          }
          // Second call (retry): resolves immediately
          return Promise.resolve({
            data: () => ({ hasCompletedPersonalOnboarding: true }),
          });
        });

        const { result } = renderHook(() => useAuth(), { wrapper });

        await act(async () => {
          capturedAuthCallback?.(mockUser);
          await Promise.resolve();
        });

        // Advance past first timeout — triggers the retry
        await act(async () => {
          jest.advanceTimersByTime(READ_OPTIMIZATION_FLAGS.initTimeoutMs);
          await Promise.resolve();
        });

        await waitFor(() => {
          expect(result.current.loading).toBe(false);
        });

        // Retry succeeded with Firestore value
        expect(result.current.hasCompletedPersonalOnboarding).toBe(true);
        expect(getDoc).toHaveBeenCalledTimes(2);
        expect(AsyncStorage.setItem).toHaveBeenCalledWith(
          'hasCompletedPersonalOnboarding:test-user-123',
          'true'
        );
      } finally {
        jest.useRealTimers();
      }
    });

    it('should reset personal onboarding state and keep loading true while re-reading Firestore for a signed-in user', async () => {
      const anonymousUser = { uid: 'anon-1', isAnonymous: true };
      const mockUser = { uid: 'test-user-123', email: 'test@example.com' };
      let resolveGetDoc:
        | ((value: { data: () => { hasCompletedPersonalOnboarding: boolean } }) => void)
        | null = null;

      mockCurrentUser = anonymousUser;

      const { result } = renderHook(() => useAuth(), { wrapper });

      await act(async () => {
        capturedAuthCallback?.(anonymousUser);
      });

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      expect(result.current.hasCompletedPersonalOnboarding).toBe(true);

      (getDoc as jest.Mock).mockImplementation(
        () =>
          new Promise<{ data: () => { hasCompletedPersonalOnboarding: boolean } }>((resolve) => {
            resolveGetDoc = resolve;
          })
      );

      mockCurrentUser = mockUser;

      await act(async () => {
        capturedAuthCallback?.(mockUser);
      });

      expect(result.current.loading).toBe(true);
      // Initial state is null (unresolved), not false — mirrors PremiumContext's pattern
      expect(result.current.hasCompletedPersonalOnboarding).toBeNull();

      await act(async () => {
        resolveGetDoc?.({
          data: () => ({ hasCompletedPersonalOnboarding: true }),
        });
      });

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      expect(result.current.hasCompletedPersonalOnboarding).toBe(true);
    });

    it('should keep auth state transition when persisting userId fails', async () => {
      const mockUser = { uid: 'test-user-123', email: 'test@example.com' };
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation();
      (AsyncStorage.setItem as jest.Mock).mockRejectedValueOnce(new Error('set failed'));
      mockCurrentUser = mockUser;

      const { result } = renderHook(() => useAuth(), { wrapper });

      await act(async () => {
        capturedAuthCallback?.(mockUser);
      });

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      expect(result.current.user).toEqual(mockUser);
      expect(consoleSpy).toHaveBeenCalledWith('Error persisting userId', expect.any(Error));
      consoleSpy.mockRestore();
    });

    it('should keep auth state transition when clearing userId fails', async () => {
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation();
      (AsyncStorage.removeItem as jest.Mock).mockRejectedValueOnce(new Error('remove failed'));

      const { result } = renderHook(() => useAuth(), { wrapper });

      await act(async () => {
        capturedAuthCallback?.(null);
      });

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      expect(result.current.user).toBeNull();
      expect(consoleSpy).toHaveBeenCalledWith('Error clearing persisted userId', expect.any(Error));
      consoleSpy.mockRestore();
    });

    it('should set up onAuthStateChanged subscription on mount', () => {
      renderHook(() => useAuth(), { wrapper });

      expect(onAuthStateChanged).toHaveBeenCalledTimes(1);
    });

    it('should return unsubscribe function for cleanup', () => {
      const { unmount } = renderHook(() => useAuth(), { wrapper });

      unmount();

      // The unsubscribe should be called on unmount
      expect(mockUnsubscribe).toHaveBeenCalled();
    });
  });

  describe('signOut function', () => {
    it('should call firebaseSignOut and signOutGoogle when signOut is invoked', async () => {
      (firebaseSignOut as jest.Mock).mockResolvedValue(undefined);

      const { result } = renderHook(() => useAuth(), { wrapper });

      // Wait for initial loading to complete
      await act(async () => {
        capturedAuthCallback?.(null);
      });

      await act(async () => {
        await result.current.signOut();
      });

      expect(firebaseSignOut).toHaveBeenCalled();
      expect(signOutGoogle).toHaveBeenCalledTimes(1);
    });

    it('should rethrow signOut errors while still cleaning up Google session', async () => {
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation();
      (firebaseSignOut as jest.Mock).mockRejectedValue(new Error('Sign out failed'));
      (signOutGoogle as jest.Mock).mockResolvedValue(undefined);

      const { result } = renderHook(() => useAuth(), { wrapper });

      await act(async () => {
        capturedAuthCallback?.(null);
      });

      await act(async () => {
        await expect(result.current.signOut()).rejects.toThrow('Sign out failed');
      });

      expect(consoleSpy).toHaveBeenCalled();
      expect(signOutGoogle).toHaveBeenCalledTimes(1);
      consoleSpy.mockRestore();
    });

    it('should handle timeout without unhandled late firebase rejection', async () => {
      jest.useFakeTimers();
      const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation();
      const consoleWarnSpy = jest.spyOn(console, 'warn').mockImplementation();

      try {
        (firebaseSignOut as jest.Mock).mockImplementation(
          () =>
            new Promise((_, reject) => {
              setTimeout(() => reject(new Error('Late firebase rejection')), 12000);
            })
        );
        (signOutGoogle as jest.Mock).mockResolvedValue(undefined);

        const { result } = renderHook(() => useAuth(), { wrapper });

        await act(async () => {
          capturedAuthCallback?.(null);
        });

        // Attach catch immediately to avoid unhandled rejection warning during timer advance.
        const signOutPromise = result.current.signOut().catch((error) => error);

        await act(async () => {
          jest.advanceTimersByTime(10000);
        });

        const timeoutError = await signOutPromise;
        expect(timeoutError).toBeInstanceOf(Error);
        expect(timeoutError.message).toBe('Sign out timed out');

        await act(async () => {
          jest.advanceTimersByTime(3000);
        });

        expect(consoleWarnSpy).toHaveBeenCalledWith(
          'Late firebase signOut rejection after timeout:',
          expect.any(Error)
        );
      } finally {
        consoleErrorSpy.mockRestore();
        consoleWarnSpy.mockRestore();
        jest.useRealTimers();
      }
    });
  });

  describe('onboarding status', () => {
    it('should read persisted userId metadata on mount', async () => {
      const getItemSpy = AsyncStorage.getItem as jest.Mock;
      getItemSpy.mockResolvedValue(null);

      renderHook(() => useAuth(), { wrapper });

      await waitFor(() => {
        expect(getItemSpy).toHaveBeenCalledWith('userId');
      });
    });

    it('should read onboarding status from AsyncStorage on mount', async () => {
      (AsyncStorage.getItem as jest.Mock).mockResolvedValue('true');

      const { result } = renderHook(() => useAuth(), { wrapper });

      await act(async () => {
        capturedAuthCallback?.(null);
      });

      await waitFor(() => {
        expect(result.current.hasCompletedOnboarding).toBe(true);
      });

      expect(AsyncStorage.getItem).toHaveBeenCalledWith('hasCompletedOnboarding');
    });

    it('should default hasCompletedOnboarding to false when not stored', async () => {
      (AsyncStorage.getItem as jest.Mock).mockResolvedValue(null);

      const { result } = renderHook(() => useAuth(), { wrapper });

      await act(async () => {
        capturedAuthCallback?.(null);
      });

      await waitFor(() => {
        expect(result.current.hasCompletedOnboarding).toBe(false);
      });
    });

    it('should update hasCompletedOnboarding and persist when completeOnboarding is called', async () => {
      const { result } = renderHook(() => useAuth(), { wrapper });

      await act(async () => {
        capturedAuthCallback?.(null);
      });

      await act(async () => {
        await result.current.completeOnboarding();
      });

      expect(result.current.hasCompletedOnboarding).toBe(true);
      expect(AsyncStorage.setItem).toHaveBeenCalledWith('hasCompletedOnboarding', 'true');
      // New users already have everything in the current What's New announcement.
      expect(AsyncStorage.setItem).toHaveBeenCalledWith(
        WHATS_NEW_LAST_SEEN_KEY,
        'test-announcement'
      );
    });

    it('should handle AsyncStorage read errors gracefully', async () => {
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation();
      (AsyncStorage.getItem as jest.Mock).mockRejectedValue(new Error('Storage error'));

      const { result } = renderHook(() => useAuth(), { wrapper });

      await act(async () => {
        capturedAuthCallback?.(null);
      });

      await waitFor(() => {
        // Should default to false on error
        expect(result.current.hasCompletedOnboarding).toBe(false);
      });

      expect(consoleSpy).toHaveBeenCalled();
      consoleSpy.mockRestore();
    });

    it('should keep personal onboarding incomplete when Firestore write fails', async () => {
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation();
      mockCurrentUser = { uid: 'test-user-123', isAnonymous: false };
      (setDoc as jest.Mock).mockRejectedValueOnce(new Error('firestore write failed'));

      const { result } = renderHook(() => useAuth(), { wrapper });

      await act(async () => {
        capturedAuthCallback?.(mockCurrentUser);
      });

      await waitFor(() => {
        expect(result.current.hasCompletedPersonalOnboarding).toBe(false);
      });

      await act(async () => {
        await expect(result.current.completePersonalOnboarding()).rejects.toThrow(
          'firestore write failed'
        );
      });

      expect(setDoc).toHaveBeenCalled();
      expect(result.current.hasCompletedPersonalOnboarding).toBe(false);
      expect(consoleSpy).toHaveBeenCalledWith(
        '[Auth] Failed to persist personal onboarding completion:',
        expect.any(Error)
      );
      consoleSpy.mockRestore();
    });

    it('should mark personal onboarding complete after Firestore write succeeds', async () => {
      mockCurrentUser = { uid: 'test-user-123', isAnonymous: false };

      const { result } = renderHook(() => useAuth(), { wrapper });

      await act(async () => {
        capturedAuthCallback?.(mockCurrentUser);
      });

      await waitFor(() => {
        expect(result.current.hasCompletedPersonalOnboarding).toBe(false);
      });

      await act(async () => {
        await result.current.completePersonalOnboarding();
      });

      expect(setDoc).toHaveBeenCalled();
      expect(result.current.hasCompletedPersonalOnboarding).toBe(true);
    });
  });
  describe('reverse trial switched on', () => {
    const signIn = async () => {
      const mockUser = { uid: 'new-user', email: 'new@example.com' };
      mockCurrentUser = mockUser;
      const hook = renderHook(() => useAuth(), { wrapper });
      await act(async () => {
        capturedAuthCallback?.(mockUser);
      });
      return hook;
    };

    beforeEach(() => {
      mockShouldSkipPersonalOnboarding.mockResolvedValue(true);
    });

    it('skips onboarding for an account marked not onboarded and records it', async () => {
      const { result } = await signIn();

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
        expect(result.current.hasCompletedPersonalOnboarding).toBe(true);
      });
      expect(mockMarkPersonalOnboardingSkipped).toHaveBeenCalledWith('new-user');
      expect(AsyncStorage.setItem).toHaveBeenCalledWith(
        'hasCompletedPersonalOnboarding:new-user',
        'true'
      );
    });

    it('skips onboarding when the user document is not written yet', async () => {
      (getDoc as jest.Mock).mockResolvedValue({ data: () => undefined });

      const { result } = await signIn();

      await waitFor(() => {
        expect(result.current.hasCompletedPersonalOnboarding).toBe(true);
      });
      // createUserDocument writes the new document already marked as onboarded.
      expect(mockMarkPersonalOnboardingSkipped).not.toHaveBeenCalled();
    });

    it('skips onboarding even when the device cached "not completed"', async () => {
      (AsyncStorage.getItem as jest.Mock).mockImplementation(async (key: string) =>
        key === 'hasCompletedPersonalOnboarding:new-user' ? 'false' : null
      );
      (getDoc as jest.Mock).mockImplementation(() => new Promise(() => {}));

      const { result } = await signIn();

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
        expect(result.current.hasCompletedPersonalOnboarding).toBe(true);
      });
    });

    it('does not ask the switch for accounts already onboarded', async () => {
      (getDoc as jest.Mock).mockResolvedValue({
        data: () => ({ hasCompletedPersonalOnboarding: true }),
      });

      const { result } = await signIn();

      await waitFor(() => {
        expect(result.current.hasCompletedPersonalOnboarding).toBe(true);
      });
      expect(mockShouldSkipPersonalOnboarding).not.toHaveBeenCalled();
      expect(mockMarkPersonalOnboardingSkipped).not.toHaveBeenCalled();
    });
  });

  describe('reverse trial switched off', () => {
    it('sends a not-onboarded account to onboarding as before', async () => {
      const mockUser = { uid: 'new-user', email: 'new@example.com' };
      mockCurrentUser = mockUser;
      const { result } = renderHook(() => useAuth(), { wrapper });
      await act(async () => {
        capturedAuthCallback?.(mockUser);
      });

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });
      expect(result.current.hasCompletedPersonalOnboarding).toBe(false);
      expect(mockMarkPersonalOnboardingSkipped).not.toHaveBeenCalled();
    });
  });

  describe('onboarding answers given before sign-in', () => {
    const storage = new Map<string, string>();
    const seedDraft = (changes: Record<string, unknown> = {}) =>
      storage.set(
        'onboardingDraft',
        JSON.stringify({
          status: 'completed',
          stepId: 'accent-color',
          selections: { language: 'en-US' },
          hasPicks: true,
          ...changes,
        })
      );
    const readDraft = () => JSON.parse(storage.get('onboardingDraft') ?? 'null');
    const signIn = async (user: Record<string, unknown> = {}) => {
      mockCurrentUser = { uid: 'user-1', isAnonymous: false, ...user };
      const hook = renderHook(() => useAuth(), { wrapper });
      await act(async () => {
        capturedAuthCallback?.(mockCurrentUser);
      });
      await waitFor(() => expect(hook.result.current.loading).toBe(false));
      return hook;
    };

    beforeEach(() => {
      storage.clear();
      (AsyncStorage.getItem as jest.Mock).mockImplementation(
        async (key: string) => storage.get(key) ?? null
      );
      (AsyncStorage.setItem as jest.Mock).mockImplementation(async (key: string, value: string) => {
        storage.set(key, value);
      });
      (AsyncStorage.removeItem as jest.Mock).mockImplementation(async (key: string) => {
        storage.delete(key);
      });
      mockShouldSkipPersonalOnboarding.mockResolvedValue(true);
      seedDraft();
    });

    it('go to a new account, which then needs the setup screen', async () => {
      (getDoc as jest.Mock).mockResolvedValue({ data: () => undefined });
      const { result } = await signIn();

      expect(readDraft().claimedBy).toBe('user-1');
      expect(result.current.needsOnboardingSetup).toBe(true);

      act(() => result.current.finishOnboardingSetup());
      expect(result.current.needsOnboardingSetup).toBe(false);
    });

    it('are kept when the new account document was created first', async () => {
      seedDraft({ claimedBy: 'user-1' });
      const { result } = await signIn();
      expect(result.current.needsOnboardingSetup).toBe(true);
    });

    it('are discarded when signing in to an existing account', async () => {
      const { result } = await signIn();
      expect(readDraft()).toBeNull();
      expect(result.current.needsOnboardingSetup).toBe(false);
    });

    it('keep waiting while the user is a guest', async () => {
      const { result } = await signIn({ isAnonymous: true });
      expect(readDraft()).toEqual(expect.objectContaining({ status: 'completed' }));
      expect(readDraft().claimedBy).toBeUndefined();
      expect(result.current.needsOnboardingSetup).toBe(false);
    });

    it('do not reopen the setup screen after a first try, or for another account', async () => {
      seedDraft({ claimedBy: 'user-1', saveAttempts: 1 });
      expect((await signIn()).result.current.needsOnboardingSetup).toBe(false);

      seedDraft({ claimedBy: 'someone-else' });
      expect((await signIn()).result.current.needsOnboardingSetup).toBe(false);
      expect(readDraft().claimedBy).toBe('someone-else');
    });

    it('hold the app back until it is known whether the account is new', async () => {
      // Creating an account with email caches "not completed", which alone would open the app.
      storage.set('hasCompletedPersonalOnboarding:user-1', 'false');
      let resolveDoc!: (value: unknown) => void;
      (getDoc as jest.Mock).mockReturnValue(new Promise((resolve) => (resolveDoc = resolve)));
      mockCurrentUser = { uid: 'user-1', isAnonymous: false };
      const { result } = renderHook(() => useAuth(), { wrapper });
      await act(async () => {
        capturedAuthCallback?.(mockCurrentUser);
      });
      expect(result.current.loading).toBe(true);

      await act(async () => resolveDoc({ data: () => undefined }));
      await waitFor(() => expect(result.current.loading).toBe(false));
      expect(result.current.needsOnboardingSetup).toBe(true);
    });

    describe('or an import chosen instead', () => {
      const seedImport = (changes: Record<string, unknown> = {}) =>
        storage.set(
          'onboardingImport',
          JSON.stringify({ source: 'showly', stage: 'sign-in', ...changes })
        );
      const readImport = () => JSON.parse(storage.get('onboardingImport') ?? 'null');
      const claimedByNewAccount = { stage: 'import', userId: 'user-1', isNewAccount: true };

      beforeEach(() => {
        storage.clear();
        seedImport();
      });

      it('opens for a new account, which gets the questions when nothing was imported', async () => {
        (getDoc as jest.Mock).mockResolvedValue({ data: () => undefined });
        const { result } = await signIn();
        expect(result.current.onboardingImport).toEqual(
          expect.objectContaining(claimedByNewAccount)
        );
        expect(storage.get('hasCompletedOnboarding')).toBe('true');

        await act(async () => result.current.finishOnboardingImport());
        expect(result.current.onboardingImport?.stage).toBe('questions');
        expect(readImport().stage).toBe('questions');

        // The answers then go to this account, through the setup screen, and replace the
        // phone's region and language even when those are still waiting to be saved.
        const deviceDefaultsFlag = newAccountDeviceDefaultsKey('user-1');
        storage.set(deviceDefaultsFlag, 'true');
        seedDraft();
        await act(async () => result.current.finishOnboardingQuestions());
        expect(storage.has(deviceDefaultsFlag)).toBe(false);
        expect(readDraft().claimedBy).toBe('user-1');
        expect(result.current.needsOnboardingSetup).toBe(true);
        expect(result.current.onboardingImport).toBeNull();
        expect(readImport()).toBeNull();
      });

      it('skips the questions once something was imported', async () => {
        seedImport(claimedByNewAccount);
        const { result } = await signIn();
        await act(async () => result.current.markOnboardingImported());
        expect(readImport().hasImported).toBe(true);

        await act(async () => result.current.finishOnboardingImport());
        expect(result.current.onboardingImport).toBeNull();
        expect(readImport()).toBeNull();
      });

      it('skips the questions for a Trakt sync that goes on without the app', async () => {
        seedImport(claimedByNewAccount);
        const { result } = await signIn();
        await act(async () => result.current.finishOnboardingImport({ hasImported: true }));
        expect(result.current.onboardingImport).toBeNull();
      });

      it('never gives the questions to an existing account', async () => {
        const { result } = await signIn();
        expect(result.current.onboardingImport?.isNewAccount).toBe(false);
        await act(async () => result.current.finishOnboardingImport());
        expect(result.current.onboardingImport).toBeNull();
      });

      it('reopens after the app was closed, unless it was finished', async () => {
        seedImport(claimedByNewAccount);
        expect((await signIn()).result.current.onboardingImport?.source).toBe('showly');

        seedImport({ ...claimedByNewAccount, hasImported: true });
        expect((await signIn()).result.current.onboardingImport).toBeNull();
        expect(readImport()).toBeNull();
      });

      it('goes on to the saving when the app was closed after the last question', async () => {
        seedImport({ ...claimedByNewAccount, stage: 'questions' });
        seedDraft({ claimedBy: 'user-1' });
        const { result } = await signIn();
        expect(result.current.needsOnboardingSetup).toBe(true);
        expect(result.current.onboardingImport).toBeNull();
      });

      it('is left alone for someone else', async () => {
        seedImport({ ...claimedByNewAccount, userId: 'someone-else' });
        const { result } = await signIn();
        expect(result.current.onboardingImport).toBeNull();
        expect(readImport().userId).toBe('someone-else');
      });

      it('is not opened when the account could not be checked, and waits for next time', async () => {
        jest.spyOn(console, 'warn').mockImplementation(() => {});
        (getDoc as jest.Mock).mockRejectedValue(new Error('offline'));
        const { result } = await signIn();
        expect(result.current.onboardingImport).toBeNull();
        expect(readImport().stage).toBe('sign-in');
      });
    });
  });
});
