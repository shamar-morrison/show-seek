import { auth } from '@/src/firebase/config';
import {
  applyEpisodeWatchesOptimistically,
  rewatchesQueryOptions,
  useShowRewatches,
} from '@/src/hooks/useEpisodeRewatches';
import {
  getShowEpisodeTrackingQueryKey,
  getShowRewatchesQueryKey,
  invalidateEpisodeTrackingQueries,
} from '@/src/hooks/useEpisodeTracking';
import { createWatchId } from '@/src/hooks/useWatchedMovies';
import { episodeRewatchService } from '@/src/services/EpisodeRewatchService';
import {
  rewatchSessionService,
  type SessionRewatchAdditions,
} from '@/src/services/RewatchSessionService';
import { recordEngagement } from '@/src/services/reviewPromptService';
import { MAX_REWATCHES_PER_EPISODE, type ShowRewatches } from '@/src/types/episodeRewatches';
import type { EpisodeTrackingMetadata, TVShowEpisodeTracking } from '@/src/types/episodeTracking';
import { getEpisodeWatches } from '@/src/utils/episodeWatches';
import {
  getRewatchSessionEpisodeKeys,
  getRewatchSessionWatch,
  hasWatchedEpisodesInRewatchScope,
  type RewatchSession,
} from '@/src/utils/rewatchSession';
import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';

const EMPTY_KEYS: ReadonlySet<string> = new Set();
const EMPTY_REWATCHES: ShowRewatches = {};

const getUserId = () => {
  const currentUser = auth.currentUser;
  return currentUser && !currentUser.isAnonymous ? currentUser.uid : undefined;
};

const allShowsQueryKey = (userId: string | undefined) =>
  ['episodeTracking', 'allShows', userId] as const;

/**
 * A show's rewatch session and the episodes that count in it. `session` is set only while the
 * session is running: one whose scope has no watched episode left has ended (`isStale`), and
 * screens clear it quietly.
 */
export const useRewatchSession = (tvShowId: number) => {
  const { tracking, rewatches, isLoading } = useShowRewatches(tvShowId);
  const storedSession = tracking?.metadata?.rewatchSession;
  const isActive =
    !!storedSession &&
    !!tracking &&
    hasWatchedEpisodesInRewatchScope(storedSession, tracking.episodes);

  const countedKeys = useMemo(
    () =>
      isActive && storedSession && tracking
        ? getRewatchSessionEpisodeKeys(storedSession, tracking.episodes, rewatches)
        : EMPTY_KEYS,
    [isActive, storedSession, tracking, rewatches]
  );

  return {
    session: isActive ? storedSession : undefined,
    /** The session as stored, even one that has ended (to clear exactly that one). */
    storedSession,
    isStale: !!storedSession && !isActive && !isLoading,
    countedKeys,
    tracking,
    rewatches,
    isLoading,
  };
};

/** What logging rewatches changed, for Undo. */
export interface SessionRewatchUndoRecord {
  tvShowId: number;
  /** The rewatch ids added, by episode key. */
  added: Record<string, string[]>;
  /** The session the log finished (and ended), to put back. */
  endedSession?: RewatchSession;
}

interface CacheSnapshot {
  tracking: TVShowEpisodeTracking | null | undefined;
  allShows: TVShowEpisodeTracking[] | undefined;
  rewatches: ShowRewatches | undefined;
}

const takeSnapshot = (
  queryClient: QueryClient,
  userId: string | undefined,
  tvShowId: number
): CacheSnapshot => ({
  tracking: queryClient.getQueryData(getShowEpisodeTrackingQueryKey(userId, tvShowId)),
  allShows: queryClient.getQueryData(allShowsQueryKey(userId)),
  rewatches: queryClient.getQueryData(getShowRewatchesQueryKey(userId, tvShowId)),
});

const restoreSnapshot = (
  queryClient: QueryClient,
  userId: string | undefined,
  tvShowId: number,
  snapshot: CacheSnapshot
) => {
  queryClient.setQueryData(getShowEpisodeTrackingQueryKey(userId, tvShowId), snapshot.tracking);
  if (snapshot.allShows) queryClient.setQueryData(allShowsQueryKey(userId), snapshot.allShows);
  const rewatchesKey = getShowRewatchesQueryKey(userId, tvShowId);
  if (snapshot.rewatches === undefined) {
    // setQueryData ignores undefined, so drop the optimistic entry instead.
    queryClient.removeQueries({ queryKey: rewatchesKey, exact: true });
  } else {
    queryClient.setQueryData(rewatchesKey, snapshot.rewatches);
  }
};

/** Changes the show's metadata in its own cache entry and in Watch Progress's list. */
const patchMetadata = (
  queryClient: QueryClient,
  userId: string | undefined,
  tvShowId: number,
  patch: (metadata: EpisodeTrackingMetadata) => EpisodeTrackingMetadata
) => {
  queryClient.setQueryData<TVShowEpisodeTracking | null>(
    getShowEpisodeTrackingQueryKey(userId, tvShowId),
    (old) => (old ? { ...old, metadata: patch(old.metadata) } : old)
  );
  queryClient.setQueryData<TVShowEpisodeTracking[]>(allShowsQueryKey(userId), (old) =>
    old?.map((show) =>
      Object.values(show.episodes).some((episode) => episode.tvShowId === tvShowId)
        ? { ...show, metadata: patch(show.metadata) }
        : show
    )
  );
};

