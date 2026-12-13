import { AccountPrompt, AccountPromptProps } from '@/src/components/profile/AccountPrompt';
import { fireEvent, render } from '@testing-library/react-native';
import React from 'react';

describe('AccountPrompt', () => {
  const createProps = (overrides: Partial<AccountPromptProps> = {}): AccountPromptProps => ({
    isGuest: false,
    isPremium: false,
    isPremiumLoading: false,
    isSigningOut: false,
    onSignIn: jest.fn(),
    onUpgrade: jest.fn(),
    ...overrides,
  });

  it('asks free users to upgrade', () => {
    const props = createProps();
    const { getByText, getByTestId } = render(<AccountPrompt {...props} />);

    expect(getByText('Upgrade to Premium')).toBeTruthy();

    fireEvent.press(getByTestId('account-prompt-upgrade'));

    expect(props.onUpgrade).toHaveBeenCalledTimes(1);
    expect(props.onSignIn).not.toHaveBeenCalled();
  });

  it('renders nothing for premium users', () => {
    const { toJSON } = render(<AccountPrompt {...createProps({ isPremium: true })} />);

    expect(toJSON()).toBeNull();
  });

  it('shows the trial countdown on one line, tinted and outlined, and upgrades on tap', () => {
    const props = createProps({ trialDaysLeft: 5 });
    const { getByText, getByTestId, queryByTestId } = render(<AccountPrompt {...props} />);

    const label = getByText('5 days left in trial');
    expect(label.props.numberOfLines).toBe(1);
    expect(queryByTestId('account-prompt-upgrade')).toBeNull();

    const banner = getByTestId('account-prompt-trial');
    const bannerStyle = Object.assign({}, ...[banner.props.style].flat(Infinity).filter(Boolean));
    expect(bannerStyle.borderWidth).toBeGreaterThan(0);
    expect(bannerStyle.backgroundColor).toMatch(/^rgba\(/);
    expect(bannerStyle.borderColor).toMatch(/^rgba\(/);

    fireEvent.press(banner);
    expect(props.onUpgrade).toHaveBeenCalledTimes(1);
  });

  it('calls out the last day of the trial', () => {
    const { getByText } = render(<AccountPrompt {...createProps({ trialDaysLeft: 1 })} />);

    expect(getByText('Last day of trial')).toBeTruthy();
  });

  it('shows nothing to a trial user where no countdown is passed (the Settings tab)', () => {
    const { toJSON } = render(<AccountPrompt {...createProps({ isPremium: true })} />);

    expect(toJSON()).toBeNull();
  });

  it('renders nothing while premium status resolves, so premium users see no flash', () => {
    const { toJSON } = render(<AccountPrompt {...createProps({ isPremiumLoading: true })} />);

    expect(toJSON()).toBeNull();
  });

  it('asks guests to sign in without waiting on premium status', () => {
    const props = createProps({ isGuest: true, isPremiumLoading: true });
    const { getByText, getByTestId } = render(<AccountPrompt {...props} />);

    expect(getByText('Sign in or create an account')).toBeTruthy();

    fireEvent.press(getByTestId('account-prompt-sign-in'));

    expect(props.onSignIn).toHaveBeenCalledTimes(1);
    expect(props.onUpgrade).not.toHaveBeenCalled();
  });

  it('ignores presses while the guest session is ending', () => {
    const props = createProps({ isGuest: true, isSigningOut: true });
    const { getByTestId } = render(<AccountPrompt {...props} />);

    fireEvent.press(getByTestId('account-prompt-sign-in'));

    expect(props.onSignIn).not.toHaveBeenCalled();
  });
});
