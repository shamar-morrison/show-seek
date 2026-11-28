import { MAX_FREE_ITEMS_PER_LIST } from '@/src/constants/lists';
import { LIST_MEMBERSHIP_INDEX_QUERY_KEY } from '@/src/constants/queryKeys';
import { READ_QUERY_CACHE_WINDOWS } from '@/src/config/readOptimization';
import { recordEngagement } from '@/src/services/reviewPromptService';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import type { Episode, Season } from '../api/tmdb';
import { auth } from '../firebase/config';
import { episodeTrackingService } from '../services/EpisodeTrackingService';
import { episodeRewatchService } from '../services/EpisodeRewatchService';
import { listService, type ListMediaItem, type UserList } from '../services/ListService';
import type { ShowRewatches } from '../types/episodeRewatches';
import type { EpisodeUndoRecord } from '../types/episodeUndo';
import type { TVShowEpisodeTracking } from '../types/episodeTracking';
import { DEFAULT_PREFERENCES, type UserPreferences } from '../types/preferences';
import { findListItemByRef, hasListItemByRef, type ListItemRef } from '../utils/listItemKeys';

const getUserId = () => {
  const currentUser = auth.currentUser;
  return currentUser && !currentUser.isAnonymous ? currentUser.uid : undefined;
};
export const getShowEpisodeTrackingQueryKey = (userId: string | undefined, tvShowId: number) =>
  ['episodeTracking', userId, tvShowId] as const;

/** A show's episode rewatches (see useEpisodeRewatches.ts); unwatching clears them. */
export const getShowRewatchesQueryKey = (userId: string | undefined, tvShowId: number) =>
  ['episodeRewatches', userId, tvShowId] as const;

export const invalidateEpisodeTrackingQueries = (
  queryClient: ReturnType<typeof useQueryClient>,
  userId: string,
  tvShowId: number
) =>
  Promise.all([
    queryClient.invalidateQueries({
      queryKey: getShowEpisodeTrackingQueryKey(userId, tvShowId),
    }),
    queryClient.invalidateQueries({ queryKey: ['episodeTracking', 'allShows', userId] }),
    queryClient.invalidateQueries({ queryKey: getShowRewatchesQueryKey(userId, tvShowId) }),
  ]);

/** The show's tracking as cached, read once when it isn't (or is stale). */
const readShowTracking = (queryClient: ReturnType<typeof useQueryClient>, tvShowId: number) =>
  queryClient.fetchQuery<TVShowEpisodeTracking | null>({
    queryKey: getShowEpisodeTrackingQueryKey(getUserId(), tvShowId),
    queryFn: () => episodeTrackingService.getShowTracking(tvShowId),
    staleTime: READ_QUERY_CACHE_WINDOWS.statusStaleTimeMs,
  });

/** The show's tracking for an undo record, or undefined when it can't be read. */
const readShowTrackingForUndo = async (
  queryClient: ReturnType<typeof useQueryClient>,
  tvShowId: number
): Promise<TVShowEpisodeTracking | null | undefined> => {
  try {
    return await readShowTracking(queryClient, tvShowId);
  } catch (error) {
    console.warn('[useEpisodeTracking] Could not read tracking for undo:', error);
    return undefined;
  }
};

/** The show's rewatches of `episodeKeys`, from the cache (read once if needed). */
const readRewatchesForUndo = async (
  queryClient: ReturnType<typeof useQueryClient>,
  tracking: TVShowEpisodeTracking | null | undefined,
  tvShowId: number,
  episodeKeys: string[]
): Promise<ShowRewatches> => {
  if (!tracking?.metadata?.hasRewatches) return {};
  const all = await queryClient.fetchQuery<ShowRewatches>({
    queryKey: getShowRewatchesQueryKey(getUserId(), tvShowId),
    queryFn: () => episodeRewatchService.getShowRewatches(tvShowId),
    staleTime: READ_QUERY_CACHE_WINDOWS.statusStaleTimeMs,
  });
  return Object.fromEntries(episodeKeys.filter((key) => all[key]).map((key) => [key, all[key]]));
};

