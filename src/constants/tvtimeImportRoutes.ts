import type { Route } from 'expo-router';

/** In Settings. Onboarding has its own (src/context/OnboardingImportHostContext.tsx). */
export const TVTIME_IMPORT_ROUTES: { select: Route; progress: Route } = {
  select: '/(tabs)/profile/tvtime-import',
  progress: '/(tabs)/profile/tvtime-import-progress',
};
