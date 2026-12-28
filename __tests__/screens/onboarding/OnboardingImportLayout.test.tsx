import { fireEvent, render, waitFor } from '@testing-library/react-native';
import React from 'react';

const mockMarkImported = jest.fn();
const mockFinishImport = jest.fn();
const mockShowOnHome = jest.fn();
const mockDismissZip = jest.fn();
const mockAuth = {
  user: { uid: 'user-1' },
  onboardingImport: { source: 'trakt', stage: 'import', userId: 'user-1', isNewAccount: true },
  markOnboardingImported: mockMarkImported,
  finishOnboardingImport: mockFinishImport,
};
const idleTrakt = {
  isSyncing: false,
  syncStatus: null,
  zipImportUiState: 'idle',
  zipImportDoc: null,
  dismissZipImport: mockDismissZip,
};
let mockTrakt: Record<string, unknown> = idleTrakt;
let mockFileOutcome = 'idle';

jest.mock('expo-router', () => {
  // Stands in for the import screen that is open, which reports how its file import goes.
  function Stack() {
    const { useReportImportOutcome } = jest.requireActual(
      '@/src/context/OnboardingImportHostContext'
    );
    useReportImportOutcome(mockFileOutcome);
    return null;
  }
  Stack.Screen = Stack;
  return { Stack };
});
jest.mock('@tanstack/react-query', () => ({ useQueryClient: () => 'query-client' }));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: ({ children }: { children: React.ReactNode }) => children,
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('@/src/context/auth', () => ({ useAuth: () => mockAuth }));
jest.mock('@/src/context/PremiumContext', () => ({ usePremium: () => ({ isLoading: false }) }));
jest.mock('@/src/context/TraktContext', () => ({ useTrakt: () => mockTrakt }));
jest.mock('@/src/context/AccentColorProvider', () => ({
  useAccentColor: () => ({ accentColor: '#ff0000' }),
}));
jest.mock('@/src/firebase/user', () => ({ createUserDocument: async () => undefined }));
jest.mock('@/src/services/analytics', () => ({ trackOnboardingAccount: jest.fn() }));
jest.mock('@/src/services/importedHomeLists', () => ({
  showImportedListsOnHome: (...args: unknown[]) => mockShowOnHome(...args),
}));

import OnboardingImportLayout from '@/src/screens/onboarding/OnboardingImportLayout';

const LEAVE = 'onboarding-import-leave';

describe('leaving the import in onboarding', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockTrakt = idleTrakt;
    mockFileOutcome = 'idle';
    mockAuth.onboardingImport.isNewAccount = true;
    mockShowOnHome.mockResolvedValue(undefined);
    mockFinishImport.mockResolvedValue(undefined);
  });

  it('is remembered as imported and puts the lists on Home when something arrived', async () => {
    mockTrakt = {
      ...idleTrakt,
      zipImportUiState: 'completed',
      zipImportDoc: { stats: { movies: 4 } },
    };
    const screen = render(<OnboardingImportLayout />);
    await waitFor(() => expect(mockMarkImported).toHaveBeenCalled());

    fireEvent.press(screen.getByTestId(LEAVE));
    await waitFor(() => expect(mockFinishImport).toHaveBeenCalledWith({ hasImported: true }));
    expect(mockShowOnHome).toHaveBeenCalledWith('user-1', 'query-client', {
      isStillSyncing: false,
    });
    expect(mockDismissZip).toHaveBeenCalledTimes(1);
  });

  it('counts a sync that goes on without the app', async () => {
    mockTrakt = { ...idleTrakt, isSyncing: true, syncStatus: { runId: 'run-1' } };
    const screen = render(<OnboardingImportLayout />);
    fireEvent.press(screen.getByTestId(LEAVE));

    await waitFor(() => expect(mockFinishImport).toHaveBeenCalledWith({ hasImported: true }));
    expect(mockShowOnHome).toHaveBeenCalledWith('user-1', 'query-client', { isStillSyncing: true });
    // The sync may still fail, so closing the app now must not count as imported.
    expect(mockMarkImported).not.toHaveBeenCalled();
  });

  it('still counts on a running Trakt sync after a file was imported', async () => {
    mockTrakt = { ...idleTrakt, isSyncing: true, syncStatus: { runId: 'run-1' } };
    mockFileOutcome = 'imported';
    const screen = render(<OnboardingImportLayout />);
    await waitFor(() => expect(mockMarkImported).toHaveBeenCalled());

    fireEvent.press(screen.getByTestId(LEAVE));
    await waitFor(() => expect(mockFinishImport).toHaveBeenCalledWith({ hasImported: true }));
    expect(mockShowOnHome).toHaveBeenCalledWith('user-1', 'query-client', { isStillSyncing: true });
  });

  it('goes on without anything imported, and leaves Home alone', async () => {
    const screen = render(<OnboardingImportLayout />);
    fireEvent.press(screen.getByTestId(LEAVE));

    await waitFor(() => expect(mockFinishImport).toHaveBeenCalledWith({ hasImported: false }));
    expect(mockShowOnHome).not.toHaveBeenCalled();
  });

  it('does not change the Home of an existing account', async () => {
    mockAuth.onboardingImport.isNewAccount = false;
    mockTrakt = {
      ...idleTrakt,
      syncStatus: { status: 'completed', itemsSynced: { movies: 4 } },
    };
    const screen = render(<OnboardingImportLayout />);
    fireEvent.press(screen.getByTestId(LEAVE));

    await waitFor(() => expect(mockFinishImport).toHaveBeenCalledWith({ hasImported: true }));
    expect(mockShowOnHome).not.toHaveBeenCalled();
  });

  it('cannot be done while a file is uploading', async () => {
    mockTrakt = { ...idleTrakt, zipImportUiState: 'uploading' };
    const screen = render(<OnboardingImportLayout />);
    await waitFor(() => expect(screen.queryByTestId(LEAVE)).toBeNull());
  });
});
