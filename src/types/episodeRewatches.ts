/**
 * Episode rewatches: watches of an episode after the first one. The first watch is the
 * episode's `watchedAt` in its show's tracking document; the rest live in
 * users/{uid}/episode_rewatches/{showId}. See docs/episode-rewatches-plan.md.
 */

export const EPISODE_REWATCHES_COLLECTION = 'episode_rewatches';

/** Rewatches one episode can hold, so a show's rewatch document stays far below 1 MiB. */
export const MAX_REWATCHES_PER_EPISODE = 100;

/** The id the first watch (the tracking document's `watchedAt`) goes by in a watch list. */
export const FIRST_WATCH_ID = 'first';

/** One episode's rewatches: watch id → when it was watched (epoch ms). */
export type EpisodeRewatchMap = Record<string, number>;

/** A show's rewatches, keyed by episode key ("{season}_{episode}"). */
export type ShowRewatches = Record<string, EpisodeRewatchMap>;

/** One watch of an episode: the first watch or a rewatch. */
export interface EpisodeWatch {
  id: string;
  /** Epoch ms. */
  watchedAt: number;
}

const EPISODE_KEY_PATTERN = /^\d+_\d+$/;
const WATCH_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

/** Keeps only well-formed episodes and watches from a stored rewatch document's `episodes`. */
export function sanitizeShowRewatches(raw: unknown): ShowRewatches {
  if (!isPlainObject(raw)) return {};

  const result: ShowRewatches = {};
  Object.entries(raw).forEach(([episodeKey, rawWatches]) => {
    if (!EPISODE_KEY_PATTERN.test(episodeKey) || !isPlainObject(rawWatches)) return;

    const watches: EpisodeRewatchMap = {};
    Object.entries(rawWatches).forEach(([watchId, watchedAt]) => {
      if (
        WATCH_ID_PATTERN.test(watchId) &&
        watchId !== FIRST_WATCH_ID &&
        typeof watchedAt === 'number' &&
        Number.isFinite(watchedAt) &&
        watchedAt > 0
      ) {
        watches[watchId] = watchedAt;
      }
    });
    if (Object.keys(watches).length > 0) {
      result[episodeKey] = watches;
    }
  });
  return result;
}
