import { tmdbApi, type Episode, type Season, type TVShowDetails } from '@/src/api/tmdb';
import { isTmdb404 } from '@/src/utils/tmdbErrors';
import { useAuth } from '@/src/context/auth';
import { rewatchesQueryOptions } from '@/src/hooks/useEpisodeRewatches';
import i18n from '@/src/i18n';
import { episodeTrackingService } from '@/src/services/EpisodeTrackingService';
import { rewatchSessionService } from '@/src/services/RewatchSessionService';
import type { ShowRewatches } from '@/src/types/episodeRewatches';
import { InProgressShow, NextEpisodeState, WatchedEpisode } from '@/src/types/episodeTracking';
import type { ContinueWatchingFrom } from '@/src/types/preferences';
import { isTmdbDateOnOrBefore } from '@/src/utils/dateUtils';
import {
  getRewatchSessionEpisodeKeys,
  hasWatchedEpisodesInRewatchScope,
  type RewatchSession,
} from '@/src/utils/rewatchSession';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef } from 'react';

const STALE_TIME = 5 * 60 * 1000; // 5 minutes
const RETRY_COUNT = 2;

/**
 * Maximum number of seasons to fetch per show.
 * We only need the recent seasons to find the next episode and estimate time remaining.
 */
const MAX_SEASONS_TO_FETCH = 2;
type SeasonDetails = Season & { episodes: Episode[] };

const isAiredOnOrBefore = (airDate: string | null | undefined, today: Date): boolean => {
  return isTmdbDateOnOrBefore(airDate, today);
};

export { isTmdb404 };

const buildEpisodeNameFallback = (episodeNumber: number): string =>
  i18n.t('media.episodeNumber', { number: episodeNumber });

const compareWatchedEpisodes = (left: WatchedEpisode, right: WatchedEpisode): number => {
  if (left.seasonNumber !== right.seasonNumber) {
    return left.seasonNumber - right.seasonNumber;
  }

  return left.episodeNumber - right.episodeNumber;
};

const buildSeasonCounts = (showDetails: TVShowDetails): Array<[number, number]> =>
  showDetails.seasons
    .filter((season) => season.season_number > 0 && (season.episode_count ?? 0) > 0)
    .sort((left, right) => left.season_number - right.season_number)
    .map((season) => [season.season_number, season.episode_count ?? 0]);

const resolveTargetSeasonNumber = (
  seasonCounts: Array<[number, number]>,
  episodesMap: Record<string, WatchedEpisode>,
  fallbackSeasonNumber = 1
): number => {
  for (const [seasonNum, count] of seasonCounts) {
    const watchedInSeason = Object.values(episodesMap).filter(
      (ep) => ep && ep.seasonNumber === seasonNum
    ).length;
    if (watchedInSeason < count) {
      return seasonNum;
    }
  }
  return fallbackSeasonNumber;
};

export const isContinuousNumbering = (
  seasonCounts: Array<[number, number]>,
  lastAiredEpisode: { seasonNumber: number; episodeNumber: number } | null,
  episodesMap: Record<string, WatchedEpisode>,
  seasonsData?: Map<number, SeasonDetails>,
  targetSeasonNumber?: number
): boolean => {
  // Signal 1: Check fetched season data from TMDB
  if (seasonsData && seasonsData.size > 0) {
    if (targetSeasonNumber && seasonsData.has(targetSeasonNumber)) {
      const targetData = seasonsData.get(targetSeasonNumber);
      if (targetData?.episodes && targetData.episodes.length > 0) {
        if (targetData.episodes[0].episode_number > 1) {
          return true;
        }
        // Season 1 always begins at episode 1, so it cannot disprove continuous numbering.
        // Only later seasons (2+) beginning at episode 1 provide definitive proof of standard numbering.
        if (targetSeasonNumber > 1) {
          return false;
        }
      }
    }

    for (const [seasonNum, data] of seasonsData.entries()) {
      if (seasonNum > 1 && data.episodes?.length > 0) {
        if (data.episodes[0].episode_number > 1) {
          return true;
        }
      }
    }
  }

  // Signal 2: Check watched episodes in episodesMap
  // Only an episode number exceeding its own season count proves continuous numbering
  for (const [seasonNum, count] of seasonCounts) {
    if (seasonNum > 1 && count > 0) {
      for (const ep of Object.values(episodesMap)) {
        if (ep && ep.seasonNumber === seasonNum) {
          if (ep.episodeNumber > count) {
            return true;
          }
        }
      }
    }
  }

  // Signal 3: Fallback checks using lastAiredEpisode
  if (lastAiredEpisode && lastAiredEpisode.seasonNumber > 1) {
    const currentSeasonCount =
      seasonCounts.find(([seasonNum]) => seasonNum === lastAiredEpisode.seasonNumber)?.[1] ?? 0;

    // Definitive continuous proof: episode number exceeds the current season's total episode count (e.g. S3 count 12, ep 148).
    // This comparison is self-contained proof independent of which season the user is currently targeting or pending fetch state.
    if (currentSeasonCount > 0 && lastAiredEpisode.episodeNumber > currentSeasonCount) {
      return true;
    }

    // Heuristic for unfetched multi-season continuous shows (e.g. HxH S2 count 74, ep 65 where S1 count is 62):
    // Only trusted when real season data for lastAiredEpisode isn't yet available,
    // and the target season is either that season or Season 1 (where S1 data cannot disprove continuation).
    if (
      (!targetSeasonNumber ||
        targetSeasonNumber === 1 ||
        targetSeasonNumber === lastAiredEpisode.seasonNumber) &&
      (!seasonsData || !seasonsData.has(lastAiredEpisode.seasonNumber))
    ) {
      let priorCountsSum = 0;
      for (const [seasonNum, count] of seasonCounts) {
        if (seasonNum < lastAiredEpisode.seasonNumber) {
          priorCountsSum += count;
        } else {
          break;
        }
      }

      // Episode number must exceed priorCountsSum AND priorCountsSum must be substantial (>= 30).
      // In standard shows with small early seasons (e.g. S1 count 5, S2 count 20, S2E6 airs),
      // local episode numbers like 6 routinely exceed priorCountsSum (5), so priorCountsSum < 30 is not trusted.
      if (priorCountsSum >= 30 && lastAiredEpisode.episodeNumber > priorCountsSum) {
        return true;
      }
    }
  }

  return false;
};

