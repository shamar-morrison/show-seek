import { act, render } from '@testing-library/react-native';
import React from 'react';
import { AppState, Platform } from 'react-native';

const mockPush = jest.fn();
const mockDecide = jest.fn();
const mockNoteOpened = jest.fn();
const mockNoteLeft = jest.fn();
const mockNoteShown = jest.fn();
const mockDrop = jest.fn();
let mockSegments: string[] = ['(tabs)', 'home'];
let mockUser: { uid: string; isAnonymous?: boolean } | null;
let mockWhatsNewShowing: boolean | null;
let mockPremium: Record<string, unknown>;
const mockRouter = { push: mockPush };

jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  useSegments: () => mockSegments,
}));
jest.mock('@/src/context/auth', () => ({ useAuth: () => ({ user: mockUser }) }));
jest.mock('@/src/context/PremiumContext', () => ({ usePremium: () => mockPremium }));
jest.mock('@/src/hooks/useWhatsNew', () => ({
  useWhatsNew: () => ({ shouldShow: mockWhatsNewShowing }),
}));
jest.mock('@/src/services/analytics', () => ({ trackComebackPaywall: jest.fn() }));
jest.mock('@/src/services/comebackPaywallService', () => ({
  decideComebackPaywall: (...args: unknown[]) => mockDecide(...args),
  noteAppOpened: (...args: unknown[]) => mockNoteOpened(...args),
  noteAppLeft: (...args: unknown[]) => mockNoteLeft(...args),
  notePaywallShown: (...args: unknown[]) => mockNoteShown(...args),
  dropOwedPaywall: (...args: unknown[]) => mockDrop(...args),
  setReviewHold: jest.fn(),
}));

import { ComebackPaywallOnLaunch } from '@/src/components/ComebackPaywallOnLaunch';

const originalPlatform = Platform.OS;
const FREE = {
  isPremium: false,
  isLoading: false,
  prices: { monthly: '$3', yearly: '$12' },
  reverseTrial: { hasEnded: false },
};

/** Moves the clock on in small steps, so React renders in between as it does in the app. */
const wait = async (ms: number) => {
  for (let passed = 0; passed < ms; passed += 100) {
    await act(async () => void (await jest.advanceTimersByTimeAsync(100)));
  }
};
const changeAppState = (state: string) =>
  act(async () => {
    (AppState.addEventListener as jest.Mock).mock.calls.at(-1)[1](state);
  });

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  Platform.OS = 'android';
  mockSegments = ['(tabs)', 'home'];
  mockUser = { uid: 'user-1' };
  mockWhatsNewShowing = false;
  mockPremium = FREE;
  mockNoteOpened.mockResolvedValue(true);
  mockDecide.mockResolvedValue('show');
});

afterEach(() => {
  jest.useRealTimers();
  Platform.OS = originalPlatform;
});

it('opens the paywall once for someone back on a main tab', async () => {
  render(<ComebackPaywallOnLaunch />);
  await wait(900);
  expect(mockPush).not.toHaveBeenCalled();
  await wait(10_000);

  expect(mockPush).toHaveBeenCalledTimes(1);
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/premium', params: { source: 'comeback' } });
  expect(mockNoteShown).toHaveBeenCalledWith('user-1');
});

it('asks nothing of the server when no paywall can be owed', async () => {
  mockNoteOpened.mockResolvedValue(false);
  render(<ComebackPaywallOnLaunch />);
  await wait(10_000);
  expect(mockDecide).not.toHaveBeenCalled();
});

it('ignores guests and iOS, where Premium cannot be bought', async () => {
  mockUser = { uid: 'guest', isAnonymous: true };
  render(<ComebackPaywallOnLaunch />);
  mockUser = { uid: 'user-1' };
  Platform.OS = 'ios';
  render(<ComebackPaywallOnLaunch />);
  await wait(10_000);
  expect(mockNoteOpened).not.toHaveBeenCalled();
});

it('clears what is owed for a subscriber or a running trial, without a paywall', async () => {
  mockPremium = { ...FREE, isPremium: true, prices: { monthly: null, yearly: null } };
  render(<ComebackPaywallOnLaunch />);
  await wait(10_000);
  expect(mockDrop).toHaveBeenCalledWith('user-1');
  expect(mockDecide).not.toHaveBeenCalled();
  expect(mockPush).not.toHaveBeenCalled();
});

describe('leaves it for the next visit', () => {
  const expectHeld = () => {
    expect(mockPush).not.toHaveBeenCalled();
    expect(mockNoteShown).not.toHaveBeenCalled();
    expect(mockDrop).not.toHaveBeenCalled();
  };

  it('when a reminder or link opened a title', async () => {
    const { rerender } = render(<ComebackPaywallOnLaunch />);
    await wait(200);
    mockSegments = ['(tabs)', 'home', 'tv', '[id]'];
    rerender(<ComebackPaywallOnLaunch />);
    await wait(10_000);
    expectHeld();
  });

  it('when the user moves on while it is being decided', async () => {
    let resolveDecision: (decision: string) => void = () => {};
    mockDecide.mockReturnValue(new Promise((resolve) => (resolveDecision = resolve)));
    const { rerender } = render(<ComebackPaywallOnLaunch />);
    await wait(1100);
    expect(mockDecide).toHaveBeenCalledTimes(1);

    mockSegments = ['(tabs)', 'search'];
    rerender(<ComebackPaywallOnLaunch />);
    await act(async () => resolveDecision('show'));
    await wait(10_000);
    expectHeld();
  });

  it('when prices or the premium status arrive after 5 seconds', async () => {
    mockPremium = { ...FREE, isLoading: true };
    const { rerender } = render(<ComebackPaywallOnLaunch />);
    await wait(5100);
    mockPremium = FREE;
    rerender(<ComebackPaywallOnLaunch />);
    await wait(10_000);
    expectHeld();
  });

  it("when What's New shows on this launch", async () => {
    mockWhatsNewShowing = true;
    render(<ComebackPaywallOnLaunch />);
    await wait(10_000);
    expectHeld();
  });

  it('when the app is left before it shows', async () => {
    render(<ComebackPaywallOnLaunch />);
    await wait(500);
    await changeAppState('background');
    await wait(10_000);
    expectHeld();
    expect(mockNoteLeft).toHaveBeenCalledWith('user-1');
  });
});

it('also checks when the app comes back from the background', async () => {
  mockNoteOpened.mockResolvedValueOnce(false);
  render(<ComebackPaywallOnLaunch />);
  await wait(10_000);
  expect(mockPush).not.toHaveBeenCalled();

  await changeAppState('background');
  await changeAppState('active');
  await wait(1100);
  expect(mockPush).toHaveBeenCalledTimes(1);
});
