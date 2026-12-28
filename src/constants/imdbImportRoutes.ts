import type { Route } from 'expo-router';

/** In Settings. Onboarding has its own (src/context/OnboardingImportHostContext.tsx). */
export const IMDB_IMPORT_ROUTES: { select: Route; progress: Route } = {
  select: '/(tabs)/profile/imdb-import',
  progress: '/(tabs)/profile/imdb-import-progress',
};