const getEpisodePosition = (
  seasonCounts: Array<[number, number]>,
  seasonNumber: number,
  episodeNumber: number,
  isContinuous = false
): number => {
  let position = 0;

  seasonCounts.forEach(([season, count]) => {
    if (season < seasonNumber) {
      position += count;
    }
  });

  const seasonCount = seasonCounts.find(([season]) => season === seasonNumber)?.[1];
  if (isContinuous) {
    const minContinuous = position + 1;
    const maxContinuous = position + (seasonCount ?? 0);
    return Math.min(Math.max(episodeNumber, minContinuous), maxContinuous);
  }

  const clampedEpisodeNumber =
    seasonCount !== undefined
      ? Math.min(Math.max(episodeNumber, 0), seasonCount)
      : Math.max(episodeNumber, 0);

  return position + clampedEpisodeNumber;
};

const resolveShowLevelLastAiredEpisode = (
  showDetails: TVShowDetails,
  today: Date
): { episodeNumber: number; seasonNumber: number } | null => {
  const lastEpisodeToAir = showDetails.last_episode_to_air;
  if (
    lastEpisodeToAir &&
    lastEpisodeToAir.season_number > 0 &&
    lastEpisodeToAir.episode_number > 0 &&
    isAiredOnOrBefore(lastEpisodeToAir.air_date, today)
  ) {
    return {
      seasonNumber: lastEpisodeToAir.season_number,
      episodeNumber: lastEpisodeToAir.episode_number,
    };
  }

  return null;
};

const getFallbackBoundarySeasonNumber = (
  showDetails: TVShowDetails,
  today: Date
): number | null => {
  const fallbackSeason = showDetails.seasons
    .filter(
      (season) =>
        season.season_number > 0 &&
        (season.episode_count ?? 0) > 0 &&
        isAiredOnOrBefore(season.air_date, today)
    )
    .sort((left, right) => right.season_number - left.season_number)[0];

  return fallbackSeason?.season_number ?? null;
};

const getLastAiredEpisodeFromSeason = (
  seasonData: SeasonDetails,
  today: Date
): { episodeNumber: number; seasonNumber: number } | null => {
  const lastAiredEpisode = [...(seasonData.episodes ?? [])]
    .filter(
      (episode) =>
        episode.season_number > 0 &&
        episode.episode_number > 0 &&
        isAiredOnOrBefore(episode.air_date, today)
    )
    .sort((left, right) => right.episode_number - left.episode_number)[0];

  if (!lastAiredEpisode) {
    return null;
  }

  return {
    seasonNumber: lastAiredEpisode.season_number,
    episodeNumber: lastAiredEpisode.episode_number,
  };
};

const resolveLastAiredEpisode = (
  showDetails: TVShowDetails,
  today: Date,
  seasonDataByNumber: Map<number, SeasonDetails>
): { episodeNumber: number; seasonNumber: number } | null => {
  const showLevelLastAiredEpisode = resolveShowLevelLastAiredEpisode(showDetails, today);
  if (showLevelLastAiredEpisode) {
    return showLevelLastAiredEpisode;
  }

  const fallbackBoundarySeasonNumber = getFallbackBoundarySeasonNumber(showDetails, today);
  if (fallbackBoundarySeasonNumber === null) {
    return null;
  }

  const fallbackSeasonData = seasonDataByNumber.get(fallbackBoundarySeasonNumber);
  if (!fallbackSeasonData) {
    return null;
  }

  return getLastAiredEpisodeFromSeason(fallbackSeasonData, today);
};

const getNextEpisodeAfter = (
  seasonCounts: Array<[number, number]>,
  currentSeason: number,
  currentEpisode: number,
  isContinuous = false
): { episode: number; season: number } | null => {
  const currentSeasonIndex = seasonCounts.findIndex(([season]) => season === currentSeason);

  if (currentSeasonIndex >= 0) {
    let priorCounts = 0;
    for (let i = 0; i < currentSeasonIndex; i++) {
      priorCounts += seasonCounts[i][1];
    }
    const [, episodeCount] = seasonCounts[currentSeasonIndex];
    const seasonEndEpisode = isContinuous ? priorCounts + episodeCount : episodeCount;

    if (currentEpisode < seasonEndEpisode) {
      return {
        season: currentSeason,
        episode: currentEpisode + 1,
      };
    }

    let nextPriorCounts = priorCounts + episodeCount;
    for (let index = currentSeasonIndex + 1; index < seasonCounts.length; index += 1) {
      const [season, count] = seasonCounts[index];
      if (count > 0) {
        return {
          season,
          episode: isContinuous ? nextPriorCounts + 1 : 1,
        };
      }
      nextPriorCounts += count;
    }

    return null;
  }

  let fallbackPriorCounts = 0;
  for (const [season, count] of seasonCounts) {
    if (season > currentSeason && count > 0) {
      return {
        season,
        episode: isContinuous ? fallbackPriorCounts + 1 : 1,
      };
    }
    fallbackPriorCounts += count;
  }
  return null;
};

interface UnwatchedAiredScanResult {
  firstUnwatched: { season: number; episode: number } | null;
  /** The first unwatched aired episode after `furthest` (the same as `firstUnwatched` without it). */
  firstUnwatchedAfterFurthest: { season: number; episode: number } | null;
  unwatchedCount: number;
  /** Unwatched aired episodes before `furthest`: the ones skipped (0 without it). */
  skippedCount: number;
}

const isEpisodeBefore = (
  season: number,
  episode: number,
  other: { seasonNumber: number; episodeNumber: number }
): boolean =>
  season < other.seasonNumber || (season === other.seasonNumber && episode < other.episodeNumber);