/** The watched entries of `episodeKeys`, as they are now. */
const pickWatchedEntries = (
  tracking: TVShowEpisodeTracking | null | undefined,
  episodeKeys: string[]
) =>
  Object.fromEntries(
    episodeKeys
      .filter((key) => tracking?.episodes?.[key])
      .map((key) => [key, tracking!.episodes[key]])
  );

/**
 * The episodes of a season that aren't watched yet. Writing a watched episode again would reset
 * its watch date to now, so bulk marks only write these.
 */
const filterUnwatchedEpisodes = (
  tracking: TVShowEpisodeTracking | null,
  seasonNumber: number,
  episodes: Episode[]
) =>
  episodes.filter((episode) => !tracking?.episodes?.[`${seasonNumber}_${episode.episode_number}`]);

export const invalidateListQueries = (queryClient: ReturnType<typeof useQueryClient>, userId: string) =>
  Promise.all([
    queryClient.invalidateQueries({ queryKey: ['lists', userId] }),
    queryClient.invalidateQueries({
      queryKey: [LIST_MEMBERSHIP_INDEX_QUERY_KEY, userId],
      refetchType: 'active',
    }),
  ]);

export interface MarkEpisodeWatchedParams {
  tvShowId: number;
  seasonNumber: number;
  episodeNumber: number;
  episodeData: {
    episodeId: number;
    episodeName: string;
    episodeAirDate: string | null;
    runtimeMinutes?: number;
  };
  showMetadata: {
    tvShowName: string;
    posterPath: string | null;
  };
  /** When the episode was watched (epoch ms); defaults to now. Previous episodes use now. */
  watchedAt?: number;
  /**
   * Optional auto-add configuration for adding show to Watching list
   */
  autoAddOptions?: WatchingAutoAddOptions;
  /**
   * Optional configuration for marking previous episodes as watched
   */
  previousEpisodesOptions?: {
    /** All episodes in the current season (from TMDB) */
    seasonEpisodes: Episode[];
    /** Whether the preference is enabled */
    shouldMarkPrevious: boolean;
  };
}

/**
 * Parameters for marking an episode as unwatched
 */
export interface MarkEpisodeUnwatchedParams {
  tvShowId: number;
  seasonNumber: number;
  episodeNumber: number;
}

export interface WatchingAutoAddOptions {
  /** TV show status from TMDB (e.g., 'Returning Series', 'Ended', 'Canceled') */
  showStatus?: string;
  /** Whether auto-add is enabled (from user preferences) */
  shouldAutoAdd?: boolean;
  /** Cached list membership - map of listId to boolean */
  listMembership?: Record<string, boolean>;
  /** First air date for show metadata */
  firstAirDate?: string;
  /** Vote average for show metadata */
  voteAverage?: number;
  /** Genre IDs for show metadata */
  genreIds?: number[];
  /** Whether the user is a premium subscriber */
  isPremium?: boolean;
  /** Current number of items in the target list (for limit checking) */
  currentListCount?: number;
}

/**
 * Parameters for marking all episodes in a season as watched
 */
export interface MarkAllEpisodesWatchedParams {
  tvShowId: number;
  seasonNumber: number;
  episodes: Episode[];
  showMetadata: {
    tvShowName: string;
    posterPath: string | null;
  };
  autoAddOptions?: WatchingAutoAddOptions;
}

/**
 * Parameters for marking all episodes across all seasons in a TV show as watched
 */
export interface MarkShowAllEpisodesWatchedParams {
  tvShowId: number;
  episodesToMark: Array<{ seasonNumber: number; episode: Episode }>;
  showMetadata: {
    tvShowName: string;
    posterPath: string | null;
  };
  autoAddOptions?: WatchingAutoAddOptions;
  options?: {
    batchSize?: number;
    delayMs?: number;
    isCancelled?: () => boolean;
    onProgress?: (markedCount: number, totalCount: number) => void;
  };
}

