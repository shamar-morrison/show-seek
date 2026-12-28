import type { Route } from 'expo-router';

/** In Settings. Onboarding has its own (src/context/OnboardingImportHostContext.tsx). */
export const SIMKL_IMPORT_ROUTES: { select: Route; progress: Route } = {
  select: '/(tabs)/profile/simkl-import',
  progress: '/(tabs)/profile/simkl-import-progress',
};

/** Simkl's export page (website only; the Simkl apps can't export). */
export const SIMKL_BACKUP_URL = 'https://simkl.com/apps/backup/';
