import { favoritePersonsService } from '@/src/services/FavoritePersonsService';
import { listService, type ListMediaItem } from '@/src/services/ListService';
import { preferencesService } from '@/src/services/PreferencesService';
import { auth, db } from '@/src/firebase/config';
import { mergeUserDocumentCache } from '@/src/services/UserDocumentCache';
import { isOnboardingNameForgotten } from '@/src/utils/onboardingDraft';
import { resolvePreferredDisplayName } from '@/src/utils/userUtils';
import { raceWithTimeout } from '@/src/utils/timeout';
import { updateProfile, type User } from 'firebase/auth';
import { doc, setDoc } from 'firebase/firestore';
import { EMPTY_ONBOARDING_SELECTIONS, type OnboardingSelections } from '@/src/types/onboarding';

/**
 * OnboardingService
 *
 * Saves the onboarding answers to the signed-in account. Every answer is tried on its own, and
 * the ones that fail are handed back so they can be tried again later: a slow or failed write
 * never keeps anyone out of the app or loses the rest.
 */
type OnboardingFailure = {
  label: string;
  reason: unknown;
};

type OnboardingTask = {
  label: string;
  run: () => Promise<unknown>;
  /** Copy this task's answers into the ones left to save. */
  keep: (leftover: OnboardingSelections) => void;
};

const RETRYABLE_FIRESTORE_CODES = new Set([
  'deadline-exceeded',
  'firestore/deadline-exceeded',
  'unavailable',
  'firestore/unavailable',
]);

const getErrorMessage = (reason: unknown): string => {
  if (reason instanceof Error) {
    return reason.message;
  }

  if (typeof reason === 'string') {
    return reason;
  }

  return '';
};

const isRetryableOnboardingError = (reason: unknown): boolean => {
  const code = (reason as { code?: string } | null)?.code;
  if (code && RETRYABLE_FIRESTORE_CODES.has(code)) {
    return true;
  }

  const message = getErrorMessage(reason).toLowerCase();
  return (
    message.includes('timed out') ||
    message.includes('timeout') ||
    message.includes('deadline exceeded') ||
    message.includes('deadline-exceeded') ||
    message.includes('network error') ||
    message.includes('unavailable')
  );
};

const runTask = async (task: OnboardingTask): Promise<OnboardingFailure | null> => {
  try {
    await task.run();
    return null;
  } catch (reason) {
    return {
      label: task.label,
      reason,
    };
  }
};

class OnboardingService {
  /**
   * Save the answers to `userId`, which must be the signed-in account. Returns the answers that
   * couldn't be saved, or null when everything was. `onProgress` gets the share of answers
   * dealt with so far, from 0 to 1.
   */
  async saveOnboarding(
    userId: string,
    selections: OnboardingSelections,
    onProgress?: (progress: number) => void
  ): Promise<OnboardingSelections | null> {
    // The services below write to whoever is signed in, so check before each write.
    const requireSameUser = () => {
      const currentUser = auth.currentUser;
      if (currentUser?.uid !== userId) {
        throw new Error('The signed-in account changed');
      }
      return currentUser;
    };

    const tasks = this.buildTasks(selections, requireSameUser);
    let finishedCount = 0;
    const results = await Promise.all(
      tasks.map(async (task) => {
        const guarded = { ...task, run: async () => (requireSameUser(), task.run()) };
        const firstFailure = await runTask(guarded);
        const failure =
          firstFailure && isRetryableOnboardingError(firstFailure.reason)
            ? await runTask(guarded)
            : firstFailure;
        finishedCount += 1;
        onProgress?.(finishedCount / tasks.length);
        return failure ? { failure, task } : null;
      })
    );

    const failed = results.filter((result) => result !== null);
    if (failed.length === 0) {
      return null;
    }

    console.warn(
      '[OnboardingService] Some onboarding answers were not saved:',
      failed.map(({ failure }) => failure)
    );
    const leftover: OnboardingSelections = {
      ...EMPTY_ONBOARDING_SELECTIONS,
      language: selections.language,
    };
    failed.forEach(({ task }) => task.keep(leftover));
    return leftover;
  }