/**
 * Parameters for marking all episodes in a season as unwatched
 */
export interface MarkAllEpisodesUnwatchedParams {
  tvShowId: number;
  seasonNumber: number;
  episodes: Episode[];
}

const maybeAutoAddToWatching = async ({
  tvShowId,
  showMetadata,
  autoAddOptions,
  logPrefix,
}: {
  tvShowId: number;
  showMetadata: {
    tvShowName: string;
    posterPath: string | null;
  };
  autoAddOptions?: WatchingAutoAddOptions;
  logPrefix:
    | 'useMarkEpisodeWatched'
    | 'useMarkAllEpisodesWatched'
    | 'useMarkShowAllEpisodesWatched';
}): Promise<boolean> => {
  const shouldAutoAdd = autoAddOptions?.shouldAutoAdd ?? true;

  if (
    !shouldAutoAdd ||
    !autoAddOptions?.listMembership ||
    autoAddOptions.listMembership['currently-watching']
  ) {
    return false;
  }

  const isPremium = autoAddOptions.isPremium ?? false;
  const currentCount = autoAddOptions.currentListCount ?? 0;
  if (!isPremium && currentCount >= MAX_FREE_ITEMS_PER_LIST) {
    console.log(`[${logPrefix}] Skipping auto-add: list limit reached for free user`);
    return false;
  }

  try {
    await listService.addToList(
      'currently-watching',
      {
        id: tvShowId,
        title: showMetadata.tvShowName,
        name: showMetadata.tvShowName,
        poster_path: showMetadata.posterPath,
        media_type: 'tv',
        vote_average: autoAddOptions.voteAverage ?? 0,
        release_date: autoAddOptions.firstAirDate ?? '',
        first_air_date: autoAddOptions.firstAirDate,
        genre_ids: autoAddOptions.genreIds,
      },
      'Watching'
    );

    console.log(`[${logPrefix}] Auto-added to Watching list:`, showMetadata.tvShowName);
    return true;
  } catch (autoAddError) {
    // Log but don't throw - auto-add is non-critical
    console.error(`[${logPrefix}] Auto-add to Watching list failed:`, autoAddError);
    return false;
  }
};

/**
 * Removes episodes that were just marked watched from Should Watch, when the "Auto-remove from
 * Should Watch" setting is on (it is by default), in one write. Only episodes the cached lists
 * show in Should Watch are removed, so nothing is written when none of them is there.
 * Non-critical: failures are logged, never thrown. Returns the entries it removed (for Undo).
 */
const maybeAutoRemoveFromShouldWatch = async ({
  queryClient,
  tvShowId,
  episodes,
  logPrefix,
}: {
  queryClient: ReturnType<typeof useQueryClient>;
  tvShowId: number;
  episodes: { seasonNumber: number; episodeNumber: number }[];
  logPrefix:
    | 'useMarkEpisodeWatched'
    | 'useMarkAllEpisodesWatched'
    | 'useMarkShowAllEpisodesWatched';
}): Promise<ListMediaItem[]> => {
  const userId = getUserId();
  if (!userId || episodes.length === 0) return [];

  const preferences = queryClient.getQueryData<UserPreferences>(['preferences', userId]);
  const shouldAutoRemove =
    preferences?.autoRemoveFromShouldWatch ?? DEFAULT_PREFERENCES.autoRemoveFromShouldWatch;
  if (!shouldAutoRemove) return [];

  const shouldWatch = queryClient
    .getQueryData<UserList[]>(['lists', userId])
    ?.find((list) => list.id === 'watchlist');
  if (!shouldWatch?.items) return [];

  const listedEpisodes = episodes
    .map(
      ({ seasonNumber, episodeNumber }): ListItemRef => ({
        id: tvShowId,
        media_type: 'episode',
        season_number: seasonNumber,
        episode_number: episodeNumber,
      })
    )
    .filter((ref) => hasListItemByRef(shouldWatch.items, ref));
  if (listedEpisodes.length === 0) return [];

  const removedEntries = listedEpisodes
    .map((ref) => findListItemByRef(shouldWatch.items, ref))
    .filter((entry): entry is ListMediaItem => !!entry);
  try {
    await listService.removeManyFromList('watchlist', listedEpisodes);
    console.log(`[${logPrefix}] Auto-removed from Should Watch:`, listedEpisodes.length);
    return removedEntries;
  } catch (autoRemoveError) {
    console.error(`[${logPrefix}] Auto-remove from Should Watch failed:`, autoRemoveError);
    return [];
  }
};

