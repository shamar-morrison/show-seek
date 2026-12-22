/**
 * Onboarding Types
 *
 * Type definitions for the personalized onboarding questions, asked on first launch before
 * sign-in. The answers wait on the phone (src/utils/onboardingDraft.ts) for a new account.
 */

import type { Movie, Person, TVShow } from '@/src/api/tmdb';
import { DEFAULT_LANGUAGE, type SupportedLanguageCode } from '@/src/constants/supportedLanguages';
import type { HomeScreenListItem } from '@/src/types/preferences';

/**
 * Aggregated selections collected across all onboarding steps
 */
export interface OnboardingSelections {
  /** Selected region code (e.g., 'US', 'GB') */
  region: string | null;
  /** User's chosen display name */
  displayName: string;
  /** Selected streaming service IDs. Only used to pick the movies and shows offered later on. */
  streamingProviderIds: number[];
  /** Selected home screen list items */
  homeScreenLists: HomeScreenListItem[];
  /** Selected TMDB language code */
  language: SupportedLanguageCode;
  /** Selected favorite genre IDs (max 3) */
  selectedGenreIds: number[];
  /** Selected favorite TV genre IDs (max 3) */
  selectedTVGenreIds: number[];
  /** TV shows the user is currently watching */
  selectedTVShows: TVShow[];
  /** Movies the user loves */
  selectedMovies: Movie[];
  /** Actors the user loves */
  selectedActors: Person[];
  /** Selected accent color hex */
  accentColor: string | null;
}

/**
 * Default empty onboarding selections
 */
export const EMPTY_ONBOARDING_SELECTIONS: OnboardingSelections = {
  region: null,
  displayName: '',
  streamingProviderIds: [],
  homeScreenLists: [],
  language: DEFAULT_LANGUAGE,
  selectedGenreIds: [],
  selectedTVGenreIds: [],
  selectedTVShows: [],
  selectedMovies: [],
  selectedActors: [],
  accentColor: null,
};

/**
 * Step identifiers for the onboarding flow
 */
export type OnboardingStepId =
  | 'region'
  | 'display-name'
  | 'streaming-providers'
  | 'favorite-lists'
  | 'languages'
  | 'genres'
  | 'tv-genres'
  | 'tv-shows'
  | 'movies'
  | 'actors'
  | 'accent-color'
  | 'notifications';

/**
 * Step configuration
 */
export interface OnboardingStep {
  id: OnboardingStepId;
  titleKey: string;
}

export const ONBOARDING_STEPS: OnboardingStep[] = [
  { id: 'region', titleKey: 'personalOnboarding.regionTitle' },
  { id: 'display-name', titleKey: 'personalOnboarding.displayNameTitle' },
  { id: 'streaming-providers', titleKey: 'personalOnboarding.streamingProvidersTitle' },
  { id: 'favorite-lists', titleKey: 'personalOnboarding.listsTitle' },
  { id: 'languages', titleKey: 'personalOnboarding.languagesTitle' },
  { id: 'genres', titleKey: 'personalOnboarding.genresTitle' },
  { id: 'movies', titleKey: 'personalOnboarding.moviesTitle' },
  { id: 'notifications', titleKey: 'personalOnboarding.notificationsTitle' },
  { id: 'tv-genres', titleKey: 'personalOnboarding.tvGenresTitle' },
  { id: 'tv-shows', titleKey: 'personalOnboarding.tvShowsTitle' },
  { id: 'actors', titleKey: 'personalOnboarding.actorsTitle' },
  { id: 'accent-color', titleKey: 'personalOnboarding.accentColorTitle' },
];

/** Whether the user answered anything beyond the language and region they start with. */
export const hasOnboardingPicks = (selections: OnboardingSelections): boolean =>
  selections.region !== null ||
  selections.displayName.trim().length > 0 ||
  selections.accentColor !== null ||
  [
    selections.streamingProviderIds,
    selections.homeScreenLists,
    selections.selectedGenreIds,
    selections.selectedTVGenreIds,
    selections.selectedTVShows,
    selections.selectedMovies,
    selections.selectedActors,
  ].some((picks) => picks.length > 0);