  private buildTasks(
    selections: OnboardingSelections,
    requireSameUser: () => User
  ): OnboardingTask[] {
    const tasks: OnboardingTask[] = [];

    // 0. Name, language, region and accent color → Firebase Auth profile + user document
    tasks.push({
      label: 'user-profile',
      run: async () => {
        const currentUser = requireSameUser();
        const displayName = resolvePreferredDisplayName(
          // Changed in the profile while this save was running: that name wins.
          isOnboardingNameForgotten(currentUser.uid) ? null : selections.displayName,
          currentUser.displayName,
          currentUser.email
        );
        if (displayName && currentUser.displayName?.trim() !== displayName) {
          await raceWithTimeout(updateProfile(currentUser, { displayName }));
        }

        const updates: Record<string, unknown> = {
          // Checked again: it may have changed during the write above.
          ...(displayName && !isOnboardingNameForgotten(currentUser.uid) ? { displayName } : {}),
          ...(selections.language ? { language: selections.language } : {}),
          ...(selections.region ? { region: selections.region } : {}),
          ...(selections.accentColor ? { accentColor: selections.accentColor } : {}),
        };
        if (Object.keys(updates).length > 0) {
          await raceWithTimeout(
            setDoc(doc(db, 'users', currentUser.uid), updates, { merge: true })
          );
          mergeUserDocumentCache(currentUser.uid, updates);
        }
      },
      keep: (leftover) => {
        leftover.displayName = selections.displayName;
        leftover.region = selections.region;
        leftover.accentColor = selections.accentColor;
      },
    });

    // 1. Preferences
    if (selections.homeScreenLists.length > 0) {
      tasks.push({
        label: 'home-screen-lists',
        run: () =>
          preferencesService.updatePreference('homeScreenLists', selections.homeScreenLists),
        keep: (leftover) => {
          leftover.homeScreenLists = selections.homeScreenLists;
        },
      });
    }

    if (selections.selectedGenreIds.length > 0) {
      tasks.push({
        label: 'favorite-movie-genres',
        run: () =>
          preferencesService.updatePreference('favoriteMovieGenreIds', selections.selectedGenreIds),
        keep: (leftover) => {
          leftover.selectedGenreIds = selections.selectedGenreIds;
        },
      });
    }

    if (selections.selectedTVGenreIds.length > 0) {
      tasks.push({
        label: 'favorite-tv-genres',
        run: () =>
          preferencesService.updatePreference('favoriteTVGenreIds', selections.selectedTVGenreIds),
        keep: (leftover) => {
          leftover.selectedTVGenreIds = selections.selectedTVGenreIds;
        },
      });
    }

    // 2. TV Shows → Currently Watching list
    for (const show of selections.selectedTVShows) {
      const mediaItem: Omit<ListMediaItem, 'addedAt'> = {
        id: show.id,
        title: show.name,
        name: show.name,
        poster_path: show.poster_path,
        media_type: 'tv',
        vote_average: show.vote_average,
        release_date: show.first_air_date || '',
        first_air_date: show.first_air_date,
        genre_ids: show.genre_ids,
      };
      tasks.push({
        label: `tv-show-${show.id}`,
        run: () => listService.addToList('currently-watching', mediaItem, 'Watching'),
        keep: (leftover) => {
          leftover.selectedTVShows = [...leftover.selectedTVShows, show];
        },
      });
    }

    // 3. Movies → Favorites + Already Watched
    for (const movie of selections.selectedMovies) {
      const mediaItem: Omit<ListMediaItem, 'addedAt'> = {
        id: movie.id,
        title: movie.title,
        poster_path: movie.poster_path,
        media_type: 'movie',
        vote_average: movie.vote_average,
        release_date: movie.release_date || '',
        genre_ids: movie.genre_ids,
      };
      // Either list failing keeps the movie: adding it to the other one again is harmless.
      const keep = (leftover: OnboardingSelections) => {
        if (!leftover.selectedMovies.some(({ id }) => id === movie.id)) {
          leftover.selectedMovies = [...leftover.selectedMovies, movie];
        }
      };
      tasks.push({
        label: `movie-favorites-${movie.id}`,
        run: () => listService.addToList('favorites', mediaItem, 'Favorites'),
        keep,
      });
      tasks.push({
        label: `movie-already-watched-${movie.id}`,
        run: () => listService.addToList('already-watched', mediaItem, 'Already Watched'),
        keep,
      });
    }

    // 4. Actors → Favorite Persons
    for (const actor of selections.selectedActors) {
      tasks.push({
        label: `actor-${actor.id}`,
        run: () =>
          favoritePersonsService.addFavoritePerson({
            id: actor.id,
            name: actor.name,
            profile_path: actor.profile_path,
            known_for_department: actor.known_for_department,
          }),
        keep: (leftover) => {
          leftover.selectedActors = [...leftover.selectedActors, actor];
        },
      });
    }

    return tasks;
  }
}

export const onboardingService = new OnboardingService();