/**
 * Fetch episode tracking data for a specific TV show.
 */
export const useShowEpisodeTracking = (tvShowId: number) => {
  const userId = getUserId();
  const query = useQuery<TVShowEpisodeTracking | null>({
    queryKey: getShowEpisodeTrackingQueryKey(userId, tvShowId),
    queryFn: () => episodeTrackingService.getShowTracking(tvShowId),
    enabled: !!userId && tvShowId > 0,
    staleTime: READ_QUERY_CACHE_WINDOWS.statusStaleTimeMs,
    gcTime: READ_QUERY_CACHE_WINDOWS.statusGcTimeMs,
  });

  return {
    ...query,
  };
};

/**
 * Check if a specific episode is watched
 */
export const useIsEpisodeWatched = (
  tvShowId: number,
  seasonNumber: number,
  episodeNumber: number
) => {
  const { data: tracking, isLoading } = useShowEpisodeTracking(tvShowId);

  const isWatched = useMemo(() => {
    if (!tracking?.episodes) return false;
    return episodeTrackingService.isEpisodeWatched(seasonNumber, episodeNumber, tracking.episodes);
  }, [tracking, seasonNumber, episodeNumber]);

  return { isWatched, isLoading };
};

/**
 * Calculate progress for a specific season
 */
export const useSeasonProgress = (
  tvShowId: number,
  seasonNumber: number,
  episodes: Episode[],
  allowUnreleased = false
) => {
  const { data: tracking, isLoading } = useShowEpisodeTracking(tvShowId);

  const progress = useMemo(() => {
    if (!tracking?.episodes || !episodes.length) return null;
    return episodeTrackingService.calculateSeasonProgress(
      seasonNumber,
      episodes,
      tracking.episodes,
      allowUnreleased
    );
  }, [tracking, seasonNumber, episodes, allowUnreleased]);

  return { progress, isLoading };
};

/**
 * Calculate overall show progress across all seasons
 */
export const useShowProgress = (
  tvShowId: number,
  seasons: Season[],
  allEpisodes: Episode[],
  allowUnreleased = false
) => {
  const { data: tracking, isLoading } = useShowEpisodeTracking(tvShowId);

  const progress = useMemo(() => {
    if (!tracking?.episodes || !allEpisodes.length) return null;
    return episodeTrackingService.calculateShowProgress(
      seasons,
      allEpisodes,
      tracking.episodes,
      allowUnreleased
    );
  }, [tracking, seasons, allEpisodes, allowUnreleased]);

  return { progress, isLoading };
};

/**
 * Mutation hook for marking an episode as watched
 * Includes auto-add to Watching list when preference is enabled
 */
