import AccountScreen from '@/app/(tabs)/profile/account';
import { fireEvent, render } from '@testing-library/react-native';
import React from 'react';

const mockAuth = { user: null as unknown, isGuest: false };
const mockLogic = {
  isPremium: false,
  isPaidPremium: false,
  reverseTrial: { daysLeft: 0 },
  isPremiumLoading: false,
  isSigningOut: false,
  isDeletingAccount: false,
  handleExportData: jest.fn(),
  handleDeleteAccount: jest.fn(),
  handleSignOut: jest.fn(),
  handleUpgradePress: jest.fn(),
};

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
}));

jest.mock('expo-image', () => ({
  Image: 'Image',
}));

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
}));

jest.mock('@/src/context/auth', () => ({
  useAuth: () => mockAuth,
}));

jest.mock('@/src/hooks/useProfileLogic', () => ({
  useProfileLogic: () => mockLogic,
}));

let mockProfileBackground: {
  path: string;
  kind: 'backdrop' | 'poster';
  focus?: { x: number; y: number };
} | null = null;
const mockSetProfileBackground = jest.fn(() => Promise.resolve());
jest.mock('@/src/hooks/useProfileBackground', () => ({
  useProfileBackground: () => ({
    profileBackground: mockProfileBackground,
    setProfileBackground: mockSetProfileBackground,
    isSaving: false,
  }),
}));

