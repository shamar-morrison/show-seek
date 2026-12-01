import { READ_QUERY_CACHE_WINDOWS } from '@/src/config/readOptimization';
import { auth } from '@/src/firebase/config';
import {
  getShowEpisodeTrackingQueryKey,
  getShowRewatchesQueryKey,
  invalidateEpisodeTrackingQueries,
  useShowEpisodeTracking,
} from '@/src/hooks/useEpisodeTracking';
import { createWatchId } from '@/src/hooks/useWatchedMovies';
import {
  EpisodeRewatchLimitError,
  episodeRewatchService,
  type ApplyEpisodeWatchesParams,
} from '@/src/services/EpisodeRewatchService';
import { recordEngagement } from '@/src/services/reviewPromptService';
import {
  MAX_REWATCHES_PER_EPISODE,
  type EpisodeWatch,
  type ShowRewatches,
} from '@/src/types/episodeRewatches';
import type { TVShowEpisodeTracking } from '@/src/types/episodeTracking';
import { getEpisodeWatches, planEpisodeWatches } from '@/src/utils/episodeWatches';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';

const EMPTY_REWATCHES: ShowRewatches = {};

const getUserId = () => {
  const currentUser = auth.currentUser;
  return currentUser && !currentUser.isAnonymous ? currentUser.uid : undefined;
};

const getEpisodeKey = (seasonNumber: number, episodeNumber: number) =>
  `${seasonNumber}_${episodeNumber}`;

export const rewatchesQueryOptions = (userId: string | undefined, tvShowId: number) => ({
  queryKey: getShowRewatchesQueryKey(userId, tvShowId),
  queryFn: () => episodeRewatchService.getShowRewatches(tvShowId),
  staleTime: READ_QUERY_CACHE_WINDOWS.statusStaleTimeMs,
  gcTime: READ_QUERY_CACHE_WINDOWS.statusGcTimeMs,
});

/**
 * A show's tracking plus its rewatches. The rewatch document is only read for shows whose
 * tracking says they have rewatches, so other shows cost nothing extra.
 */
export const useShowRewatches = (tvShowId: number) => {
  const userId = getUserId();
  const { data: tracking, isLoading: isTrackingLoading } = useShowEpisodeTracking(tvShowId);
  const hasRewatches = tracking?.metadata?.hasRewatches === true;

  const query = useQuery({
    ...rewatchesQueryOptions(userId, tvShowId),
    enabled: !!userId && tvShowId > 0 && hasRewatches,
  });

  return {
    tracking,
    rewatches: hasRewatches ? (query.data ?? EMPTY_REWATCHES) : EMPTY_REWATCHES,
    isLoading: isTrackingLoading || (hasRewatches && query.isLoading),
  };
};

/** Every watch of one episode, newest first (none when it isn't watched). */
export const useEpisodeWatches = (
  tvShowId: number,
  seasonNumber: number,
  episodeNumber: number
) => {
  const { tracking, rewatches, isLoading } = useShowRewatches(tvShowId);
  const episodeKey = getEpisodeKey(seasonNumber, episodeNumber);
  const firstWatchedAt = tracking?.episodes?.[episodeKey]?.watchedAt;
  const episodeRewatches = rewatches[episodeKey];

  const watches = useMemo(
    () => getEpisodeWatches(firstWatchedAt, episodeRewatches),
    [firstWatchedAt, episodeRewatches]
  );

  return { watches, count: watches.length, isLoading };
};

interface OptimisticContext {
  previousTracking: TVShowEpisodeTracking | null | undefined;
  previousRewatches: ShowRewatches | undefined;
}

/** The cache as it will be once a change is saved. */
export const applyEpisodeWatchesOptimistically = (
  queryClient: QueryClient,
  userId: string | undefined,
  params: ApplyEpisodeWatchesParams
) => {
  const { tvShowId, episode, nextWatches, touchLastUpdated } = params;
  const episodeKey = getEpisodeKey(episode.seasonNumber, episode.episodeNumber);
  const plan = planEpisodeWatches(nextWatches);
  const hasRewatches = Object.keys(plan.rewatches).length > 0;

  queryClient.setQueryData<TVShowEpisodeTracking | null>(
    getShowEpisodeTrackingQueryKey(userId, tvShowId),
    (old) => {
      if (!old) return old;
      const episodes = { ...old.episodes };
      if (plan.firstWatchedAt === null) {
        delete episodes[episodeKey];
      } else if (episodes[episodeKey]) {
        episodes[episodeKey] = { ...episodes[episodeKey], watchedAt: plan.firstWatchedAt };
      }
      return {
        ...old,
        episodes,
        metadata: {
          ...old.metadata,
          ...(hasRewatches ? { hasRewatches: true } : {}),
          ...(touchLastUpdated ? { lastUpdated: Date.now() } : {}),
        },
      };
    }
  );

  queryClient.setQueryData<ShowRewatches>(getShowRewatchesQueryKey(userId, tvShowId), (old) => {
    const next = { ...(old ?? {}) };
    if (hasRewatches) {
      next[episodeKey] = plan.rewatches;
    } else {
      delete next[episodeKey];
    }
    return next;
  });
};

