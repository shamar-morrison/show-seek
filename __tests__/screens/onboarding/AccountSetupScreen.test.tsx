import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import React from 'react';
import { Alert } from 'react-native';

const mockReplace = jest.fn();
const mockFinishSetup = jest.fn();
const mockCompletePersonalOnboarding = jest.fn();
const mockRefreshProfile = jest.fn();
const mockSaveAnswers = jest.fn();
const mockFinishImport = jest.fn();
const mockAuth = {
  user: { uid: 'user-1', displayName: 'Jordan', email: 'j@example.com' },
  needsOnboardingSetup: true,
  hasCompletedPersonalOnboarding: true as boolean | null,
  finishOnboardingSetup: mockFinishSetup,
  completePersonalOnboarding: mockCompletePersonalOnboarding,
  refreshProfile: mockRefreshProfile,
  onboardingImport: null as { userId: string } | null,
  finishOnboardingImport: mockFinishImport,
};
const mockPremium = { isPremium: false, isLoading: false };

jest.mock('expo-router', () => ({ useRouter: () => ({ replace: mockReplace }) }));
jest.mock('@tanstack/react-query', () => ({ useQueryClient: () => 'query-client' }));
jest.mock('@/src/context/auth', () => ({ useAuth: () => mockAuth }));
jest.mock('@/src/context/PremiumContext', () => ({ usePremium: () => mockPremium }));
jest.mock('@/src/components/ui/FullScreenLoading', () => ({ FullScreenLoading: () => null }));
jest.mock('@/src/services/onboardingSetup', () => ({
  saveClaimedOnboardingAnswers: (...args: unknown[]) => mockSaveAnswers(...args),
}));
jest.mock('@/src/screens/onboarding/PersonalizingScreen', () => ({
  __esModule: true,
  PROGRESS_ANIMATION_MS: 10,
  default: ({ progress }: { progress: number }) => {
    const React = require('react');
    const { Text } = require('react-native');
    return React.createElement(Text, null, `Setting up ${progress}`);
  },
}));
jest.mock('@/src/screens/onboarding/OnboardingPaywallStep', () => ({
  __esModule: true,
  default: ({ displayName, onClose }: { displayName: string; onClose: () => void }) => {
    const React = require('react');
    const { Text } = require('react-native');
    return React.createElement(Text, { onPress: onClose }, `Paywall for ${displayName}`);
  },
}));

import AccountSetupScreen, {
  ACCOUNT_SETUP_MAX_WAIT_MS,
} from '@/src/screens/onboarding/AccountSetupScreen';

describe('AccountSetupScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAuth.needsOnboardingSetup = true;
    mockAuth.hasCompletedPersonalOnboarding = true;
    mockAuth.onboardingImport = null;
    mockPremium.isPremium = false;
    mockFinishImport.mockResolvedValue(undefined);
    mockSaveAnswers.mockResolvedValue(undefined);
    mockRefreshProfile.mockResolvedValue(undefined);
    mockCompletePersonalOnboarding.mockResolvedValue(undefined);
  });

  it('saves the answers, then opens Home with no paywall while the trial is on', async () => {
    const screen = render(<AccountSetupScreen />);
    expect(mockReplace).not.toHaveBeenCalled();

    await waitFor(() => expect(mockFinishSetup).toHaveBeenCalledTimes(1));
    expect(mockSaveAnswers).toHaveBeenCalledWith('user-1', 'query-client', expect.any(Function));
    expect(mockRefreshProfile).toHaveBeenCalled();

    mockAuth.needsOnboardingSetup = false;
    screen.rerender(<AccountSetupScreen />);
    expect(screen.queryByText(/Paywall/)).toBeNull();
    expect(mockReplace).toHaveBeenCalledWith('/(tabs)/home');
  });

  it('moves the bar with the saving, to the end, and keeps it until Home opens', async () => {
    let report!: (progress: number) => void;
    let finishSaving!: () => void;
    mockSaveAnswers.mockImplementation((_userId, _queryClient, onProgress) => {
      report = onProgress;
      return new Promise<void>((resolve) => (finishSaving = resolve));
    });
    const screen = render(<AccountSetupScreen />);
    expect(screen.getByText('Setting up 0')).toBeTruthy();

    act(() => report(0.4));
    expect(screen.getByText('Setting up 0.4')).toBeTruthy();
    expect(mockFinishSetup).not.toHaveBeenCalled();

    await act(async () => finishSaving());
    expect(screen.getByText('Setting up 1')).toBeTruthy();
    await waitFor(() => expect(mockFinishSetup).toHaveBeenCalledTimes(1));

    mockAuth.needsOnboardingSetup = false;
    screen.rerender(<AccountSetupScreen />);
    expect(screen.getByText('Setting up 1')).toBeTruthy();
  });

  it('lets the user in when saving takes too long', async () => {
    jest.useFakeTimers();
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    mockSaveAnswers.mockReturnValue(new Promise(() => {}));
    render(<AccountSetupScreen />);

    await act(async () => {
      await jest.advanceTimersByTimeAsync(ACCOUNT_SETUP_MAX_WAIT_MS - 1);
    });
    expect(mockFinishSetup).not.toHaveBeenCalled();
    await act(async () => {
      await jest.advanceTimersByTimeAsync(1);
    });
    expect(mockFinishSetup).toHaveBeenCalledTimes(1);
    jest.useRealTimers();
  });

  describe('with the reverse trial switched off', () => {
    beforeEach(() => {
      mockAuth.needsOnboardingSetup = false;
      mockAuth.hasCompletedPersonalOnboarding = false;
    });

    it('shows the paywall, and closing it completes the setup', async () => {
      const screen = render(<AccountSetupScreen />);
      expect(mockReplace).not.toHaveBeenCalled();
      fireEvent.press(screen.getByText('Paywall for Jordan'));
      await waitFor(() => expect(mockCompletePersonalOnboarding).toHaveBeenCalledTimes(1));
    });

    it('skips the paywall for someone who has Premium', async () => {
      mockPremium.isPremium = true;
      render(<AccountSetupScreen />);
      await waitFor(() => expect(mockCompletePersonalOnboarding).toHaveBeenCalledTimes(1));
      // Premium covers the import they chose, so it stays.
      expect(mockFinishImport).not.toHaveBeenCalled();
    });

    it('drops a chosen import without Premium, and leaves the next screen to the root', async () => {
      mockAuth.onboardingImport = { userId: 'user-1' };
      const screen = render(<AccountSetupScreen />);
      fireEvent.press(screen.getByText('Paywall for Jordan'));
      await waitFor(() => expect(mockCompletePersonalOnboarding).toHaveBeenCalledTimes(1));
      expect(mockFinishImport).toHaveBeenCalledTimes(1);

      mockAuth.hasCompletedPersonalOnboarding = true;
      screen.rerender(<AccountSetupScreen />);
      expect(mockReplace).not.toHaveBeenCalled();
    });

    it('stays on the paywall and can be retried when completing fails', async () => {
      jest.spyOn(Alert, 'alert').mockImplementation(() => {});
      mockCompletePersonalOnboarding.mockRejectedValueOnce(new Error('offline'));
      const screen = render(<AccountSetupScreen />);
      fireEvent.press(screen.getByText('Paywall for Jordan'));
      await waitFor(() => expect(Alert.alert).toHaveBeenCalledTimes(1));
      fireEvent.press(screen.getByText('Paywall for Jordan'));
      await waitFor(() => expect(mockCompletePersonalOnboarding).toHaveBeenCalledTimes(2));
    });
  });
});
