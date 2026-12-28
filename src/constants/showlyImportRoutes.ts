import type { Route } from 'expo-router';

/** In Settings. Onboarding has its own (src/context/OnboardingImportHostContext.tsx). */
export const SHOWLY_IMPORT_ROUTES: { select: Route; progress: Route } = {
  select: '/(tabs)/profile/showly-import',
  progress: '/(tabs)/profile/showly-import-progress',
};
