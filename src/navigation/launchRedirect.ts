import type { OnboardingImportStage } from '@/src/utils/onboardingImport';

export interface LaunchState {
  /** The first part of the current route, e.g. `(tabs)`. */
  section: string | undefined;
  isSignedIn: boolean;
  /** First-launch onboarding was passed on this device. */
  hasCompletedOnboarding: boolean | null;
  /** A new account's answers are being saved, or (reverse trial off) the paywall is due. */
  needsAccountSetup: boolean;
  /** Set while someone who chose to import from another app is still in onboarding. */
  importStage: OnboardingImportStage | null;
  /** Where a signed-in user starts. */
  homeRoute: string;
}

/** The route the user has to be sent to, or null when they may stay where they are. */
export function getLaunchRedirect({
  section,
  isSignedIn,
  hasCompletedOnboarding,
  needsAccountSetup,
  importStage,
  homeRoute,
}: LaunchState): string | null {
  const stayIn = (allowed: string[], otherwise: string) =>
    section !== undefined && allowed.includes(section) ? null : otherwise;

  if (!isSignedIn) {
    if (hasCompletedOnboarding) return stayIn(['(auth)'], '/(auth)/sign-in');
    // First launch: the questions come before sign-in, unless an import was chosen instead.
    return stayIn(
      importStage === 'sign-in' ? ['onboarding', '(auth)'] : ['onboarding'],
      '/onboarding'
    );
  }

  if (needsAccountSetup) return stayIn(['personalized-onboarding'], '/personalized-onboarding');
  // An account without Premium can open the Premium screen from the import.
  if (importStage === 'import')
    return stayIn(['onboarding-import', 'premium'], '/onboarding-import');
  if (importStage === 'questions') return stayIn(['onboarding'], '/onboarding');

  return section !== undefined && ['(auth)', 'onboarding', 'onboarding-import'].includes(section)
    ? homeRoute
    : null;
}