export const useMarkEpisodeWatched = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (params: MarkEpisodeWatchedParams): Promise<EpisodeUndoRecord | null> => {
      // The show as it was, for Undo (and to know which earlier episodes are watched).
      const before = await readShowTrackingForUndo(queryClient, params.tvShowId);
      const episodeKey = `${params.seasonNumber}_${params.episodeNumber}`;
      const previousEntry = before?.episodes?.[episodeKey];

      // First, mark the episode as watched (primary action)
      await episodeTrackingService.markEpisodeWatched(
        params.tvShowId,
        params.seasonNumber,
        params.episodeNumber,
        params.episodeData,
        params.showMetadata,
        params.watchedAt
      );

      // Then, handle auto-add to Watching list (non-blocking)
      const addedToWatching = await maybeAutoAddToWatching({
        tvShowId: params.tvShowId,
        showMetadata: params.showMetadata,
        autoAddOptions: params.autoAddOptions,
        logPrefix: 'useMarkEpisodeWatched',
      });

      // Handle marking previous episodes as watched (non-blocking)
      const { previousEpisodesOptions } = params;
      const watchedEpisodes = [
        { seasonNumber: params.seasonNumber, episodeNumber: params.episodeNumber },
      ];
      if (
        before !== undefined &&
        previousEpisodesOptions?.shouldMarkPrevious &&
        previousEpisodesOptions.seasonEpisodes.length > 0 &&
        params.episodeNumber > 1
      ) {
        try {
          // Only earlier episodes not watched yet: watched ones keep their dates.
          const previousEpisodes = filterUnwatchedEpisodes(
            before,
            params.seasonNumber,
            previousEpisodesOptions.seasonEpisodes.filter(
              (ep) => ep.episode_number < params.episodeNumber
            )
          );

          if (previousEpisodes.length > 0) {
            await episodeTrackingService.markAllEpisodesWatched(
              params.tvShowId,
              params.seasonNumber,
              previousEpisodes,
              params.showMetadata
            );
            previousEpisodes.forEach((ep) =>
              watchedEpisodes.push({
                seasonNumber: params.seasonNumber,
                episodeNumber: ep.episode_number,
              })
            );

            console.log(
              '[useMarkEpisodeWatched] Auto-marked previous episodes:',
              previousEpisodes.length
            );
          }
        } catch (prevEpisodesError) {
          // Log but don't throw - marking previous episodes is non-critical
          console.error(
            '[useMarkEpisodeWatched] Mark previous episodes failed:',
            prevEpisodesError
          );
        }
      }

      const removedFromShouldWatch = await maybeAutoRemoveFromShouldWatch({
        queryClient,
        tvShowId: params.tvShowId,
        episodes: watchedEpisodes,
        logPrefix: 'useMarkEpisodeWatched',
      });

      if (before === undefined) return null;
      const markedKeys = watchedEpisodes.map(
        ({ seasonNumber, episodeNumber }) => `${seasonNumber}_${episodeNumber}`
      );
      return {
        tvShowId: params.tvShowId,
        restore: previousEntry ? { [episodeKey]: previousEntry } : {},
        remove: markedKeys.filter((key) => key !== episodeKey || !previousEntry),
        rewatches: {},
        previousMetadata: before?.metadata ?? null,
        addedToWatching,
        removedFromShouldWatch,
      };
    },
    onSuccess: async (_result, params) => {
      // Record engagement for in-app review prompt
      void recordEngagement();

      const userId = getUserId();
      if (userId) {
        await Promise.all([
          invalidateEpisodeTrackingQueries(queryClient, userId, params.tvShowId),
          invalidateListQueries(queryClient, userId),
        ]);
      }
    },
  });
};

/**
 * Mutation hook for marking an episode as unwatched
 */
