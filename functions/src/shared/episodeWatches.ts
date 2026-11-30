/**
 * Episode rewatches: watches of an episode after the first one. The first watch is the
 * episode's `watchedAt` in its show's tracking document; the rest live in
 * users/{uid}/episode_rewatches/{showId}. Imported by the app and the functions. See
 * docs/episode-rewatches-plan.md and docs/trakt-episode-rewatches-plan.md.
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

/** A play from an import (Trakt history): its source id when it has one, and its time. */
export interface ImportedPlay {
  id?: number | string;
  /** Epoch ms. */
  watchedAt: number;
}

/** The watch id an imported play goes by: `trakt-<play id>`, or `trakt-t<ms>` without one. */
export function getImportedWatchId(play: ImportedPlay, prefix = 'trakt'): string {
  const sourceId =
    typeof play.id === 'number' || typeof play.id === 'string' ? String(play.id) : '';
  return /^[A-Za-z0-9_-]{1,40}$/.test(sourceId)
    ? `${prefix}-${sourceId}`
    : `${prefix}-t${Math.round(play.watchedAt)}`;
}

/**
 * An episode's watches once imported plays are brought in. Plays are matched against the
 * watches already there, closest dates first; only plays left unmatched are added, so the
 * episode ends up with as many watches as the larger side, never the sum. Matched watches take
 * their play's date; unmatched watches already there stay as they are. Plays at the identical
 * time count once, and plays past the rewatch limit are left out, oldest first (an episode not
 * watched yet always keeps its earliest play as its first watch). Returns null
 * when the plays add nothing (then the episode's dates are left alone too).
 */
export function mergeImportedPlays(
  existing: readonly EpisodeWatch[],
  plays: readonly ImportedPlay[],
  prefix = 'trakt'
): EpisodeWatch[] | null {
  const seenTimes = new Set<number>();
  const uniquePlays = plays.filter((play) => {
    if (!Number.isFinite(play.watchedAt) || play.watchedAt <= 0) return false;
    if (seenTimes.has(play.watchedAt)) return false;
    seenTimes.add(play.watchedAt);
    return true;
  });
  if (uniquePlays.length <= existing.length) return null;

  // Pair the closest (watch, play) dates first, until every existing watch has a play.
  const pairs: { distance: number; play: number; watch: number }[] = [];
  existing.forEach((watch, watchIndex) =>
    uniquePlays.forEach((play, playIndex) =>
      pairs.push({
        distance: Math.abs(watch.watchedAt - play.watchedAt),
        play: playIndex,
        watch: watchIndex,
      })
    )
  );
  pairs.sort((a, b) => a.distance - b.distance || a.watch - b.watch || a.play - b.play);
  const playForWatch = new Map<number, number>();
  const pairedPlays = new Set<number>();
  for (const pair of pairs) {
    if (playForWatch.size === existing.length) break;
    if (playForWatch.has(pair.watch) || pairedPlays.has(pair.play)) continue;
    playForWatch.set(pair.watch, pair.play);
    pairedPlays.add(pair.play);
  }

  const room = Math.max(MAX_REWATCHES_PER_EPISODE + 1 - existing.length, 0);
  const unpaired = uniquePlays
    .filter((_, index) => !pairedPlays.has(index))
    .sort((a, b) => b.watchedAt - a.watchedAt);
  // An episode not watched yet takes its earliest play as its first watch, so that play is
  // kept ahead of the newest rewatches.
  const added =
    existing.length === 0 && unpaired.length > room
      ? [...unpaired.slice(0, room - 1), unpaired[unpaired.length - 1]]
      : unpaired.slice(0, room);
  if (added.length === 0) return null;

  const usedIds = new Set(existing.map((watch) => watch.id));
  // A matched watch takes its play's date: the source's history is the record of when it was
  // watched (a ShowSeek date is often a whole-season mark), and it keeps its id.
  const merged = existing.map((watch, index) => {
    const play = playForWatch.get(index);
    return play === undefined ? watch : { id: watch.id, watchedAt: uniquePlays[play].watchedAt };
  });
  added.forEach((play) => {
    const baseId = getImportedWatchId(play, prefix);
    let id = baseId;
    for (let suffix = 2; usedIds.has(id); suffix += 1) id = `${baseId}-${suffix}`;
    usedIds.add(id);
    merged.push({ id, watchedAt: play.watchedAt });
  });
  return merged;
}
