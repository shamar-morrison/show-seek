import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import {
  EPISODE_REWATCHES_COLLECTION,
  diffRewatches,
  getEpisodeWatches,
  mergeImportedPlays,
  planEpisodeWatches,
  sanitizeShowRewatches,
  type EpisodeRewatchMap,
  type ImportedPlay,
  type ShowRewatches,
} from './shared/episodeWatches';

/**
 * Imported plays into episode rewatches, for every import that brings repeat plays (Trakt, TV
 * Time, Simkl). Each episode's plays go through `planEpisodeImport`; a show's rewatch changes
 * are written as one write (`buildRewatchDocWrite`) with its episodes. See
 * docs/trakt-episode-rewatches-plan.md and docs/file-import-episode-rewatches-plan.md.
 */

/** Epoch ms of a stored `watchedAt` (millis, Firestore Timestamp or date string), or null. */
export function toMillis(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const numeric = Number(value);
    if (Number.isFinite(numeric)) return numeric;
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? null : parsed;
  }
  if (value && typeof (value as { toMillis?: unknown }).toMillis === 'function') {
    const millis = (value as { toMillis: () => number }).toMillis();
    return Number.isFinite(millis) ? millis : null;
  }
  return null;
}

export const getShowRewatchesRef = (
  db: FirebaseFirestore.Firestore,
  userId: string,
  showId: string
) => db.collection('users').doc(userId).collection(EPISODE_REWATCHES_COLLECTION).doc(showId);

/** A show's stored rewatches; only read when its tracking document says it has some. */
export async function readShowRewatches(
  db: FirebaseFirestore.Firestore,
  userId: string,
  showId: string,
  hasRewatches: boolean
): Promise<ShowRewatches> {
  if (!hasRewatches) return {};
  const snapshot = await getShowRewatchesRef(db, userId, showId).get();
  return snapshot.exists ? sanitizeShowRewatches(snapshot.data()?.episodes) : {};
}

export type EpisodeImportPlan =
  /**
   * One play and no rewatches: the import's usual rule applies (Trakt: its newer date wins;
   * file imports: a new episode is added, one already in ShowSeek is left alone).
   */
  | { kind: 'usual' }
  /** Nothing to write; `overLimit` plays were left out of an episode already at the limit. */
  | { kind: 'keep'; overLimit: number }
  | {
      kind: 'merge';
      /** The new first watch, or null when it stays. */
      firstWatchedAt: number | null;
      /** Rewatches to add or re-date. */
      set: EpisodeRewatchMap;
      /** Rewatch ids to delete (written last). */
      remove: string[];
      /** Rewatches the plays added. */
      added: number;
      /** Plays left out because the episode reached the rewatch limit. */
      overLimit: number;
    };

/**
 * What an import does with one episode. Plays merge into the episode's watches when there is
 * more than one, or when the episode already has rewatches; then an import can never move the
 * first watch past its rewatches. An episode played once with no rewatches keeps the usual rule.
 * New rewatches are named `<prefix>-<play id>` (or `<prefix>-t<ms>`).
 */
export function planEpisodeImport(
  existingEpisode: Record<string, unknown> | undefined,
  storedRewatches: EpisodeRewatchMap | undefined,
  plays: readonly ImportedPlay[] | undefined,
  prefix: string
): EpisodeImportPlan {
  const localFirst = existingEpisode ? toMillis(existingEpisode.watchedAt) : null;
  // Rewatches only count for a watched episode; others were left behind and get replaced.
  const localRewatches = localFirst !== null ? (storedRewatches ?? {}) : {};
  const hasLocalRewatches = Object.keys(localRewatches).length > 0;

  if (!plays || (plays.length < 2 && !hasLocalRewatches)) {
    return hasLocalRewatches ? { kind: 'keep', overLimit: 0 } : { kind: 'usual' };
  }

  const existing = localFirst !== null ? getEpisodeWatches(localFirst, localRewatches) : [];
  const distinctPlays = new Set(
    plays
      .filter((play) => Number.isFinite(play.watchedAt) && play.watchedAt > 0)
      .map((play) => play.watchedAt)
  ).size;
  const merged = mergeImportedPlays(existing, plays, prefix);
  if (!merged) {
    // Every play matched a watch already there, or the episode is already at the rewatch
    // limit (its extra plays are counted). An untracked episode can't get here.
    return { kind: 'keep', overLimit: Math.max(0, distinctPlays - existing.length) };
  }

  const plan = planEpisodeWatches(merged);
  const changes = diffRewatches(storedRewatches, plan.rewatches);
  return {
    overLimit: Math.max(0, Math.max(existing.length, distinctPlays) - merged.length),
    // Rewatches gained: an episode not watched yet takes its first watch from the plays too.
    added: merged.length - Math.max(existing.length, 1),
    firstWatchedAt: plan.firstWatchedAt !== localFirst ? plan.firstWatchedAt : null,
    kind: 'merge',
    remove: changes.remove,
    set: changes.set,
  };
}

/** Rewatch writes for one show, by episode key. */
export interface ShowRewatchWrites {
  set: ShowRewatches;
  remove: Record<string, string[]>;
}

export const hasRewatchSets = (writes: ShowRewatchWrites) => Object.keys(writes.set).length > 0;

/**
 * A show's rewatch changes as one merge write (additions and removals), or null when there are
 * none. Committed with the show's episode tracking, so the two never disagree.
 */
export function buildRewatchDocWrite(
  writes: ShowRewatchWrites
): FirebaseFirestore.DocumentData | null {
  const episodes: Record<string, Record<string, number | FieldValue>> = {};
  Object.entries(writes.set).forEach(([episodeKey, watches]) => {
    episodes[episodeKey] = { ...watches };
  });
  Object.entries(writes.remove).forEach(([episodeKey, ids]) => {
    ids.forEach((id) => {
      episodes[episodeKey] = { ...episodes[episodeKey], [id]: FieldValue.delete() };
    });
  });
  if (Object.keys(episodes).length === 0) return null;
  return { episodes, updatedAt: Timestamp.now() };
}