export const useMarkEpisodeUnwatched = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (params: MarkEpisodeUnwatchedParams): Promise<EpisodeUndoRecord | null> => {
      // The entry and its rewatches as they were, for Undo.
      const episodeKey = `${params.seasonNumber}_${params.episodeNumber}`;
      const before = await readShowTrackingForUndo(queryClient, params.tvShowId);
      const rewatches =
        before === undefined
          ? {}
          : await readRewatchesForUndo(queryClient, before, params.tvShowId, [episodeKey]).catch(
              () => undefined
            );

      await episodeTrackingService.markEpisodeUnwatched(
        params.tvShowId,
        params.seasonNumber,
        params.episodeNumber
      );

      const restore = pickWatchedEntries(before, [episodeKey]);
      if (before === undefined || rewatches === undefined || !restore[episodeKey]) return null;
      return {
        tvShowId: params.tvShowId,
        restore,
        remove: [],
        rewatches,
        previousMetadata: before?.metadata ?? null,
        addedToWatching: false,
        removedFromShouldWatch: [],
      };
    },
    onSuccess: async (_result, params) => {
      const userId = getUserId();
      if (userId) {
        await Promise.all([
          invalidateEpisodeTrackingQueries(queryClient, userId, params.tvShowId),
          invalidateListQueries(queryClient, userId),
        ]);
      }
    },
  });
};

/**
 * Mutation hook for marking all episodes in a season as watched
 */
export const useMarkAllEpisodesWatched = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (params: MarkAllEpisodesWatchedParams): Promise<EpisodeUndoRecord> => {
      // Episodes already watched keep their dates.
      const before = await readShowTracking(queryClient, params.tvShowId);
      const episodesToMark = filterUnwatchedEpisodes(before, params.seasonNumber, params.episodes);
      if (episodesToMark.length > 0) {
        await episodeTrackingService.markAllEpisodesWatched(
          params.tvShowId,
          params.seasonNumber,
          episodesToMark,
          params.showMetadata
        );
      }

      const addedToWatching = await maybeAutoAddToWatching({
        tvShowId: params.tvShowId,
        showMetadata: params.showMetadata,
        autoAddOptions: params.autoAddOptions,
        logPrefix: 'useMarkAllEpisodesWatched',
      });

      const removedFromShouldWatch = await maybeAutoRemoveFromShouldWatch({
        queryClient,
        tvShowId: params.tvShowId,
        episodes: params.episodes.map((episode) => ({
          seasonNumber: params.seasonNumber,
          episodeNumber: episode.episode_number,
        })),
        logPrefix: 'useMarkAllEpisodesWatched',
      });

      return {
        tvShowId: params.tvShowId,
        restore: {},
        remove: episodesToMark.map((episode) => `${params.seasonNumber}_${episode.episode_number}`),
        rewatches: {},
        previousMetadata: before?.metadata ?? null,
        addedToWatching,
        removedFromShouldWatch,
      };
    },
    onSuccess: async (_result, params) => {
      const userId = getUserId();
      if (userId) {
        await Promise.all([
          invalidateEpisodeTrackingQueries(queryClient, userId, params.tvShowId),
          invalidateListQueries(queryClient, userId),
        ]);
      }
    },
  });
};

/**
 * Mutation hook for marking all episodes in a season as unwatched
 */
export const useMarkAllEpisodesUnwatched = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (
      params: MarkAllEpisodesUnwatchedParams
    ): Promise<EpisodeUndoRecord | null> => {
      // The entries and their rewatches as they were, for Undo.
      const episodeKeys = params.episodes.map(
        (episode) => `${params.seasonNumber}_${episode.episode_number}`
      );
      const before = await readShowTrackingForUndo(queryClient, params.tvShowId);
      const rewatches =
        before === undefined
          ? {}
          : await readRewatchesForUndo(queryClient, before, params.tvShowId, episodeKeys).catch(
              () => undefined
            );

      await episodeTrackingService.markAllEpisodesUnwatched(
        params.tvShowId,
        params.seasonNumber,
        params.episodes
      );

      if (before === undefined || rewatches === undefined) return null;
      return {
        tvShowId: params.tvShowId,
        restore: pickWatchedEntries(before, episodeKeys),
        remove: [],
        rewatches,
        previousMetadata: before?.metadata ?? null,
        addedToWatching: false,
        removedFromShouldWatch: [],
      };
    },
    onSuccess: async (_result, params) => {
      const userId = getUserId();
      if (userId) {
        await Promise.all([
          invalidateEpisodeTrackingQueries(queryClient, userId, params.tvShowId),
          invalidateListQueries(queryClient, userId),
        ]);
      }
    },
  });
};

