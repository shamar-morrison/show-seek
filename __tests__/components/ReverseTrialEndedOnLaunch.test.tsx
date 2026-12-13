import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import React from 'react';

const mockPush = jest.fn();
const mockTrackReverseTrial = jest.fn();
let mockUser: { uid: string; isAnonymous?: boolean } | null = { uid: 'user-1' };
let mockWhatsNewShowing: boolean | null = false;
let mockPremium = {
  isLoading: false,
  isPaidPremium: false,
  reverseTrial: { hasEnded: true },
};

jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('@/src/context/auth', () => ({ useAuth: () => ({ user: mockUser }) }));
jest.mock('@/src/context/PremiumContext', () => ({ usePremium: () => mockPremium }));
jest.mock('@/src/context/AccentColorProvider', () => ({
  useAccentColor: () => ({ accentColor: '#ff0000' }),
}));
jest.mock('@/src/hooks/useWhatsNew', () => ({
  useWhatsNew: () => ({ shouldShow: mockWhatsNewShowing }),
}));
jest.mock('@/src/services/analytics', () => ({
  trackReverseTrial: (...args: unknown[]) => mockTrackReverseTrial(...args),
}));

import { ReverseTrialEndedOnLaunch } from '@/src/components/ReverseTrialEndedOnLaunch';

describe('ReverseTrialEndedOnLaunch', () => {
  let storage: Record<string, string>;

  beforeEach(() => {
    jest.clearAllMocks();
    mockUser = { uid: 'user-1' };
    mockWhatsNewShowing = false;
    mockPremium = { isLoading: false, isPaidPremium: false, reverseTrial: { hasEnded: true } };
    storage = {};
    (AsyncStorage.getItem as jest.Mock).mockImplementation(async (key: string) => storage[key] ?? null);
    (AsyncStorage.setItem as jest.Mock).mockImplementation(async (key: string, value: string) => {
      storage[key] = value;
    });
  });

  const settle = () =>
    act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

  it('shows once the trial has ended and sends Upgrade to the paywall', async () => {
    const { findByTestId, getByTestId, queryByTestId } = render(<ReverseTrialEndedOnLaunch />);

    expect(await findByTestId('reverse-trial-ended')).toBeTruthy();
    expect(mockTrackReverseTrial).toHaveBeenCalledWith({ action: 'ended_prompt_shown' });

    fireEvent.press(getByTestId('reverse-trial-ended-upgrade'));

    expect(mockPush).toHaveBeenCalledWith('/premium');
    expect(mockTrackReverseTrial).toHaveBeenCalledWith({ action: 'ended_prompt_upgrade' });
    expect(queryByTestId('reverse-trial-ended')).toBeNull();
    await waitFor(() => {
      expect(storage['reverseTrialEndedSeen_user-1']).toBe('true');
    });
  });

  it('remembers Not now and never shows again for that account', async () => {
    const first = render(<ReverseTrialEndedOnLaunch />);
    fireEvent.press(await first.findByTestId('reverse-trial-ended-not-now'));
    expect(mockTrackReverseTrial).toHaveBeenCalledWith({ action: 'ended_prompt_dismiss' });
    expect(mockPush).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(storage['reverseTrialEndedSeen_user-1']).toBe('true');
    });
    first.unmount();

    const second = render(<ReverseTrialEndedOnLaunch />);
    await settle();
    expect(second.queryByTestId('reverse-trial-ended')).toBeNull();
  });

  it('stays hidden while the trial is running or for accounts without one', async () => {
    mockPremium = { ...mockPremium, reverseTrial: { hasEnded: false } };
    const { queryByTestId } = render(<ReverseTrialEndedOnLaunch />);
    await settle();
    expect(queryByTestId('reverse-trial-ended')).toBeNull();
  });

  it('stays hidden for paying users', async () => {
    mockPremium = { ...mockPremium, isPaidPremium: true };
    const { queryByTestId } = render(<ReverseTrialEndedOnLaunch />);
    await settle();
    expect(queryByTestId('reverse-trial-ended')).toBeNull();
  });

  it('waits while premium status is loading', async () => {
    mockPremium = { ...mockPremium, isLoading: true };
    const { queryByTestId } = render(<ReverseTrialEndedOnLaunch />);
    await settle();
    expect(queryByTestId('reverse-trial-ended')).toBeNull();
  });

  it("waits for a later launch when What's New is showing or still deciding", async () => {
    mockWhatsNewShowing = true;
    const showing = render(<ReverseTrialEndedOnLaunch />);
    await settle();
    expect(showing.queryByTestId('reverse-trial-ended')).toBeNull();
    showing.unmount();

    mockWhatsNewShowing = null;
    const deciding = render(<ReverseTrialEndedOnLaunch />);
    await settle();
    expect(deciding.queryByTestId('reverse-trial-ended')).toBeNull();
  });

  it('never shows to guests', async () => {
    mockUser = { uid: 'guest', isAnonymous: true };
    const { queryByTestId } = render(<ReverseTrialEndedOnLaunch />);
    await settle();
    expect(queryByTestId('reverse-trial-ended')).toBeNull();
  });

  it('closes if the user subscribes while it is open', async () => {
    const { findByTestId, queryByTestId, rerender } = render(<ReverseTrialEndedOnLaunch />);
    expect(await findByTestId('reverse-trial-ended')).toBeTruthy();

    mockPremium = { ...mockPremium, isPaidPremium: true };
    rerender(<ReverseTrialEndedOnLaunch />);

    await waitFor(() => {
      expect(queryByTestId('reverse-trial-ended')).toBeNull();
    });
  });
});