const withoutSession = (metadata: EpisodeTrackingMetadata): EpisodeTrackingMetadata => {
  const { rewatchSession: _ended, ...rest } = metadata;
  return rest;
};

/** A change to the show's metadata only, shown at once and rolled back if saving fails. */
const useMetadataMutation = <TParams>(
  tvShowId: number,
  settle: () => Promise<void>,
  mutationFn: (params: TParams) => Promise<void>,
  patch: (params: TParams) => (metadata: EpisodeTrackingMetadata) => EpisodeTrackingMetadata
) => {
  const queryClient = useQueryClient();
  return useMutation<void, Error, TParams, CacheSnapshot>({
    mutationFn,
    onMutate: async (params) => {
      const userId = getUserId();
      await queryClient.cancelQueries({ queryKey: ['episodeTracking'] });
      const snapshot = takeSnapshot(queryClient, userId, tvShowId);
      patchMetadata(queryClient, userId, tvShowId, patch(params));
      return snapshot;
    },
    onError: (_error, _params, snapshot) => {
      if (snapshot) restoreSnapshot(queryClient, getUserId(), tvShowId, snapshot);
    },
    onSettled: settle,
  });
};

/**
 * Starting, changing and stopping a show's rewatch session, and the episode ticks inside it.
 * Changes show at once and roll back if saving fails.
 */