/**
 * Parameters for setting the hidden state of a single show in Watch Progress
 */
export interface SetHiddenFromProgressParams {
  tvShowId: number;
  hidden: boolean;
}

/**
 * Parameters for setting the hidden state of multiple shows in Watch Progress
 */
export interface BulkSetHiddenFromProgressParams {
  tvShowIds: number[];
  hidden: boolean;
}

const patchHiddenInAllShowsCache = (
  queryClient: ReturnType<typeof useQueryClient>,
  userId: string,
  tvShowIds: number[],
  hidden: boolean
) => {
  queryClient.setQueryData<TVShowEpisodeTracking[]>(
    ['episodeTracking', 'allShows', userId],
    (previous) => {
      if (!previous) return previous;
      const idSet = new Set(tvShowIds);
      return previous.map((show) => {
        const matches = Object.values(show.episodes).some((ep) => idSet.has(ep.tvShowId));
        if (!matches) return show;
        return {
          ...show,
          metadata: { ...show.metadata, hiddenFromProgress: hidden },
        };
      });
    }
  );
};

/**
 * Mutation hook for hiding / restoring a single show in Watch Progress.
 * Includes optimistic cache update with rollback.
 */
export const useSetHiddenFromProgress = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (params: SetHiddenFromProgressParams) =>
      episodeTrackingService.setHiddenFromProgress(params.tvShowId, params.hidden),
    onMutate: async (params) => {
      const userId = getUserId();
      if (userId) {
        await queryClient.cancelQueries({ queryKey: ['episodeTracking', 'allShows', userId] });
      }
      const previous = userId
        ? queryClient.getQueryData<TVShowEpisodeTracking[]>(['episodeTracking', 'allShows', userId])
        : undefined;
      if (userId) {
        patchHiddenInAllShowsCache(queryClient, userId, [params.tvShowId], params.hidden);
      }
      return { previous, userId };
    },
    onError: (_error, _params, context) => {
      if (context?.userId && context.previous) {
        queryClient.setQueryData(['episodeTracking', 'allShows', context.userId], context.previous);
      }
    },
    onSettled: async (_result, _error, params) => {
      const userId = getUserId();
      if (userId) {
        await invalidateEpisodeTrackingQueries(queryClient, userId, params.tvShowId);
      }
    },
  });
};

/**
 * Mutation hook for hiding / restoring multiple shows in Watch Progress
 * with a single batched Firestore write. Includes optimistic cache update.
 */
export const useBulkSetHiddenFromProgress = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (params: BulkSetHiddenFromProgressParams) =>
      episodeTrackingService.setHiddenFromProgressBatch(params.tvShowIds, params.hidden),
    onMutate: async (params) => {
      const userId = getUserId();
      if (userId) {
        await queryClient.cancelQueries({ queryKey: ['episodeTracking', 'allShows', userId] });
      }
      const previous = userId
        ? queryClient.getQueryData<TVShowEpisodeTracking[]>(['episodeTracking', 'allShows', userId])
        : undefined;
      if (userId) {
        patchHiddenInAllShowsCache(queryClient, userId, params.tvShowIds, params.hidden);
      }
      return { previous, userId };
    },
    onError: (_error, _params, context) => {
      if (context?.userId && context.previous) {
        queryClient.setQueryData(['episodeTracking', 'allShows', context.userId], context.previous);
      }
    },
    onSettled: async (_result, _error, params) => {
      const userId = getUserId();
      if (userId) {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['episodeTracking', 'allShows', userId] }),
          ...params.tvShowIds.map((tvShowId) =>
            queryClient.invalidateQueries({
              queryKey: getShowEpisodeTrackingQueryKey(userId, tvShowId),
            })
          ),
        ]);
      }
    },
  });
};

