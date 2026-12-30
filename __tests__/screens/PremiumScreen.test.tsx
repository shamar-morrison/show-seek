import { fireEvent, render, waitFor, within } from '@testing-library/react-native';
import React from 'react';
import { Alert } from 'react-native';

const mockPurchasePremium = jest.fn();
const mockRestorePurchases = jest.fn();
const mockTrackPremiumPaywallView = jest.fn();
const mockNotePaywallShown = jest.fn();
const mockRouterBack = jest.fn();
const mockRequireAccount = jest.fn(() => false);

const mockAuthState = {
  user: {
    displayName: 'Taylor',
    email: 'taylor@example.com',
    isAnonymous: false,
  } as {
    uid?: string;
    displayName: string | null;
    email?: string | null;
    isAnonymous?: boolean;
  } | null,
  loading: false,
};

const createBillingDetails = (): any => ({
  monthly: {
    hasTrialAvailable: false,
    priceAmount: 3,
    recurringPeriod: {
      iso8601: 'P1M',
      unit: 'month' as const,
      value: 1,
    },
    recurringPrice: '$3.00',
    storeLabelKey: 'premium.storeNameGooglePlay' as const,
    trialPeriod: null,
  },
  yearly: {
    hasTrialAvailable: false,
    priceAmount: 12,
    recurringPeriod: {
      iso8601: 'P1Y',
      unit: 'year' as const,
      value: 1,
    },
    recurringPrice: '$12.00',
    storeLabelKey: 'premium.storeNameGooglePlay' as const,
    trialPeriod: null,
  },
});

const NO_TRIAL = { isEligible: false, isActive: false, hasEnded: false, daysLeft: 0 };
const mockPremiumState = {
  isPremium: false,
  isPaidPremium: false,
  reverseTrial: NO_TRIAL as { isEligible: boolean; isActive: boolean; hasEnded: boolean; daysLeft: number },
  isLoading: false,
  purchasePremium: mockPurchasePremium,
  restorePurchases: mockRestorePurchases,
  billingDetails: createBillingDetails(),
  prices: {
    monthly: '$3.00',
    yearly: '$12.00',
  },
  monthlyTrial: {
    isEligible: false,
    offerToken: null as string | null,
    reasonKey: null as string | null,
  },
  checkPremiumFeature: () => true,
};

jest.mock('@/src/context/PremiumContext', () => ({
  usePremium: () => mockPremiumState,
}));

jest.mock('@/src/context/auth', () => ({
  useAuth: () => mockAuthState,
}));

jest.mock('@/src/hooks/useAccountRequired', () => ({
  useAccountRequired: () => mockRequireAccount,
}));

jest.mock('expo-router', () => ({
  useRouter: () => ({
    back: mockRouterBack,
  }),
}));

jest.mock('@expo/vector-icons', () => ({
  Ionicons: ({ name }: { name: string }) => name,
}));

jest.mock('expo-linear-gradient', () => ({
  LinearGradient: 'LinearGradient',
}));

jest.mock('expo-image', () => ({
  Image: 'Image',
}));

jest.mock('@/src/components/ui/CollapsibleCategory', () => ({
  CollapsibleCategory: 'CollapsibleCategory',
  CollapsibleFeatureItem: 'CollapsibleFeatureItem',
}));

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
}));

jest.mock('@/src/services/analytics', () => ({
  trackPremiumPaywallView: (...args: unknown[]) => mockTrackPremiumPaywallView(...args),
}));

jest.mock('@/src/services/comebackPaywallService', () => ({
  notePaywallShown: (...args: unknown[]) => mockNotePaywallShown(...args),
}));

import PremiumScreen from '@/src/screens/PremiumScreen';

