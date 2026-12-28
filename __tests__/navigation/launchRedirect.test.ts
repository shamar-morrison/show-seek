import { getLaunchRedirect, type LaunchState } from '@/src/navigation/launchRedirect';

const redirect = (state: Partial<LaunchState>) =>
  getLaunchRedirect({
    section: '(tabs)',
    isSignedIn: true,
    hasCompletedOnboarding: true,
    needsAccountSetup: false,
    importStage: null,
    homeRoute: '/(tabs)/home',
    ...state,
  });

describe('getLaunchRedirect with an import chosen in onboarding', () => {
  it('lets a signed-out user reach sign-in on the first launch only with an import', () => {
    const signedOut = { isSignedIn: false, hasCompletedOnboarding: false, section: '(auth)' };
    expect(redirect(signedOut)).toBe('/onboarding');
    expect(redirect({ ...signedOut, importStage: 'sign-in' })).toBeNull();
    // Back on the sign-in screen returns to the list of apps.
    expect(redirect({ ...signedOut, section: 'onboarding', importStage: 'sign-in' })).toBeNull();
  });

  it('keeps the user on the import, except for the Premium screen', () => {
    expect(redirect({ section: '(auth)', importStage: 'import' })).toBe('/onboarding-import');
    expect(redirect({ section: '(tabs)', importStage: 'import' })).toBe('/onboarding-import');
    expect(redirect({ section: 'onboarding-import', importStage: 'import' })).toBeNull();
    expect(redirect({ section: 'premium', importStage: 'import' })).toBeNull();
  });

  it('puts the paywall or the saving of answers before the import', () => {
    expect(redirect({ section: '(auth)', needsAccountSetup: true, importStage: 'import' })).toBe(
      '/personalized-onboarding'
    );
  });

  it('opens the questions when nothing was imported', () => {
    expect(redirect({ section: 'onboarding-import', importStage: 'questions' })).toBe(
      '/onboarding'
    );
    expect(redirect({ section: 'onboarding', importStage: 'questions' })).toBeNull();
  });

  it('goes Home once the import is done', () => {
    expect(redirect({ section: 'onboarding-import' })).toBe('/(tabs)/home');
    expect(redirect({ section: '(tabs)' })).toBeNull();
  });
});
