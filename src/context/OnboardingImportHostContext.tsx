import type { ImportOutcome } from '@/src/utils/importOutcome';
import type { Route } from 'expo-router';
import { createContext, useContext, useEffect } from 'react';

/**
 * Set while the import screens are open in onboarding (app/onboarding-import) instead of in
 * Settings. They then use the routes there and report how the import goes, so the bar at the
 * bottom can offer to go on.
 */
interface OnboardingImportHost {
  /** The list of apps is showing, to pick another one. */
  isChoosingSource: boolean;
  goToSourceList: () => void;
  closeSourceList: () => void;
  reportOutcome: (outcome: ImportOutcome) => void;
}

interface ImportRoutes {
  /** Where the file is chosen. */
  select: Route;
  progress: Route;
}

// Expo adds new routes to its generated types the next time the dev server starts.
const ONBOARDING_IMPORT_ROUTES: ImportRoutes = {
  select: '/onboarding-import' as Route,
  progress: '/onboarding-import/progress' as Route,
};
export const ONBOARDING_IMPORT_TRAKT_ZIP_ROUTE = '/onboarding-import/trakt-zip' as Route;

export const OnboardingImportHostContext = createContext<OnboardingImportHost | null>(null);

/** Null when the import screen was opened from Settings. */
export const useOnboardingImportHost = () => useContext(OnboardingImportHostContext);

/** The routes an import screen goes to: its own in Settings, or the ones in onboarding. */
export function useImportRoutes(settingsRoutes: ImportRoutes): ImportRoutes {
  return useOnboardingImportHost() ? ONBOARDING_IMPORT_ROUTES : settingsRoutes;
}

/** Tell onboarding how the import goes. Does nothing in Settings. */
export function useReportImportOutcome(outcome: ImportOutcome): void {
  const reportOutcome = useOnboardingImportHost()?.reportOutcome;
  useEffect(() => {
    reportOutcome?.(outcome);
    // Leaving the screen: nothing is running there any more.
    return () => reportOutcome?.('idle');
  }, [outcome, reportOutcome]);
}