export const useRewatchSessionActions = (tvShowId: number) => {
  const queryClient = useQueryClient();

  /** The show's tracking and rewatches, from the cache (read once if needed). */
  const readCurrent = useCallback(async () => {
    const userId = getUserId();
    const tracking = queryClient.getQueryData<TVShowEpisodeTracking | null>(
      getShowEpisodeTrackingQueryKey(userId, tvShowId)
    );
    if (!tracking) throw new Error('This show is not tracked');
    const rewatches = tracking.metadata.hasRewatches
      ? await queryClient.fetchQuery(rewatchesQueryOptions(userId, tvShowId))
      : EMPTY_REWATCHES;
    return { tracking, rewatches };
  }, [queryClient, tvShowId]);

  const settle = useCallback(async () => {
    const userId = getUserId();
    if (userId) await invalidateEpisodeTrackingQueries(queryClient, userId, tvShowId);
  }, [queryClient, tvShowId]);

  const startMutation = useMetadataMutation<{ session: RewatchSession; unhide: boolean }>(
    tvShowId,
    settle,
    ({ session, unhide }) => rewatchSessionService.startSession(tvShowId, session, unhide),
    ({ session, unhide }) =>
      (metadata) => ({
        ...metadata,
        rewatchSession: session,
        lastUpdated: Date.now(),
        ...(unhide ? { hiddenFromProgress: false } : {}),
      })
  );

  const updateMutation = useMetadataMutation<RewatchSession>(
    tvShowId,
    settle,
    (session) => rewatchSessionService.updateSession(tvShowId, session),
    (session) => (metadata) => ({ ...metadata, rewatchSession: session })
  );

  const stopMutation = useMetadataMutation<{ onlyIfStartedAt?: number }>(
    tvShowId,
    settle,
    (options) => rewatchSessionService.endSession(tvShowId, options),
    ({ onlyIfStartedAt }) =>
      (metadata) =>
        onlyIfStartedAt === undefined || metadata.rewatchSession?.startedAt === onlyIfStartedAt
          ? withoutSession(metadata)
          : metadata
  );

  const logMutation = useMutation<
    void,
    Error,
    { additions: SessionRewatchAdditions; endSession: boolean },
    CacheSnapshot
  >({
    mutationFn: ({ additions, endSession }) =>
      rewatchSessionService.addRewatches(tvShowId, additions, { endSession }),
    onMutate: async ({ additions, endSession }) => {
      const userId = getUserId();
      await queryClient.cancelQueries({ queryKey: ['episodeTracking'] });
      await queryClient.cancelQueries({ queryKey: getShowRewatchesQueryKey(userId, tvShowId) });
      const snapshot = takeSnapshot(queryClient, userId, tvShowId);
      const now = Date.now();
      patchMetadata(queryClient, userId, tvShowId, (metadata) => ({
        ...(endSession ? withoutSession(metadata) : metadata),
        hasRewatches: true,
        lastUpdated: now,
      }));
      queryClient.setQueryData<ShowRewatches>(getShowRewatchesQueryKey(userId, tvShowId), (old) => {
        const next = { ...(old ?? {}) };
        Object.entries(additions).forEach(([episodeKey, watches]) => {
          next[episodeKey] = { ...(next[episodeKey] ?? {}), ...watches };
        });
        return next;
      });
      return snapshot;
    },
    onError: (_error, _params, snapshot) => {
      if (snapshot) restoreSnapshot(queryClient, getUserId(), tvShowId, snapshot);
    },
    onSettled: settle,
  });

  const { mutateAsync: startAsync } = startMutation;
  const { mutateAsync: updateAsync } = updateMutation;
  const { mutateAsync: stopAsync } = stopMutation;
  const { mutateAsync: logAsync } = logMutation;

  /** Starts a session (replacing a running one); `unhide` brings the show back from Hidden. */
  const start = useCallback(
    (session: RewatchSession, unhide: boolean) => startAsync({ session, unhide }),
    [startAsync]
  );

  /** Rewrites the session, e.g. with a new start date. */
  const update = useCallback((session: RewatchSession) => updateAsync(session), [updateAsync]);

  /**
   * Ends the session; the rewatches it logged stay. With `onlyIfStartedAt` (clearing an ended
   * session), a newer session started meanwhile is kept.
   */
  const stop = useCallback(
    (options: { onlyIfStartedAt?: number } = {}) => stopAsync(options),
    [stopAsync]
  );

  /**
   * Logs a rewatch, dated now, of each watched episode in `episodeKeys`. Episodes that aren't
   * watched or are at the rewatch limit are skipped. With `endSession`, the session ends in
   * the same write. Returns what changed, for Undo.
   */
  const logRewatches = useCallback(
    async (
      episodeKeys: readonly string[],
      { endSession = false }: { endSession?: boolean } = {}
    ): Promise<SessionRewatchUndoRecord> => {
      const { tracking, rewatches } = await readCurrent();
      const now = Date.now();
      const additions: SessionRewatchAdditions = {};
      const added: Record<string, string[]> = {};
      episodeKeys.forEach((episodeKey) => {
        const episode = tracking.episodes[episodeKey];
        if (!episode) return;
        if (Object.keys(rewatches[episodeKey] ?? {}).length >= MAX_REWATCHES_PER_EPISODE) return;
        const watchId = createWatchId();
        // Never before the first watch, so the new watch stays a rewatch.
        additions[episodeKey] = { [watchId]: Math.max(now, episode.watchedAt) };
        added[episodeKey] = [watchId];
      });

      const endedSession = endSession ? tracking.metadata.rewatchSession : undefined;
      await logAsync({ additions, endSession: !!endedSession });
      if (Object.keys(added).length > 0) void recordEngagement();
      return { tvShowId, added, ...(endedSession ? { endedSession } : {}) };
    },
    [logAsync, readCurrent, tvShowId]
  );

  /** Takes back {@link logRewatches}: deletes its rewatches and restores the session it ended. */
  const undoLogRewatches = useCallback(
    async (record: SessionRewatchUndoRecord) => {
      try {
        await rewatchSessionService.removeRewatches(record.tvShowId, record.added);
        if (record.endedSession) {
          await rewatchSessionService.updateSession(record.tvShowId, record.endedSession);
        }
      } finally {
        await settle();
      }
    },
    [settle]
  );

  /**
   * Un-ticks an episode in the session: deletes its latest watch dated after the start. When
   * that was its only watch, the episode becomes unwatched. Returns false when the episode has
   * no such watch.
   */
  const untick = useCallback(
    async (episodeKey: string): Promise<boolean> => {
      const { tracking, rewatches } = await readCurrent();
      const session = tracking.metadata.rewatchSession;
      const episode = tracking.episodes[episodeKey];
      if (!session || !episode) return false;
      const sessionWatch = getRewatchSessionWatch(
        session,
        episode.watchedAt,
        rewatches[episodeKey]
      );
      if (!sessionWatch) return false;

      const userId = getUserId();
      const params = {
        tvShowId,
        episode,
        metadata: tracking.metadata,
        currentRewatches: rewatches[episodeKey],
        nextWatches: getEpisodeWatches(episode.watchedAt, rewatches[episodeKey]).filter(
          (watch) => watch.id !== sessionWatch.id
        ),
      };
      // A read still in flight would otherwise land on top of the change shown below.
      await queryClient.cancelQueries({ queryKey: ['episodeTracking'] });
      await queryClient.cancelQueries({ queryKey: getShowRewatchesQueryKey(userId, tvShowId) });
      const snapshot = takeSnapshot(queryClient, userId, tvShowId);
      applyEpisodeWatchesOptimistically(queryClient, userId, params);
      try {
        await episodeRewatchService.applyEpisodeWatches(params);
      } catch (error) {
        restoreSnapshot(queryClient, userId, tvShowId, snapshot);
        throw error;
      } finally {
        await settle();
      }
      return true;
    },
    [queryClient, readCurrent, settle, tvShowId]
  );

  const isPending =
    startMutation.isPending ||
    updateMutation.isPending ||
    stopMutation.isPending ||
    logMutation.isPending;

  // Stable between renders, so screens can list it in their callbacks' dependencies.
  return useMemo(
    () => ({ start, update, stop, logRewatches, undoLogRewatches, untick, isPending }),
    [start, update, stop, logRewatches, undoLogRewatches, untick, isPending]
  );
};
