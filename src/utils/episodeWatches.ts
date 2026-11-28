import {
  FIRST_WATCH_ID,
  type EpisodeRewatchMap,
  type EpisodeWatch,
} from '@/src/types/episodeRewatches';

/**
 * Every watch of an episode, newest first. An episode that isn't watched has none, even if
 * rewatches were left behind for it (an import or sync removed the episode).
 */
export function getEpisodeWatches(
  firstWatchedAt: number | undefined,
  rewatches: EpisodeRewatchMap | undefined
): EpisodeWatch[] {
  if (firstWatchedAt === undefined) return [];

  const watches: EpisodeWatch[] = [{ id: FIRST_WATCH_ID, watchedAt: firstWatchedAt }];
  Object.entries(rewatches ?? {}).forEach(([id, watchedAt]) => watches.push({ id, watchedAt }));
  return watches.sort((a, b) => b.watchedAt - a.watchedAt || compareFirstLast(a, b));
}

/** How many times an episode was watched: 0 when it isn't watched. */
export function getEpisodeWatchCount(
  firstWatchedAt: number | undefined,
  rewatches: EpisodeRewatchMap | undefined
): number {
  if (firstWatchedAt === undefined) return 0;
  return 1 + Object.keys(rewatches ?? {}).length;
}

// Among watches at the same moment, the first watch sorts last (oldest), so it stays first.
const compareFirstLast = (a: EpisodeWatch, b: EpisodeWatch) =>
  Number(a.id === FIRST_WATCH_ID) - Number(b.id === FIRST_WATCH_ID);

export interface EpisodeWatchPlan {
  /** The episode's `watchedAt` (its earliest watch); null when no watches are left. */
  firstWatchedAt: number | null;
  /** Every other watch, by id. */
  rewatches: EpisodeRewatchMap;
}

/**
 * Splits an episode's watches into the first watch and its rewatches. The earliest watch is
 * always the first: when another watch is earlier than the first watch, the two swap places
 * (the old first watch takes the earlier watch's id), so ids stay unique and stable.
 */
export function planEpisodeWatches(watches: readonly EpisodeWatch[]): EpisodeWatchPlan {
  if (watches.length === 0) return { firstWatchedAt: null, rewatches: {} };

  const oldestFirst = [...watches].sort(
    (a, b) => a.watchedAt - b.watchedAt || compareFirstLast(b, a)
  );
  const [earliest, ...rest] = oldestFirst;
  const rewatches: EpisodeRewatchMap = {};
  rest.forEach((watch) => {
    rewatches[watch.id === FIRST_WATCH_ID ? earliest.id : watch.id] = watch.watchedAt;
  });
  return { firstWatchedAt: earliest.watchedAt, rewatches };
}

export interface RewatchChanges {
  /** Watches to add or re-date. */
  set: EpisodeRewatchMap;
  /** Watch ids to delete. */
  remove: string[];
}

/** What to write to turn one episode's stored rewatches into `next`. */
export function diffRewatches(
  current: EpisodeRewatchMap | undefined,
  next: EpisodeRewatchMap
): RewatchChanges {
  const previous = current ?? {};
  const set: EpisodeRewatchMap = {};
  Object.entries(next).forEach(([id, watchedAt]) => {
    if (previous[id] !== watchedAt) set[id] = watchedAt;
  });
  const remove = Object.keys(previous).filter((id) => !(id in next));
  return { set, remove };
}