/**
 * Add, re-date or delete watches of one episode. Changes show at once and roll back if saving
 * fails. Deleting the only watch unwatches the episode.
 */
export const useEpisodeWatchActions = (
  tvShowId: number,
  seasonNumber: number,
  episodeNumber: number
) => {
  const queryClient = useQueryClient();

  const mutation = useMutation<unknown, Error, ApplyEpisodeWatchesParams, OptimisticContext>({
    mutationKey: ['episodeWatches', tvShowId, seasonNumber, episodeNumber],
    mutationFn: (params) => episodeRewatchService.applyEpisodeWatches(params),
    onMutate: async (params) => {
      const userId = getUserId();
      const trackingKey = getShowEpisodeTrackingQueryKey(userId, tvShowId);
      const rewatchesKey = getShowRewatchesQueryKey(userId, tvShowId);
      await Promise.all([
        queryClient.cancelQueries({ queryKey: trackingKey }),
        queryClient.cancelQueries({ queryKey: rewatchesKey }),
      ]);
      const context: OptimisticContext = {
        previousTracking: queryClient.getQueryData(trackingKey),
        previousRewatches: queryClient.getQueryData(rewatchesKey),
      };
      applyEpisodeWatchesOptimistically(queryClient, userId, params);
      return context;
    },
    onError: (_error, _params, context) => {
      const userId = getUserId();
      if (!context) return;
      queryClient.setQueryData(
        getShowEpisodeTrackingQueryKey(userId, tvShowId),
        context.previousTracking
      );
      const rewatchesKey = getShowRewatchesQueryKey(userId, tvShowId);
      if (context.previousRewatches === undefined) {
        // setQueryData ignores undefined, so drop the optimistic entry instead.
        queryClient.removeQueries({ queryKey: rewatchesKey, exact: true });
      } else {
        queryClient.setQueryData(rewatchesKey, context.previousRewatches);
      }
    },
    onSettled: async () => {
      const userId = getUserId();
      if (userId) {
        await invalidateEpisodeTrackingQueries(queryClient, userId, tvShowId);
      }
    },
  });

  /** The episode's state from the cache, loading its rewatches first if they aren't yet. */
  const readCurrent = useCallback(async () => {
    const userId = getUserId();
    const tracking = queryClient.getQueryData<TVShowEpisodeTracking | null>(
      getShowEpisodeTrackingQueryKey(userId, tvShowId)
    );
    const episodeKey = getEpisodeKey(seasonNumber, episodeNumber);
    const episode = tracking?.episodes?.[episodeKey];
    if (!tracking || !episode) {
      throw new Error('This episode is not marked as watched');
    }

    const rewatches = tracking.metadata.hasRewatches
      ? await queryClient.fetchQuery(rewatchesQueryOptions(userId, tvShowId))
      : EMPTY_REWATCHES;
    const currentRewatches = rewatches[episodeKey];
    return {
      tracking,
      episode,
      currentRewatches,
      watches: getEpisodeWatches(episode.watchedAt, currentRewatches),
    };
  }, [queryClient, tvShowId, seasonNumber, episodeNumber]);

  const { mutateAsync, isPending } = mutation;

  /** Saves the episode's watches as `change` turns the current ones into. */
  const save = useCallback(
    async (change: (watches: EpisodeWatch[]) => EpisodeWatch[], touchLastUpdated: boolean) => {
      const { tracking, episode, currentRewatches, watches } = await readCurrent();
      await mutateAsync({
        tvShowId,
        episode,
        metadata: tracking.metadata,
        currentRewatches,
        nextWatches: change(watches),
        touchLastUpdated,
      });
    },
    [mutateAsync, readCurrent, tvShowId]
  );

  /** Adds a watch; returns its id (for Undo). */
  const addWatch = useCallback(
    async (watchedAt: Date): Promise<string> => {
      const watchId = createWatchId();
      await save((watches) => {
        if (watches.length > MAX_REWATCHES_PER_EPISODE) {
          throw new EpisodeRewatchLimitError();
        }
        return [...watches, { id: watchId, watchedAt: watchedAt.getTime() }];
      }, true);
      void recordEngagement();
      return watchId;
    },
    [save]
  );

  const editWatch = useCallback(
    (watchId: string, watchedAt: Date) =>
      save(
        (watches) =>
          watches.map((watch) =>
            watch.id === watchId ? { ...watch, watchedAt: watchedAt.getTime() } : watch
          ),
        false
      ),
    [save]
  );

  const deleteWatch = useCallback(
    (watchId: string) => save((watches) => watches.filter((watch) => watch.id !== watchId), false),
    [save]
  );

  return { addWatch, editWatch, deleteWatch, isPending };
};

export { EpisodeRewatchLimitError };