const scanUnwatchedAiredEpisodes = (
  seasonCounts: Array<[number, number]>,
  lastAiredEpisode: { seasonNumber: number; episodeNumber: number },
  episodesMap: Record<string, WatchedEpisode>,
  seasonsData?: Map<number, SeasonDetails>,
  isContinuous = false,
  /** The furthest watched episode, to tell skipped episodes from the ones after it. */
  furthest?: { seasonNumber: number; episodeNumber: number }
): UnwatchedAiredScanResult => {
  let firstUnwatched: { season: number; episode: number } | null = null;
  let firstUnwatchedAfterFurthest: { season: number; episode: number } | null = null;
  let unwatchedCount = 0;
  let skippedCount = 0;
  let priorCountsSum = 0;

  const recordUnwatched = (season: number, episode: number) => {
    if (!firstUnwatched) {
      firstUnwatched = { season, episode };
    }
    unwatchedCount += 1;
    if (furthest && isEpisodeBefore(season, episode, furthest)) {
      skippedCount += 1;
    } else if (!firstUnwatchedAfterFurthest) {
      firstUnwatchedAfterFurthest = { season, episode };
    }
  };

  for (const [seasonNumber, count] of seasonCounts) {
    if (seasonNumber > lastAiredEpisode.seasonNumber) break;

    const watchedInSeason = Object.values(episodesMap).filter(
      (ep) => ep && ep.seasonNumber === seasonNumber
    );

    // If all episodes in this prior season have been watched, skip scanning it
    if (seasonNumber < lastAiredEpisode.seasonNumber && watchedInSeason.length >= count) {
      priorCountsSum += count;
      continue;
    }

    const seasonData = seasonsData?.get(seasonNumber);
    if (seasonData?.episodes && seasonData.episodes.length > 0) {
      // Primary path: iterate actual TMDB Episode[] data
      for (const ep of seasonData.episodes) {
        if (
          seasonNumber === lastAiredEpisode.seasonNumber &&
          ep.episode_number > lastAiredEpisode.episodeNumber
        ) {
          continue;
        }

        if (!episodesMap[`${seasonNumber}_${ep.episode_number}`]) {
          recordUnwatched(seasonNumber, ep.episode_number);
        }
      }
    } else {
      // Fallback path: compute start and end bounds
      const startEpisode = isContinuous ? priorCountsSum + 1 : 1;
      const endEpisode = isContinuous ? priorCountsSum + count : count;
      const maxEpisode =
        seasonNumber === lastAiredEpisode.seasonNumber
          ? Math.min(endEpisode, lastAiredEpisode.episodeNumber)
          : endEpisode;

      for (let episodeNumber = startEpisode; episodeNumber <= maxEpisode; episodeNumber += 1) {
        if (!episodesMap[`${seasonNumber}_${episodeNumber}`]) {
          recordUnwatched(seasonNumber, episodeNumber);
        }
      }
    }

    priorCountsSum += count;
  }

  return { firstUnwatched, firstUnwatchedAfterFurthest, unwatchedCount, skippedCount };
};

/** The episode Watch Progress suggests next under `mode`, among the scan's unwatched ones. */
const pickNextUnwatched = (
  scan: UnwatchedAiredScanResult,
  mode: ContinueWatchingFrom
): { season: number; episode: number } | null =>
  mode === 'after-furthest' ? scan.firstUnwatchedAfterFurthest : scan.firstUnwatched;

const EMPTY_SCAN: UnwatchedAiredScanResult = {
  firstUnwatched: null,
  firstUnwatchedAfterFurthest: null,
  unwatchedCount: 0,
  skippedCount: 0,
};

const isShowStillActive = (showDetails: TVShowDetails): boolean =>
  showDetails.status === 'Returning Series' ||
  showDetails.status === 'In Production' ||
  Boolean(showDetails.next_episode_to_air);

interface RewatchSessionPlan {
  /** The next episode to rewatch, or null when the session is finished. */
  next: { season: number; episode: number } | null;
  /** Aired episodes in the session's scope rewatched so far. */
  done: number;
  /** Aired episodes in the session's scope. */
  total: number;
  /** Aired episodes in scope still to rewatch. */
  remaining: number;
  /** Episodes left behind before the furthest one rewatched (see `skippedCount`). */
  skippedCount: number;
  finished: boolean;
}

/**
 * Where a rewatch session stands, with the same scan Watch Progress uses for first watches:
 * "watched" means rewatched in the session. A season session scans only its season: the
 * seasons before it look fully watched and the scan stops at its last aired episode. Returns
 * null when the session's season isn't on TMDB.
 */