describe('AccountScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAuth.user = { displayName: 'Kevin', email: 'kevin@example.com', photoURL: null };
    mockAuth.isGuest = false;
    mockLogic.isPremium = false;
    mockLogic.isPaidPremium = false;
    mockLogic.reverseTrial = { daysLeft: 0 };
    mockLogic.isDeletingAccount = false;
    mockLogic.isSigningOut = false;
    mockProfileBackground = null;
  });

  it('shows the profile background behind the identity block when one is set', () => {
    mockProfileBackground = { path: '/backdrop.jpg', kind: 'backdrop' };
    const { getByTestId } = render(<AccountScreen />);

    expect(getByTestId('profile-background-image').props.source.uri).toContain('/backdrop.jpg');
  });

  it('crops a poster background from the top', () => {
    mockProfileBackground = { path: '/poster.jpg', kind: 'poster' };
    const { getByTestId } = render(<AccountScreen />);

    expect(getByTestId('profile-background-image').props.contentPosition).toEqual({
      left: '50%',
      top: '0%',
    });
  });

  it('shows the part chosen when positioning it', () => {
    mockProfileBackground = { path: '/backdrop.jpg', kind: 'backdrop', focus: { x: 0.2, y: 0.8 } };
    const { getByTestId } = render(<AccountScreen />);

    expect(getByTestId('profile-background-image').props.contentPosition).toEqual({
      left: '20%',
      top: '80%',
    });
  });

  it('shows no background when none is set, or to guests', () => {
    expect(render(<AccountScreen />).queryByTestId('profile-background')).toBeNull();

    mockProfileBackground = { path: '/backdrop.jpg', kind: 'backdrop' };
    mockAuth.isGuest = true;
    expect(render(<AccountScreen />).queryByTestId('profile-background')).toBeNull();
  });

  it('shows identity and all account actions to a signed-in user', () => {
    const { getByText } = render(<AccountScreen />);

    expect(getByText('Kevin')).toBeTruthy();
    expect(getByText('kevin@example.com')).toBeTruthy();
    expect(getByText('Export Data')).toBeTruthy();
    expect(getByText('Delete Account')).toBeTruthy();
    expect(getByText('Sign Out')).toBeTruthy();
  });

  it('opens the edit profile screen for signed-in users', () => {
    const { getByTestId } = render(<AccountScreen />);

    fireEvent.press(getByTestId('action-button-edit-profile'));

    expect(mockPush).toHaveBeenCalledWith('/(tabs)/profile/edit-profile');
  });

  it('does not offer profile editing to guests', () => {
    mockAuth.isGuest = true;
    const { queryByTestId } = render(<AccountScreen />);

    expect(queryByTestId('action-button-edit-profile')).toBeNull();
  });

  it('wires each account action to its handler', () => {
    const { getByTestId } = render(<AccountScreen />);

    fireEvent.press(getByTestId('action-button-export-data'));
    fireEvent.press(getByTestId('action-button-delete-account'));
    fireEvent.press(getByTestId('action-button-sign-out'));

    expect(mockLogic.handleExportData).toHaveBeenCalledTimes(1);
    expect(mockLogic.handleDeleteAccount).toHaveBeenCalledTimes(1);
    expect(mockLogic.handleSignOut).toHaveBeenCalledTimes(1);
  });

  it('offers free users an upgrade', () => {
    const { getByTestId } = render(<AccountScreen />);

    fireEvent.press(getByTestId('account-prompt-upgrade'));

    expect(mockLogic.handleUpgradePress).toHaveBeenCalledTimes(1);
  });

  it('shows premium status instead of an upgrade to premium users', () => {
    mockLogic.isPremium = true;
    mockLogic.isPaidPremium = true;
    const { getByText, queryByTestId } = render(<AccountScreen />);

    expect(getByText('Premium Member')).toBeTruthy();
    expect(queryByTestId('account-prompt-upgrade')).toBeNull();
  });

  it('shows the days left in the reverse trial with a way to upgrade', () => {
    mockLogic.isPremium = true;
    mockLogic.reverseTrial = { daysLeft: 5 };
    const { getByTestId, getByText, queryByTestId } = render(<AccountScreen />);

    expect(getByText('5 days left in your free trial')).toBeTruthy();
    expect(queryByTestId('account-prompt-upgrade')).toBeNull();

    fireEvent.press(getByTestId('account-prompt-trial'));
    expect(mockLogic.handleUpgradePress).toHaveBeenCalledTimes(1);
  });

  it('calls out the last day of the reverse trial', () => {
    mockLogic.isPremium = true;
    mockLogic.reverseTrial = { daysLeft: 1 };
    const { getByText } = render(<AccountScreen />);

    expect(getByText('Last day of your free trial')).toBeTruthy();
  });

  it('asks a user whose trial ended to upgrade like any free user', () => {
    mockLogic.reverseTrial = { daysLeft: 0 };
    const { getByTestId, queryByTestId } = render(<AccountScreen />);

    expect(getByTestId('account-prompt-upgrade')).toBeTruthy();
    expect(queryByTestId('account-prompt-trial')).toBeNull();
  });

  it('does not call a reverse-trial user a Premium Member', () => {
    mockLogic.isPremium = true;
    mockLogic.isPaidPremium = false;
    const { queryByText } = render(<AccountScreen />);

    expect(queryByText('Premium Member')).toBeNull();
  });

  it('gives guests a sign-in prompt, sign out, and delete, but no export', () => {
    mockAuth.isGuest = true;
    mockAuth.user = { displayName: null, email: null, photoURL: null, isAnonymous: true };
    const { getByText, getByTestId, queryByText } = render(<AccountScreen />);

    expect(getByText('Guest User')).toBeTruthy();
    expect(queryByText('Export Data')).toBeNull();
    expect(getByText('Delete Account')).toBeTruthy();
    expect(getByText('Sign Out')).toBeTruthy();

    fireEvent.press(getByTestId('account-prompt-sign-in'));

    expect(mockLogic.handleSignOut).toHaveBeenCalledTimes(1);
  });

  it('shows loading states and blocks repeat presses', () => {
    mockLogic.isDeletingAccount = true;
    mockLogic.isSigningOut = true;
    const { getByText, getByTestId } = render(<AccountScreen />);

    expect(getByText('Deleting Account...')).toBeTruthy();
    expect(getByText('Signing Out...')).toBeTruthy();

    fireEvent.press(getByTestId('action-button-deleting-account...'));
    fireEvent.press(getByTestId('action-button-signing-out...'));

    expect(mockLogic.handleDeleteAccount).not.toHaveBeenCalled();
    expect(mockLogic.handleSignOut).not.toHaveBeenCalled();
  });
});
