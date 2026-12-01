/**
 * Rewatch sessions: rewatching a whole show or one season, followed episode by episode. The
 * session is one field on the show's tracking document (`metadata.rewatchSession`). Nothing is
 * stored per episode: an episode counts as rewatched once any of its watches is dated on or
 * after the session's start. Imported by the app and the functions. See
 * docs/season-rewatch-plan.md.
 */
import {
  MAX_REWATCHES_PER_EPISODE,
  getEpisodeWatches,
  type EpisodeRewatchMap,
  type EpisodeWatch,
  type ShowRewatches,
} from './episodeWatches';

export interface RewatchSession {
  /** When the rewatch started (epoch ms). Watches from then on count. */
  startedAt: number;
  /** The season being rewatched; absent for the whole show. */
  season?: number;
}

/** The smallest shape of a watched episode the session rules need. */
export interface SessionTrackedEpisode {
  seasonNumber: number;
  /** The first watch (epoch ms). */
  watchedAt: number;
}

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

/** A stored session, or undefined when it's missing or malformed. */
export function sanitizeRewatchSession(raw: unknown): RewatchSession | undefined {
  if (!isPlainObject(raw)) return undefined;
  const { startedAt, season } = raw;
  if (typeof startedAt !== 'number' || !Number.isFinite(startedAt) || startedAt <= 0) {
    return undefined;
  }
  if (season === undefined || season === null) return { startedAt };
  if (typeof season !== 'number' || !Number.isInteger(season) || season < 1) return undefined;
  return { startedAt, season };
}

/** Whether a season belongs to the session (specials never do). */
export function isInRewatchSessionScope(session: RewatchSession, seasonNumber: number): boolean {
  return seasonNumber >= 1 && (session.season === undefined || session.season === seasonNumber);
}

/**
 * Whether a watched episode counts as rewatched in the session: one of its watches is dated on
 * or after the start. An episode at the rewatch limit counts too, so the session can finish.
 * Unwatched episodes (`firstWatchedAt` undefined) never count.
 */
export function countsInRewatchSession(
  session: RewatchSession,
  firstWatchedAt: number | undefined,
  rewatches: EpisodeRewatchMap | undefined
): boolean {
  if (firstWatchedAt === undefined) return false;
  if (firstWatchedAt >= session.startedAt) return true;
  const watches = Object.values(rewatches ?? {});
  return (
    watches.length >= MAX_REWATCHES_PER_EPISODE ||
    watches.some((watchedAt) => watchedAt >= session.startedAt)
  );
}

/**
 * The watch un-ticking an episode in the session takes back: its latest watch dated on or after
 * the start, or null when it has none.
 */
export function getRewatchSessionWatch(
  session: RewatchSession,
  firstWatchedAt: number | undefined,
  rewatches: EpisodeRewatchMap | undefined
): EpisodeWatch | null {
  const [latest] = getEpisodeWatches(firstWatchedAt, rewatches);
  return latest && latest.watchedAt >= session.startedAt ? latest : null;
}

/** Keys of the watched episodes in the session's scope that count as rewatched. */
export function getRewatchSessionEpisodeKeys(
  session: RewatchSession,
  episodes: Record<string, SessionTrackedEpisode>,
  rewatches: ShowRewatches
): Set<string> {
  const keys = new Set<string>();
  Object.entries(episodes).forEach(([key, episode]) => {
    if (
      isInRewatchSessionScope(session, episode.seasonNumber) &&
      countsInRewatchSession(session, episode.watchedAt, rewatches[key])
    ) {
      keys.add(key);
    }
  });
  return keys;
}

/**
 * Whether any watched episode is in the session's scope. A session whose scope was unwatched
 * entirely has nothing left to rewatch, so it has ended.
 */
export function hasWatchedEpisodesInRewatchScope(
  session: RewatchSession,
  episodes: Record<string, SessionTrackedEpisode>
): boolean {
  return Object.values(episodes).some((episode) =>
    isInRewatchSessionScope(session, episode.seasonNumber)
  );
}

export interface RewatchSessionProgress {
  /** Aired episodes in scope that count as rewatched. */
  done: number;
  /** Aired episodes in scope. */
  total: number;
  /** Every aired episode in scope counts (and there is at least one). */
  finished: boolean;
}

/** Progress through the session, given the keys of the aired episodes in its scope. */
export function getRewatchSessionProgress(
  airedEpisodeKeys: readonly string[],
  countedKeys: ReadonlySet<string>
): RewatchSessionProgress {
  const done = airedEpisodeKeys.filter((key) => countedKeys.has(key)).length;
  const total = airedEpisodeKeys.length;
  return { done, total, finished: total > 0 && done === total };
}