const planRewatchSession = ({
  session,
  countedKeys,
  trackingEpisodes,
  seasonCounts,
  lastAiredEpisode,
  seasonsData,
  isContinuous,
  continueWatchingFrom,
}: {
  session: RewatchSession;
  countedKeys: ReadonlySet<string>;
  trackingEpisodes: Record<string, WatchedEpisode>;
  seasonCounts: [number, number][];
  lastAiredEpisode: { seasonNumber: number; episodeNumber: number } | null;
  seasonsData?: Map<number, SeasonDetails>;
  isContinuous: boolean;
  continueWatchingFrom: ContinueWatchingFrom;
}): RewatchSessionPlan | null => {
  const scopeSeason = session.season;
  const scopeIndex =
    scopeSeason === undefined
      ? -1
      : seasonCounts.findIndex(([seasonNumber]) => seasonNumber === scopeSeason);
  if (scopeSeason !== undefined && scopeIndex < 0) return null;

  const priorCounts =
    scopeSeason === undefined
      ? 0
      : seasonCounts.slice(0, scopeIndex).reduce((sum, [, count]) => sum + count, 0);

  // The last aired episode the session covers.
  let scopeLastAired = lastAiredEpisode;
  if (scopeSeason !== undefined && lastAiredEpisode) {
    if (lastAiredEpisode.seasonNumber < scopeSeason) {
      scopeLastAired = null;
    } else if (lastAiredEpisode.seasonNumber > scopeSeason) {
      const count = seasonCounts[scopeIndex][1];
      scopeLastAired = {
        seasonNumber: scopeSeason,
        episodeNumber: isContinuous ? priorCounts + count : count,
      };
    }
  }

  const sessionEpisodes: Record<string, WatchedEpisode> = {};
  countedKeys.forEach((key) => {
    const episode = trackingEpisodes[key];
    if (episode) sessionEpisodes[key] = episode;
  });
  if (scopeSeason !== undefined) {
    // Seasons before the session's one look fully watched, so the scan passes them by.
    seasonCounts.slice(0, scopeIndex).forEach(([seasonNumber, count]) => {
      for (let index = 1; index <= count; index += 1) {
        sessionEpisodes[`before-${seasonNumber}_${index}`] = {
          episodeId: 0,
          tvShowId: 0,
          seasonNumber,
          episodeNumber: index,
          watchedAt: 0,
          episodeName: '',
          episodeAirDate: null,
        };
      }
    });
  }

  const counted = [...countedKeys]
    .map((key) => trackingEpisodes[key])
    .filter((episode): episode is WatchedEpisode => !!episode)
    .sort(compareWatchedEpisodes);
  const furthest = counted[counted.length - 1];

  const scan = scopeLastAired
    ? scanUnwatchedAiredEpisodes(
        seasonCounts,
        scopeLastAired,
        sessionEpisodes,
        seasonsData,
        isContinuous,
        furthest
      )
    : EMPTY_SCAN;
  const total = scopeLastAired
    ? Math.max(
        0,
        getEpisodePosition(
          seasonCounts,
          scopeLastAired.seasonNumber,
          scopeLastAired.episodeNumber,
          isContinuous
        ) - priorCounts
      )
    : 0;
  const remaining = scan.unwatchedCount;
  const finished = total > 0 && remaining === 0;

  return {
    // Rewatching goes on from the furthest episode when set to, but never ends with skipped
    // episodes left: they come next once nothing is left after it.
    next: finished ? null : (pickNextUnwatched(scan, continueWatchingFrom) ?? scan.firstUnwatched),
    done: Math.max(0, total - remaining),
    total,
    remaining,
    skippedCount: continueWatchingFrom === 'after-furthest' ? scan.skippedCount : 0,
    finished,
  };
};

/**
 * Hook to fetch and compute currently watching shows with optimized React Query caching.
 *
 * Performance optimizations:
 * - Only fetches the 2 most recent seasons (containing last watched episode)
 * - Uses showDetails.episode_run_time for estimated time remaining
 * - React Query caches and deduplicates requests
 */
/**
 * @param options.continueWatchingFrom Which episode comes next when episodes were skipped
 *   (default `first-unwatched`). It never changes progress or time remaining, which count
 *   every unwatched aired episode.
 */