describe('PremiumScreen', () => {
  const originalDev = (global as { __DEV__?: boolean }).__DEV__;

  beforeEach(() => {
    (global as { __DEV__?: boolean }).__DEV__ = true;
    mockRouterBack.mockReset();
    mockPurchasePremium.mockReset().mockResolvedValue(true);
    mockRestorePurchases.mockReset().mockResolvedValue(false);
    mockTrackPremiumPaywallView.mockReset();
    mockRequireAccount.mockReset().mockReturnValue(false);
    mockAuthState.user = { displayName: 'Taylor', email: 'taylor@example.com', isAnonymous: false };
    mockAuthState.loading = false;
    mockPremiumState.isPremium = false;
    mockPremiumState.isPaidPremium = false;
    mockPremiumState.reverseTrial = NO_TRIAL;
    mockPremiumState.isLoading = false;
    mockPremiumState.billingDetails = createBillingDetails();
    mockPremiumState.monthlyTrial = {
      isEligible: false,
      offerToken: null,
      reasonKey: null,
    };
    mockPremiumState.prices = {
      monthly: '$3.00',
      yearly: '$12.00',
    };
  });

  afterAll(() => {
    (global as { __DEV__?: boolean }).__DEV__ = originalDev;
  });

  it('tracks a paywall view on mount for non-premium users', async () => {
    render(<PremiumScreen />);

    await waitFor(() => {
      expect(mockTrackPremiumPaywallView).toHaveBeenCalled();
    });
  });

  it('restarts the wait for the comeback paywall, but not for a paying user', () => {
    mockAuthState.user = { uid: 'user-1', displayName: 'Taylor', isAnonymous: false };
    mockNotePaywallShown.mockReset();

    mockPremiumState.isPaidPremium = true;
    render(<PremiumScreen />);
    expect(mockNotePaywallShown).not.toHaveBeenCalled();

    mockPremiumState.isPaidPremium = false;
    render(<PremiumScreen />);
    expect(mockNotePaywallShown).toHaveBeenCalledWith('user-1');
  });

  it('does not track a paywall view for premium users', () => {
    mockPremiumState.isPremium = true;
    mockPremiumState.isPaidPremium = true;

    render(<PremiumScreen />);

    expect(mockTrackPremiumPaywallView).not.toHaveBeenCalled();
  });

  it('shows the plans to a reverse-trial user, who is not paying yet', async () => {
    mockPremiumState.isPremium = true;
    mockPremiumState.isPaidPremium = false;

    render(<PremiumScreen />);

    await waitFor(() => {
      expect(mockTrackPremiumPaywallView).toHaveBeenCalled();
    });
    expect(mockRouterBack).not.toHaveBeenCalled();
  });

  it('tells a reverse-trial user how long is left', () => {
    mockPremiumState.isPremium = true;
    mockPremiumState.reverseTrial = { isEligible: true, isActive: true, hasEnded: false, daysLeft: 4 };

    const { getByText } = render(<PremiumScreen />);

    expect(getByText('Your free trial ends in 4 days.\nSubscribe to keep Premium.')).toBeTruthy();
  });

  it('calls out the last day of the reverse trial', () => {
    mockPremiumState.isPremium = true;
    mockPremiumState.reverseTrial = { isEligible: true, isActive: true, hasEnded: false, daysLeft: 1 };

    const { getByText } = render(<PremiumScreen />);

    expect(
      getByText('Today is the last day of your free trial.\nSubscribe to keep Premium.')
    ).toBeTruthy();
  });

  it('tells a user whose reverse trial ended that subscribing unlocks Premium again', () => {
    mockPremiumState.reverseTrial = { isEligible: true, isActive: false, hasEnded: true, daysLeft: 0 };

    const { getByText } = render(<PremiumScreen />);

    expect(getByText('Your free trial has ended.\nSubscribe to unlock Premium again.')).toBeTruthy();
  });

  it('keeps the usual subtitle for users who never had the trial', () => {
    const { getByText } = render(<PremiumScreen />);

    expect(getByText('Unlock a smoother way to use ShowSeek.')).toBeTruthy();
  });

  it('blocks guest users from viewing the premium paywall', async () => {
    mockAuthState.user = {
      displayName: 'Taylor',
      email: 'taylor@example.com',
      isAnonymous: true,
    };
    mockRequireAccount.mockReturnValue(true);

    const { queryByTestId, queryByText } = render(<PremiumScreen />);

    await waitFor(() => {
      expect(mockRequireAccount).toHaveBeenCalled();
      expect(mockRouterBack).toHaveBeenCalledTimes(1);
    });

    expect(queryByTestId('subscribe-button')).toBeNull();
    expect(queryByTestId('premium-close-button')).toBeNull();
    expect(queryByText('Continue')).toBeNull();
    expect(mockTrackPremiumPaywallView).not.toHaveBeenCalled();
  });

  it('defaults to monthly selection when subscribing', () => {
    const { getByTestId, getByText, queryByTestId } = render(<PremiumScreen />);

    expect(getByText("Taylor, you're all set.")).toBeTruthy();
    expect(getByText('Unlock a smoother way to use ShowSeek.')).toBeTruthy();
    // Not trial-eligible: the yearly plan shows the savings badge instead.
    expect(getByTestId('plan-yearly-badge')).toHaveTextContent('Save 67%');
    expect(queryByTestId('plan-monthly-badge')).toBeNull();

    fireEvent.press(getByTestId('subscribe-button'));

    expect(mockPurchasePremium).toHaveBeenCalledWith('monthly');
  });

  it('renders the pricing controls inside the sticky footer', () => {
    const { getByText, getByTestId } = render(<PremiumScreen />);

    expect(getByText("Taylor, you're all set.")).toBeTruthy();
    expect(getByText('Continue')).toBeTruthy();

    const footer = getByTestId('premium-footer');
    expect(within(footer).getByTestId('plan-monthly')).toBeTruthy();
    expect(within(footer).getByTestId('plan-yearly')).toBeTruthy();
    expect(within(footer).getByTestId('subscribe-button')).toBeTruthy();
  });

  it('does not render dev-only paywall controls even in __DEV__ builds', () => {
    const { queryByTestId, queryByText } = render(<PremiumScreen />);

    expect(queryByTestId('test-offerings-button')).toBeNull();
    expect(queryByText('Test Offerings (Dev)')).toBeNull();
    expect(queryByText('Reset Purchase (Dev)')).toBeNull();
  });

  it('subscribes to monthly plan when monthly is selected', () => {
    const { getByTestId } = render(<PremiumScreen />);

    fireEvent.press(getByTestId('plan-monthly'));
    fireEvent.press(getByTestId('subscribe-button'));

    expect(mockPurchasePremium).toHaveBeenCalledWith('monthly');
  });

  it('subscribes to yearly plan when yearly is selected', () => {
    const { getByTestId } = render(<PremiumScreen />);

    fireEvent.press(getByTestId('plan-monthly'));
    fireEvent.press(getByTestId('plan-yearly'));
    fireEvent.press(getByTestId('subscribe-button'));

    expect(mockPurchasePremium).toHaveBeenCalledWith('yearly');
  });

  it('does not render free-trial toggle controls', () => {
    const { queryByTestId, queryByText } = render(<PremiumScreen />);

    expect(queryByTestId('free-trial-toggle')).toBeNull();
    expect(queryByTestId('free-trial-helper-text')).toBeNull();
    expect(queryByTestId('free-trial-inline-message')).toBeNull();
    expect(queryByText('One Week Free')).toBeNull();
  });

  it('does not show trial helper text when yearly is selected', () => {
    const { getByTestId } = render(<PremiumScreen />);

    fireEvent.press(getByTestId('plan-yearly'));

    expect(getByTestId('billing-helper-text')).toHaveTextContent(
      '$12.00/year. Cancel anytime.'
    );
  });

  it('falls back to the email prefix when the auth display name is blank', () => {
    mockAuthState.user = {
      displayName: '   ',
      email: 'fallback.user@example.com',
      isAnonymous: false,
    };

    const { getByText, queryByText } = render(<PremiumScreen />);

    expect(getByText("fallback.user, you're all set.")).toBeTruthy();
    expect(queryByText("You're all set.")).toBeNull();
    expect(getByText('Unlock a smoother way to use ShowSeek.')).toBeTruthy();
  });

  it('falls back to the generic ready title when both auth display name and email are blank', () => {
    mockAuthState.user = { displayName: '   ', email: null, isAnonymous: false };

    const { getByText, queryByText } = render(<PremiumScreen />);

    expect(getByText("You're all set.")).toBeTruthy();
    expect(queryByText(/, you're all set\./)).toBeNull();
    expect(getByText('Unlock a smoother way to use ShowSeek.')).toBeTruthy();
  });

  it('keeps the close button immediately available on the regular premium screen', () => {
    const { getByTestId } = render(<PremiumScreen />);

    fireEvent.press(getByTestId('premium-close-button'));

    expect(mockRouterBack).toHaveBeenCalledTimes(1);
  });

  it('shows monthly trial-eligible helper text when monthly is selected and eligible', () => {
    mockPremiumState.billingDetails = {
      ...createBillingDetails(),
      monthly: {
        hasTrialAvailable: true,
        recurringPeriod: {
          iso8601: 'P1M',
          unit: 'month',
          value: 1,
        },
        recurringPrice: '$3.00',
        storeLabelKey: 'premium.storeNameGooglePlay',
        trialPeriod: {
          iso8601: 'P7D',
          unit: 'day',
          value: 7,
        },
      },
      yearly: createBillingDetails().yearly,
    };
    mockPremiumState.monthlyTrial = {
      isEligible: true,
      offerToken: null,
      reasonKey: null,
    };

    const { getByTestId, queryByTestId } = render(<PremiumScreen />);

    expect(getByTestId('plan-monthly-badge')).toHaveTextContent('7-day trial');

    fireEvent.press(getByTestId('plan-monthly'));

    expect(getByTestId('billing-helper-text')).toHaveTextContent(
      '7 days free, then $3.00/month. Cancel anytime.'
    );
  });

  it('does not show helper text when monthly trial is unavailable', () => {
    mockPremiumState.monthlyTrial = {
      isEligible: false,
      offerToken: null,
      reasonKey: 'premium.freeTrialUsedMessage',
    };

    const { getByTestId, queryByTestId } = render(<PremiumScreen />);

    expect(queryByTestId('plan-monthly-badge')).toBeNull();

    fireEvent.press(getByTestId('plan-monthly'));

    expect(getByTestId('billing-helper-text')).toHaveTextContent(
      '$3.00/month. Cancel anytime.'
    );
  });

  it('shows the monthly trial badge by default when eligible', () => {
    mockPremiumState.billingDetails = {
      ...createBillingDetails(),
      monthly: {
        hasTrialAvailable: true,
        recurringPeriod: {
          iso8601: 'P1M',
          unit: 'month',
          value: 1,
        },
        recurringPrice: '$3.00',
        storeLabelKey: 'premium.storeNameGooglePlay',
        trialPeriod: {
          iso8601: 'P7D',
          unit: 'day',
          value: 7,
        },
      },
      yearly: createBillingDetails().yearly,
    };
    mockPremiumState.monthlyTrial = {
      isEligible: true,
      offerToken: null,
      reasonKey: null,
    };

    const { getByTestId, queryByTestId } = render(<PremiumScreen />);

    expect(getByTestId('plan-monthly-badge')).toHaveTextContent('7-day trial');
    // Only one badge at a time: the trial badge replaces the yearly save badge.
    expect(queryByTestId('plan-yearly-badge')).toBeNull();
    expect(getByTestId('billing-helper-text')).toHaveTextContent(
      '7 days free, then $3.00/month. Cancel anytime.'
    );
  });

  it('shows the free-trial CTA only when monthly is selected and eligible', () => {
    mockPremiumState.billingDetails = {
      ...createBillingDetails(),
      monthly: {
        hasTrialAvailable: true,
        recurringPeriod: {
          iso8601: 'P1M',
          unit: 'month',
          value: 1,
        },
        recurringPrice: '$3.00',
        storeLabelKey: 'premium.storeNameGooglePlay',
        trialPeriod: {
          iso8601: 'P7D',
          unit: 'day',
          value: 7,
        },
      },
      yearly: createBillingDetails().yearly,
    };
    mockPremiumState.monthlyTrial = {
      isEligible: true,
      offerToken: null,
      reasonKey: null,
    };

    const { getByTestId, getByText, queryByText } = render(<PremiumScreen />);

    // Monthly is the default selection, so the trial CTA shows immediately.
    expect(getByText('Try free for 7 days')).toBeTruthy();
    expect(queryByText('Continue')).toBeNull();

    fireEvent.press(getByTestId('plan-yearly'));

    expect(getByText('Continue')).toBeTruthy();
    expect(queryByText('Try free for 7 days')).toBeNull();

    fireEvent.press(getByTestId('plan-monthly'));

    expect(getByText('Try free for 7 days')).toBeTruthy();
    expect(queryByText('Continue')).toBeNull();
  });

  it('keeps the generic CTA when monthly is selected but trial is ineligible', () => {
    const { getByTestId, getByText, queryByText } = render(<PremiumScreen />);

    fireEvent.press(getByTestId('plan-monthly'));

    expect(getByText('Continue')).toBeTruthy();
    expect(queryByText('Try free for 7 days')).toBeNull();
  });

  it('shows the annual monthly-equivalent price with a billed-as second line', () => {
    mockPremiumState.billingDetails = createBillingDetails();
    mockPremiumState.billingDetails.yearly.pricePerMonthDisplay = '$1.00';

    const { getByText } = render(<PremiumScreen />);

    expect(getByText('$1.00 / Month')).toBeTruthy();
    expect(getByText('Billed as $12.00/year')).toBeTruthy();
  });

  it('falls back to the yearly price without a second line when no monthly equivalent is available', () => {
    const { getByText, queryByText } = render(<PremiumScreen />);

    expect(getByText('$12.00 / Year')).toBeTruthy();
    expect(queryByText(/Billed as/)).toBeNull();
  });

  it('shows generic restore error message when restore fails without an error message', async () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(jest.fn());
    mockRestorePurchases.mockRejectedValueOnce({});
    const { getByText } = render(<PremiumScreen />);

    fireEvent.press(getByText('Restore'));

    await waitFor(() => {
      expect(alertSpy).toHaveBeenCalledWith('Restore Failed', 'Something went wrong');
    });

    alertSpy.mockRestore();
  });

  it('prompts for account instead of showing restore alerts when restore requires auth', async () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(jest.fn());
    const authRequiredError = new Error('AUTH_REQUIRED') as Error & { code: string };
    authRequiredError.code = 'AUTH_REQUIRED';
    mockRestorePurchases.mockRejectedValueOnce(authRequiredError);

    const { getByText } = render(<PremiumScreen />);

    fireEvent.press(getByText('Restore'));

    await waitFor(() => {
      expect(mockRequireAccount).toHaveBeenCalledTimes(1);
    });

    expect(alertSpy).not.toHaveBeenCalled();
    alertSpy.mockRestore();
  });

  it('prompts for account instead of showing purchase alerts when purchase requires auth', async () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(jest.fn());
    const authRequiredError = new Error('AUTH_REQUIRED') as Error & { code: string };
    authRequiredError.code = 'AUTH_REQUIRED';
    mockPurchasePremium.mockRejectedValueOnce(authRequiredError);

    const { getByTestId } = render(<PremiumScreen />);

    fireEvent.press(getByTestId('subscribe-button'));

    await waitFor(() => {
      expect(mockRequireAccount).toHaveBeenCalledTimes(1);
    });

    expect(alertSpy).not.toHaveBeenCalled();
    alertSpy.mockRestore();
  });
});