/**
 * Mutation hook for marking all episodes across all seasons in a TV show as watched
 */
export const useMarkShowAllEpisodesWatched = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (params: MarkShowAllEpisodesWatchedParams) => {
      const result = await episodeTrackingService.markMultipleEpisodesWatched(
        params.tvShowId,
        params.episodesToMark,
        params.showMetadata,
        params.options
      );

      if (result.markedCount > 0) {
        await maybeAutoAddToWatching({
          tvShowId: params.tvShowId,
          showMetadata: params.showMetadata,
          autoAddOptions: params.autoAddOptions,
          logPrefix: 'useMarkShowAllEpisodesWatched',
        });

        // Episodes are marked in order, so a cancelled run marked the first `markedCount`.
        await maybeAutoRemoveFromShouldWatch({
          queryClient,
          tvShowId: params.tvShowId,
          episodes: params.episodesToMark
            .slice(0, result.markedCount)
            .map(({ seasonNumber, episode }) => ({
              seasonNumber,
              episodeNumber: episode.episode_number,
            })),
          logPrefix: 'useMarkShowAllEpisodesWatched',
        });
      }

      return result;
    },
    onSuccess: async (_result, params) => {
      void recordEngagement();

      const userId = getUserId();
      if (userId) {
        await Promise.all([
          invalidateEpisodeTrackingQueries(queryClient, userId, params.tvShowId),
          invalidateListQueries(queryClient, userId),
        ]);
      }
    },
    onError: async (_error, params) => {
      const userId = getUserId();
      if (userId) {
        await Promise.all([
          invalidateEpisodeTrackingQueries(queryClient, userId, params.tvShowId),
          invalidateListQueries(queryClient, userId),
        ]);
      }
    },
  });
};

/**
 * Parameters for marking all episodes across all seasons in a TV show as unwatched
 */
export interface MarkShowAllEpisodesUnwatchedParams {
  tvShowId: number;
  episodesToUnmark: Array<{ seasonNumber: number; episode: Episode }>;
  options?: {
    batchSize?: number;
    delayMs?: number;
    isCancelled?: () => boolean;
    onProgress?: (unmarkedCount: number, totalCount: number) => void;
  };
}

/**
 * Mutation hook for marking all episodes across all seasons in a TV show as unwatched.
 * Thin pass-through to the chunked cross-season service call; progress and cancellation
 * flow through params.options the same way useMarkShowAllEpisodesWatched does.
 */
export const useMarkShowAllEpisodesUnwatched = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (params: MarkShowAllEpisodesUnwatchedParams) =>
      episodeTrackingService.markMultipleEpisodesUnwatched(
        params.tvShowId,
        params.episodesToUnmark,
        params.options
      ),
    onSuccess: async (_result, params) => {
      const userId = getUserId();
      if (userId) {
        await Promise.all([
          invalidateEpisodeTrackingQueries(queryClient, userId, params.tvShowId),
          invalidateListQueries(queryClient, userId),
        ]);
      }
    },
    onError: async (_error, params) => {
      const userId = getUserId();
      if (userId) {
        await Promise.all([
          invalidateEpisodeTrackingQueries(queryClient, userId, params.tvShowId),
          invalidateListQueries(queryClient, userId),
        ]);
      }
    },
  });
};

/**
 * Mutation hook for deleting an entire show's episode tracking document.
 */
export const useDeleteShowTracking = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (tvShowId: number) => episodeTrackingService.deleteShowTracking(tvShowId),
    onSuccess: async (_result, tvShowId) => {
      const userId = getUserId();
      if (userId) {
        await Promise.all([
          invalidateEpisodeTrackingQueries(queryClient, userId, tvShowId),
          invalidateListQueries(queryClient, userId),
        ]);
      }
    },
  });
};