export function useCurrentlyWatching({
  continueWatchingFrom = 'first-unwatched',
}: { continueWatchingFrom?: ContinueWatchingFrom } = {}) {
  const { user } = useAuth();
  const userId = user && !user.isAnonymous ? user.uid : undefined;

  // 1. Fetch all tracking docs from Firestore
  const trackingQuery = useQuery({
    queryKey: ['episodeTracking', 'allShows', userId],
    queryFn: () => episodeTrackingService.getAllWatchedShows(userId!),
    enabled: !!userId,
    staleTime: STALE_TIME,
    retry: RETRY_COUNT,
  });

  // 2. Filter to shows with watched episodes and extract metadata
  const activeShowsWithInfo = useMemo(() => {
    if (!trackingQuery.data) return [];

    return trackingQuery.data
      .filter((show) => Object.keys(show.episodes).length > 0)
      .map((show) => {
        const episodes = Object.values(show.episodes).filter((episode) => episode.seasonNumber > 0);
        if (episodes.length === 0) return null;
        const sortedWatched = [...episodes].sort(compareWatchedEpisodes);
        const furthestWatched = sortedWatched[sortedWatched.length - 1];
        // A session whose scope has nothing watched left has ended (cleared below).
        const storedSession = show.metadata.rewatchSession;
        const session =
          storedSession && hasWatchedEpisodesInRewatchScope(storedSession, show.episodes)
            ? storedSession
            : undefined;

        return {
          trackingDoc: show,
          furthestWatched,
          tvShowId: furthestWatched.tvShowId,
          maxWatchedSeason: furthestWatched.seasonNumber,
          session,
          storedSession,
          hasStaleSession: !!storedSession && !session,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
  }, [trackingQuery.data]);

  const tvShowIds = useMemo(
    () => activeShowsWithInfo.map((item) => item.tvShowId),
    [activeShowsWithInfo]
  );

  // 2b. Rewatches of shows being rewatched (shared with their seasons screen). Shows without
  // a session, or without rewatches yet, read nothing.
  const sessionRewatchShowIds = useMemo(
    () =>
      activeShowsWithInfo
        .filter((item) => item.session && item.trackingDoc.metadata.hasRewatches)
        .map((item) => item.tvShowId),
    [activeShowsWithInfo]
  );
  const sessionRewatchQueries = useQueries({
    queries: sessionRewatchShowIds.map((tvShowId) => ({
      ...rewatchesQueryOptions(userId, tvShowId),
      enabled: !!userId,
    })),
  });
  const sessionRewatchDataKey = sessionRewatchQueries
    .map(
      (query) =>
        `${query.dataUpdatedAt}:${query.data === undefined ? 0 : 1}:${query.isError ? 1 : 0}`
    )
    .join(',');
  const sessionCountsByShow = useMemo(() => {
    const byShow = new Map<
      number,
      { countedKeys: ReadonlySet<string>; isReady: boolean; isFailed: boolean }
    >();
    activeShowsWithInfo.forEach((item) => {
      if (!item.session) return;
      const queryIndex = sessionRewatchShowIds.indexOf(item.tvShowId);
      const query = queryIndex >= 0 ? sessionRewatchQueries[queryIndex] : undefined;
      const rewatches: ShowRewatches = query?.data ?? {};
      byShow.set(item.tvShowId, {
        countedKeys: getRewatchSessionEpisodeKeys(
          item.session,
          item.trackingDoc.episodes,
          rewatches
        ),
        // Cached counts stay usable while they refresh.
        isReady: !query || query.data !== undefined,
        // Couldn't be read at all: the show is shown as it would be without the rewatch.
        isFailed: !!query && query.data === undefined && query.isError,
      });
    });
    return byShow;
    // The query results are a new array each render; recompute only when their data changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeShowsWithInfo, sessionRewatchShowIds, sessionRewatchDataKey]);

  // 3. Fetch TV show details for each active show
  const showDetailsQueries = useQueries({
    queries: tvShowIds.map((tvShowId) => ({
      queryKey: ['tv', tvShowId],
      queryFn: () => tmdbApi.getTVShowDetails(tvShowId),
      enabled: !!userId && tvShowIds.length > 0,
      staleTime: STALE_TIME,
      retry: (failureCount: number, error: unknown) => {
        // Do not retry 404 errors (permanent failure)
        if (isTmdb404(error)) return false;
        return failureCount < RETRY_COUNT;
      },
    })),
  });

  // 4. Build optimized season queries - only fetch relevant seasons
  const seasonQueries = useMemo(() => {
    const queries: { tvShowId: number; seasonNumber: number }[] = [];
    const today = new Date();

    activeShowsWithInfo.forEach((showInfo, index) => {
      const showDetails = showDetailsQueries[index]?.data;
      if (!showDetails) return;

      const seasonCounts = buildSeasonCounts(showDetails);
      if (seasonCounts.length === 0) return;

      const requestSeasonNumbers = new Set<number>();
      const { tvShowId, furthestWatched } = showInfo;
      const showLevelLastAiredEpisode = resolveShowLevelLastAiredEpisode(showDetails, today);
      const targetSeasonNumber = resolveTargetSeasonNumber(
        seasonCounts,
        showInfo.trackingDoc.episodes,
        furthestWatched.seasonNumber
      );
      const isContinuous = isContinuousNumbering(
        seasonCounts,
        showLevelLastAiredEpisode,
        showInfo.trackingDoc.episodes,
        undefined,
        targetSeasonNumber
      );
      const nextEpisodeNumbers = getNextEpisodeAfter(
        seasonCounts,
        furthestWatched.seasonNumber,
        furthestWatched.episodeNumber,
        isContinuous
      );

      const sessionCounts = showInfo.session ? sessionCountsByShow.get(tvShowId) : undefined;
      // Without TMDB's last aired episode, the last season to air is taken as aired in full:
      // enough to know which season the next rewatch is in, so its name can be fetched.
      const fallbackBoundarySeason = showLevelLastAiredEpisode
        ? null
        : getFallbackBoundarySeasonNumber(showDetails, today);
      const fallbackBoundaryIndex =
        fallbackBoundarySeason === null
          ? -1
          : seasonCounts.findIndex(([seasonNumber]) => seasonNumber === fallbackBoundarySeason);
      const sessionLastAired =
        showLevelLastAiredEpisode ??
        (fallbackBoundaryIndex >= 0
          ? {
              seasonNumber: seasonCounts[fallbackBoundaryIndex][0],
              // Its last episode: continuous numbering counts every season up to it.
              episodeNumber: isContinuous
                ? seasonCounts
                    .slice(0, fallbackBoundaryIndex + 1)
                    .reduce((sum, [, count]) => sum + count, 0)
                : seasonCounts[fallbackBoundaryIndex][1],
            }
          : null);
      const sessionPlan =
        showInfo.session && sessionCounts?.isReady
          ? planRewatchSession({
              session: showInfo.session,
              countedKeys: sessionCounts.countedKeys,
              trackingEpisodes: showInfo.trackingDoc.episodes,
              seasonCounts,
              lastAiredEpisode: sessionLastAired,
              isContinuous,
              continueWatchingFrom,
            })
          : null;

      if (sessionPlan?.next) {
        // Being rewatched: fetch the season of the next episode to rewatch.
        requestSeasonNumbers.add(sessionPlan.next.season);
        if (!showLevelLastAiredEpisode) {
          const fallbackBoundarySeasonNumber = getFallbackBoundarySeasonNumber(showDetails, today);
          if (fallbackBoundarySeasonNumber !== null) {
            requestSeasonNumbers.add(fallbackBoundarySeasonNumber);
          }
        }
      } else if (showLevelLastAiredEpisode) {
        // Fetch the season of the episode that will come next, so it shows its real name.
        const nextUnwatched = pickNextUnwatched(
          scanUnwatchedAiredEpisodes(
            seasonCounts,
            showLevelLastAiredEpisode,
            showInfo.trackingDoc.episodes,
            undefined,
            isContinuous,
            furthestWatched
          ),
          continueWatchingFrom
        );

        if (nextUnwatched) {
          requestSeasonNumbers.add(nextUnwatched.season);
        } else if (nextEpisodeNumbers) {
          requestSeasonNumbers.add(nextEpisodeNumbers.season);
        }
      } else {
        const fallbackBoundarySeasonNumber = getFallbackBoundarySeasonNumber(showDetails, today);
        if (fallbackBoundarySeasonNumber !== null) {
          requestSeasonNumbers.add(fallbackBoundarySeasonNumber);
        }
        if (nextEpisodeNumbers) {
          requestSeasonNumbers.add(nextEpisodeNumbers.season);
        }
      }

      Array.from(requestSeasonNumbers)
        .slice(0, MAX_SEASONS_TO_FETCH)
        .forEach((seasonNumber) => {
          queries.push({ tvShowId, seasonNumber });
        });
    });

    return queries;
  }, [activeShowsWithInfo, showDetailsQueries, continueWatchingFrom, sessionCountsByShow]);

  // 5. Fetch season details for relevant seasons only
  const seasonDetailsQueries = useQueries({
    queries: seasonQueries.map(({ tvShowId, seasonNumber }) => ({
      queryKey: ['tv', tvShowId, 'season', seasonNumber],
      queryFn: () => tmdbApi.getSeasonDetails(tvShowId, seasonNumber),
      enabled: !!userId && seasonQueries.length > 0,
      staleTime: STALE_TIME,
      retry: RETRY_COUNT,
    })),
  });

  const pendingFallbackBoundaryData = useMemo(() => {
    const today = new Date();

    return activeShowsWithInfo.some((showInfo, index) => {
      const showDetails = showDetailsQueries[index]?.data;
      if (!showDetails || resolveShowLevelLastAiredEpisode(showDetails, today)) {
        return false;
      }

      const fallbackBoundarySeasonNumber = getFallbackBoundarySeasonNumber(showDetails, today);
      if (fallbackBoundarySeasonNumber === null) {
        return false;
      }

      const boundaryQueryIndex = seasonQueries.findIndex(
        (query) =>
          query.tvShowId === showInfo.tvShowId &&
          query.seasonNumber === fallbackBoundarySeasonNumber
      );
      if (boundaryQueryIndex < 0) {
        return false;
      }

      const boundaryQuery = seasonDetailsQueries[boundaryQueryIndex];
      return Boolean(boundaryQuery) && !boundaryQuery.data && !boundaryQuery.error;
    });
  }, [activeShowsWithInfo, seasonDetailsQueries, seasonQueries, showDetailsQueries]);

  // 6. Compute progress data from all resolved queries
  // Key insight: React Query caches data, so query.data is available even during refetch
  // We should use cached data immediately instead of waiting for isLoading to be false
  const computedData = useMemo<InProgressShow[] | null>(() => {
    // Check if we have the base tracking data (from cache or fresh)
    if (!trackingQuery.data) {
      return null;
    }

    // Check if we have at least some show details data to work with
    // During initial load, no data exists. During refetch, cached data exists.
    const hasAnyShowDetailsData = showDetailsQueries.some((q) => q.data);
    const allShowDetailsFinished = showDetailsQueries.every((q) => !q.isLoading);

    // If we're expecting show details but have none, and queries are still loading, we're still in initial load
    if (showDetailsQueries.length > 0 && !hasAnyShowDetailsData && !allShowDetailsFinished) {
      return null;
    }

    // Group season data by tvShowId
    const seasonDataByShow = new Map<number, Map<number, SeasonDetails>>();
    seasonQueries.forEach((sq, index) => {
      const seasonData = seasonDetailsQueries[index]?.data;
      if (seasonData) {
        const existing = seasonDataByShow.get(sq.tvShowId) || new Map<number, SeasonDetails>();
        existing.set(sq.seasonNumber, seasonData);
        seasonDataByShow.set(sq.tvShowId, existing);
      }
    });

    const processedShows: InProgressShow[] = [];

    activeShowsWithInfo.forEach((showInfo, index) => {
      try {
        const { trackingDoc, tvShowId, furthestWatched } = showInfo;
        const episodesList = Object.values(trackingDoc.episodes).filter(
          (episode) => episode.seasonNumber > 0
        );
        if (episodesList.length === 0) return;

        const metadata = trackingDoc.metadata;
        const showDetailsQuery = showDetailsQueries[index];
        const showDetails = showDetailsQuery?.data;

        if (!showDetails) {
          if (isTmdb404(showDetailsQuery?.error)) {
            processedShows.push({
              tvShowId,
              tvShowName: metadata.tvShowName,
              posterPath: metadata.posterPath,
              backdropPath: null,
              lastUpdated: metadata.lastUpdated,
              percentage: 0,
              timeRemaining: 0,
              isHidden: true,
              isUnavailable: true,
              showEnded: false,
              lastWatchedEpisode: {
                season: furthestWatched.seasonNumber,
                episode: furthestWatched.episodeNumber,
                title: furthestWatched.episodeName,
              },
              nextEpisode: null,
            });
          }
          return;
        }

        const seasonsData = seasonDataByShow.get(tvShowId) || new Map<number, SeasonDetails>();

        const today = new Date();

        // Use show's average episode runtime for estimates
        const avgRuntime = (showDetails.episode_run_time && showDetails.episode_run_time[0]) || 45;
        const seasonCounts = buildSeasonCounts(showDetails);
        const lastAiredEpisode = resolveLastAiredEpisode(showDetails, today, seasonsData);
        const totalKnownEpisodes = seasonCounts.reduce((sum, [, count]) => sum + count, 0);

        if (seasonCounts.length === 0 || totalKnownEpisodes <= 0) {
          return;
        }

        const targetSeasonNumber = resolveTargetSeasonNumber(
          seasonCounts,
          trackingDoc.episodes,
          furthestWatched.seasonNumber
        );
        const isContinuous = isContinuousNumbering(
          seasonCounts,
          lastAiredEpisode,
          trackingDoc.episodes,
          seasonsData,
          targetSeasonNumber
        );

        // Being rewatched: the card follows the rewatch until it's finished.
        const sessionCounts = showInfo.session ? sessionCountsByShow.get(tvShowId) : undefined;
        // Its rewatches are still loading: wait, rather than show the rewatch at 0%.
        if (sessionCounts && !sessionCounts.isReady && !sessionCounts.isFailed) return;
        const sessionPlan =
          showInfo.session && sessionCounts?.isReady
            ? planRewatchSession({
                session: showInfo.session,
                countedKeys: sessionCounts.countedKeys,
                trackingEpisodes: trackingDoc.episodes,
                seasonCounts,
                lastAiredEpisode,
                seasonsData,
                isContinuous,
                continueWatchingFrom,
              })
            : null;
        if (showInfo.session && sessionPlan && !lastAiredEpisode) {
          // TMDB has no last aired episode and the season that tells is still loading: wait,
          // rather than show the show as complete for a moment.
          const boundarySeason = getFallbackBoundarySeasonNumber(showDetails, today);
          const boundaryIndex = seasonQueries.findIndex(
            (query) => query.tvShowId === tvShowId && query.seasonNumber === boundarySeason
          );
          const boundaryQuery =
            boundaryIndex >= 0 ? seasonDetailsQueries[boundaryIndex] : undefined;
          if (boundaryQuery && !boundaryQuery.data && !boundaryQuery.error) return;
        }
        if (showInfo.session && sessionPlan && !sessionPlan.finished && sessionPlan.next) {
          const { next } = sessionPlan;
          const fetchedEpisode =
            seasonsData
              .get(next.season)
              ?.episodes.find(
                (episode) =>
                  episode.season_number === next.season && episode.episode_number === next.episode
              ) ?? null;
          processedShows.push({
            tvShowId,
            tvShowName: metadata.tvShowName,
            posterPath: showDetails.poster_path ?? metadata.posterPath,
            backdropPath: showDetails.backdrop_path,
            lastUpdated: metadata.lastUpdated,
            percentage:
              sessionPlan.total > 0 ? Math.round((sessionPlan.done / sessionPlan.total) * 100) : 0,
            timeRemaining: sessionPlan.remaining * avgRuntime,
            isHidden: metadata.hiddenFromProgress === true,
            showEnded: !isShowStillActive(showDetails),
            skippedCount: sessionPlan.skippedCount,
            lastWatchedEpisode: {
              season: furthestWatched.seasonNumber,
              episode: furthestWatched.episodeNumber,
              title: furthestWatched.episodeName,
            },
            nextEpisode: {
              kind: 'unwatched',
              season: next.season,
              episode: next.episode,
              title: fetchedEpisode?.name || buildEpisodeNameFallback(next.episode),
            },
            rewatch: {
              ...(showInfo.session.season !== undefined ? { season: showInfo.session.season } : {}),
              done: sessionPlan.done,
              total: sessionPlan.total,
            },
          });
          return;
        }

        // Determine aired episode count for "remaining unwatched aired" calculation
        const totalAiredEpisodes = lastAiredEpisode
          ? getEpisodePosition(
              seasonCounts,
              lastAiredEpisode.seasonNumber,
              lastAiredEpisode.episodeNumber,
              isContinuous
            )
          : 0;

        const showStillActive = isShowStillActive(showDetails);
        const showEnded = !showStillActive;

        const unwatchedScan = lastAiredEpisode
          ? scanUnwatchedAiredEpisodes(
              seasonCounts,
              lastAiredEpisode,
              trackingDoc.episodes,
              seasonsData,
              isContinuous,
              furthestWatched
            )
          : EMPTY_SCAN;
        // Progress and time remaining count every unwatched aired episode, in either mode.
        const remainingAiredEpisodes = unwatchedScan.unwatchedCount;
        const firstUnwatchedAiredEpisode = pickNextUnwatched(unwatchedScan, continueWatchingFrom);
        // Only after the furthest episode are earlier unwatched ones left behind as skipped.
        const skippedCount =
          continueWatchingFrom === 'after-furthest' ? unwatchedScan.skippedCount : 0;

        const hasWatchedAhead = episodesList.some((ep) => {
          if (!ep.episodeAirDate) return false;
          return !isAiredOnOrBefore(ep.episodeAirDate, today);
        });

        // Numerator: count of watched episodes (all watched if watched ahead, otherwise actual watched aired episodes)
        const watchedCount = hasWatchedAhead
          ? episodesList.length
          : Math.max(0, totalAiredEpisodes - remainingAiredEpisodes);

        // Denominator: always total known episodes (aired + announced unaired)
        const percentage =
          totalKnownEpisodes > 0 ? Math.round((watchedCount / totalKnownEpisodes) * 100) : 0;

        // Time remaining: only for unwatched aired episodes, not unaired ones
        const timeRemaining = remainingAiredEpisodes > 0 ? remainingAiredEpisodes * avgRuntime : 0;

        // Build nextEpisode using discriminated union
        let nextEpisode: NextEpisodeState = null;

        if (firstUnwatchedAiredEpisode) {
          // State: has unwatched aired episodes → kind: 'unwatched'
          const fetchedEpisode =
            seasonsData
              .get(firstUnwatchedAiredEpisode.season)
              ?.episodes.find(
                (episode) =>
                  episode.season_number === firstUnwatchedAiredEpisode.season &&
                  episode.episode_number === firstUnwatchedAiredEpisode.episode
              ) ?? null;

          nextEpisode = {
            kind: 'unwatched',
            season: firstUnwatchedAiredEpisode.season,
            episode: firstUnwatchedAiredEpisode.episode,
            title:
              fetchedEpisode?.name || buildEpisodeNameFallback(firstUnwatchedAiredEpisode.episode),
          };
        } else if (showStillActive) {
          // State: caught up on all aired episodes, show still airing → kind: 'upcoming'
          const nextEpisodeNumbers = getNextEpisodeAfter(
            seasonCounts,
            furthestWatched.seasonNumber,
            furthestWatched.episodeNumber,
            isContinuous
          );

          const nextToAir = showDetails.next_episode_to_air;
          const isNextToAirBeyondFurthest =
            nextToAir &&
            nextToAir.season_number > 0 &&
            nextToAir.episode_number > 0 &&
            (!nextEpisodeNumbers ||
              nextToAir.season_number > furthestWatched.seasonNumber ||
              (nextToAir.season_number === furthestWatched.seasonNumber &&
                nextToAir.episode_number > furthestWatched.episodeNumber));

          if (isNextToAirBeyondFurthest && nextToAir) {
            nextEpisode = {
              kind: 'upcoming',
              season: nextToAir.season_number,
              episode: nextToAir.episode_number,
              title: nextToAir.name || buildEpisodeNameFallback(nextToAir.episode_number),
            };
          } else if (nextEpisodeNumbers) {
            const fetchedEpisode =
              seasonsData
                .get(nextEpisodeNumbers.season)
                ?.episodes.find(
                  (episode) =>
                    episode.season_number === nextEpisodeNumbers.season &&
                    episode.episode_number === nextEpisodeNumbers.episode
                ) ?? null;

            nextEpisode = {
              kind: 'upcoming',
              season: nextEpisodeNumbers.season,
              episode: nextEpisodeNumbers.episode,
              title: fetchedEpisode?.name || buildEpisodeNameFallback(nextEpisodeNumbers.episode),
            };
          } else {
            // Still active but no future episodes announced yet
            nextEpisode = {
              kind: 'upcoming',
              season: 0,
              episode: 0,
              title: i18n.t('watching.caughtUp'),
            };
          }
        } else {
          // State: show has ended and user has watched everything → kind: 'complete'
          nextEpisode = { kind: 'complete' };
        }

        processedShows.push({
          tvShowId,
          tvShowName: metadata.tvShowName,
          posterPath: showDetails.poster_path ?? metadata.posterPath,
          backdropPath: showDetails.backdrop_path,
          lastUpdated: metadata.lastUpdated,
          percentage,
          timeRemaining,
          isHidden: metadata.hiddenFromProgress === true,
          showEnded,
          skippedCount,
          lastWatchedEpisode: {
            season: furthestWatched.seasonNumber,
            episode: furthestWatched.episodeNumber,
            title: furthestWatched.episodeName,
          },
          nextEpisode,
        });
      } catch (e) {
        console.error(`Error processing show:`, e);
      }
    });

    // Sort by lastUpdated descending
    processedShows.sort((a, b) => b.lastUpdated - a.lastUpdated);

    return processedShows;
  }, [
    trackingQuery.data,
    activeShowsWithInfo,
    showDetailsQueries,
    seasonDetailsQueries,
    seasonQueries,
    continueWatchingFrom,
    sessionCountsByShow,
  ]);

  // 7. Clear sessions that have ended: finished (every aired episode in scope rewatched, here
  // or on another device, in Stremio or a sync) or with nothing watched left in their scope.
  // Each session is cleared once (by its start), and only that session: one started meanwhile
  // stays. Failures are retried.
  const queryClient = useQueryClient();
  const clearedSessionsRef = useRef(new Set<string>());
  const endedSessions = useMemo(() => {
    const today = new Date();
    const ended: { tvShowId: number; startedAt: number }[] = [];
    activeShowsWithInfo.forEach((showInfo, index) => {
      if (showInfo.hasStaleSession && showInfo.storedSession) {
        ended.push({ tvShowId: showInfo.tvShowId, startedAt: showInfo.storedSession.startedAt });
        return;
      }
      const sessionCounts = showInfo.session
        ? sessionCountsByShow.get(showInfo.tvShowId)
        : undefined;
      const showDetails = showDetailsQueries[index]?.data;
      if (!showInfo.session || !sessionCounts?.isReady || !showDetails) return;

      const seasonCounts = buildSeasonCounts(showDetails);
      const seasonsData = new Map<number, SeasonDetails>();
      seasonQueries.forEach((query, queryIndex) => {
        const data = seasonDetailsQueries[queryIndex]?.data;
        if (query.tvShowId === showInfo.tvShowId && data) seasonsData.set(query.seasonNumber, data);
      });
      const lastAiredEpisode = resolveLastAiredEpisode(showDetails, today, seasonsData);
      const plan = planRewatchSession({
        session: showInfo.session,
        countedKeys: sessionCounts.countedKeys,
        trackingEpisodes: showInfo.trackingDoc.episodes,
        seasonCounts,
        lastAiredEpisode,
        seasonsData,
        isContinuous: isContinuousNumbering(
          seasonCounts,
          lastAiredEpisode,
          showInfo.trackingDoc.episodes,
          seasonsData,
          resolveTargetSeasonNumber(
            seasonCounts,
            showInfo.trackingDoc.episodes,
            showInfo.furthestWatched.seasonNumber
          )
        ),
        continueWatchingFrom,
      });
      if (plan?.finished) {
        ended.push({ tvShowId: showInfo.tvShowId, startedAt: showInfo.session.startedAt });
      }
    });
    return ended;
  }, [
    activeShowsWithInfo,
    sessionCountsByShow,
    showDetailsQueries,
    seasonQueries,
    seasonDetailsQueries,
    continueWatchingFrom,
  ]);

  useEffect(() => {
    if (!userId) return;
    endedSessions.forEach(({ tvShowId, startedAt }) => {
      // Kept while the write is in flight and after, so renders don't repeat it.
      const key = `${userId}:${tvShowId}:${startedAt}`;
      if (clearedSessionsRef.current.has(key)) return;
      clearedSessionsRef.current.add(key);
      rewatchSessionService
        .endSession(tvShowId, { onlyIfStartedAt: startedAt })
        .then(() =>
          Promise.all([
            queryClient.invalidateQueries({ queryKey: ['episodeTracking', 'allShows', userId] }),
            queryClient.invalidateQueries({ queryKey: ['episodeTracking', userId, tvShowId] }),
          ])
        )
        .catch((error) => {
          clearedSessionsRef.current.delete(key);
          console.warn('[useCurrentlyWatching] Could not clear an ended rewatch session:', error);
        });
    });
  }, [endedSessions, queryClient, userId]);

  // Only show loading spinner on true initial load (no data at all from any source)
  // Once we have computed data, it means React Query had cached data and we're good
  const data = computedData ?? [];
  const isLoading =
    (computedData === null &&
      (trackingQuery.isLoading ||
        (showDetailsQueries.length > 0 && showDetailsQueries.some((q) => q.isLoading)) ||
        (seasonDetailsQueries.length > 0 && seasonDetailsQueries.some((q) => q.isLoading)))) ||
    (data.length === 0 && pendingFallbackBoundaryData) ||
    // Every show is waiting for its rewatch counts: still loading, not empty.
    (data.length === 0 &&
      sessionRewatchQueries.some((query) => query.data === undefined && !query.isError));

  // Track if background refetch is happening (useful for subtle refresh indicators)
  // Only show this when we already have data to display
  const isFetching =
    computedData !== null &&
    (trackingQuery.isFetching ||
      showDetailsQueries.some((q) => q.isFetching) ||
      seasonDetailsQueries.some((q) => q.isFetching) ||
      sessionRewatchQueries.some((q) => q.isFetching));

  // Compute error state - only error if base tracking fails or ALL show queries fail (excluding permanent 404s)
  const allShowDetailsFailed =
    showDetailsQueries.length > 0 &&
    showDetailsQueries.every((q) => q.error && !isTmdb404(q.error));

  const error = trackingQuery.error
    ? 'Failed to load watching progress.'
    : allShowDetailsFailed
      ? 'Failed to load show details.'
      : null;

  // Refresh function
  const refresh = async () => {
    // Rewatch counts too, so a show whose counts couldn't be read gets another try.
    await Promise.all([
      trackingQuery.refetch(),
      ...sessionRewatchQueries.map((query) => query.refetch()),
    ]);
  };

  return {
    data,
    isLoading,
    isFetching,
    error,
    refresh,
  };
}
