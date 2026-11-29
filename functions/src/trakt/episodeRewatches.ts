import { createHash } from 'node:crypto';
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
} from '../shared/episodeWatches';
import { getComparableMillis } from './transforms';
import { TRAKT_EPISODE_HISTORY_SHOWS_PER_RUN } from './constants';
import {
  TraktSyncError,
  type TraktEpisodePlay,
  type TraktHistoryItem,
  type TraktWatchedShow,
} from './types';

/**
 * Trakt plays into episode rewatches (see docs/trakt-episode-rewatches-plan.md). The import's
 * episode reconcile asks `planEpisodeImport` what to do with each episode, then writes rewatch
 * additions before the episode's first watch changes and removals last.
 */

/** A show's plays by episode key, for the episodes whose plays (history) are known. */
export function collectShowPlays(traktShow: TraktWatchedShow): Map<string, ImportedPlay[]> {
  const plays = new Map<string, ImportedPlay[]>();
  (Array.isArray(traktShow.seasons) ? traktShow.seasons : []).forEach((season) => {
    if (!season || typeof season.number !== 'number' || !Array.isArray(season.episodes)) return;
    season.episodes.forEach((episode) => {
      if (!episode || typeof episode.number !== 'number' || !Array.isArray(episode.history)) {
        return;
      }
      const episodePlays: ImportedPlay[] = [];
      episode.history.forEach((play) => {
        const watchedAt = play ? Date.parse(play.watched_at) : Number.NaN;
        if (!Number.isFinite(watchedAt)) return;
        episodePlays.push({ ...(typeof play.id === 'number' ? { id: play.id } : {}), watchedAt });
      });
      if (episodePlays.length > 0) {
        plays.set(`${season.number}_${episode.number}`, episodePlays);
      }
    });
  });
  return plays;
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
  /** The usual rule: Trakt's newer date replaces the episode's (one play, no rewatches). */
  | { kind: 'latest' }
  /** Nothing to write. */
  | { kind: 'keep' }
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
    };

/**
 * What an import does with one episode. Plays merge into the episode's watches when there is
 * more than one, or when the episode already has rewatches; then Trakt can never move the first
 * watch past its rewatches. An episode played once with no rewatches keeps the usual rule.
 */
export function planEpisodeImport(
  existingEpisode: Record<string, unknown> | undefined,
  storedRewatches: EpisodeRewatchMap | undefined,
  plays: readonly ImportedPlay[] | undefined
): EpisodeImportPlan {
  const localFirst = existingEpisode ? getComparableMillis(existingEpisode.watchedAt) : null;
  // Rewatches only count for a watched episode; others were left behind and get replaced.
  const localRewatches = localFirst !== null ? (storedRewatches ?? {}) : {};
  const hasLocalRewatches = Object.keys(localRewatches).length > 0;

  if (!plays || (plays.length < 2 && !hasLocalRewatches)) {
    return hasLocalRewatches ? { kind: 'keep' } : { kind: 'latest' };
  }

  const existing = localFirst !== null ? getEpisodeWatches(localFirst, localRewatches) : [];
  const merged = mergeImportedPlays(existing, plays);
  if (!merged) {
    // Every play matched a watch already there. An untracked episode can't get here.
    return { kind: 'keep' };
  }

  const plan = planEpisodeWatches(merged);
  const changes = diffRewatches(storedRewatches, plan.rewatches);
  return {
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

/** Writes a show's rewatch additions, for a show spanning pages: before its episodes change. */
export async function commitRewatchAdditions(
  db: FirebaseFirestore.Firestore,
  userId: string,
  showId: string,
  writes: ShowRewatchWrites
): Promise<void> {
  if (!hasRewatchSets(writes)) return;
  await getShowRewatchesRef(db, userId, showId).set(
    { episodes: writes.set, updatedAt: Timestamp.now() },
    { merge: true }
  );
}

/** Deletes rewatch ids that became first watches; written after everything else. */
export async function commitRewatchRemovals(
  db: FirebaseFirestore.Firestore,
  userId: string,
  removalsByShow: Map<string, Record<string, string[]>>
): Promise<void> {
  for (const [showId, removals] of removalsByShow) {
    const episodes: Record<string, Record<string, FieldValue>> = {};
    Object.entries(removals).forEach(([episodeKey, ids]) => {
      if (ids.length === 0) return;
      episodes[episodeKey] = Object.fromEntries(ids.map((id) => [id, FieldValue.delete()]));
    });
    if (Object.keys(episodes).length === 0) continue;
    await getShowRewatchesRef(db, userId, showId).set(
      { episodes, updatedAt: Timestamp.now() },
      { merge: true }
    );
  }
}

const hasRewatchedEpisode = (show: TraktWatchedShow) =>
  (show.seasons ?? []).some((season) =>
    (season?.episodes ?? []).some((episode) => (episode?.plays ?? 0) > 1)
  );

/**
 * A fingerprint of a show's play count per episode. A sync reads the show's play history again
 * only when it changes, which also catches a play moving between episodes (same total).
 */
export function getEpisodePlaysSignature(show: TraktWatchedShow): string {
  const counts: string[] = [];
  (show.seasons ?? []).forEach((season) =>
    (season?.episodes ?? []).forEach((episode) => {
      if (typeof season?.number === 'number' && typeof episode?.number === 'number') {
        counts.push(`${season.number}_${episode.number}:${episode.plays ?? 0}`);
      }
    })
  );
  return createHash('sha1').update(counts.sort().join(',')).digest('hex').slice(0, 16);
}

export interface EpisodeHistoryResult {
  /** Signatures (by Trakt show id) of the shows whose history is up to date, for next time. */
  reads: Record<string, string>;
  /**
   * Shows still waiting for a read (past the per-sync cap, or after a temporary failure). The
   * next sync runs the watched step for them even without new watch activity.
   */
  pending: boolean;
}

/**
 * For the account sync, which only gets play counts: reads the play history of shows with a
 * rewatched episode whose per-episode play counts changed since they were last read, and
 * attaches each episode's plays (`history`), as the ZIP import has them. An episode only gets
 * them when they're complete (a very long history is cut off at the pagination limit); otherwise
 * it keeps the usual latest-date rule. At most TRAKT_EPISODE_HISTORY_SHOWS_PER_RUN shows per
 * sync. A request Trakt rejects for one show skips that show until its play counts change; any
 * other failure (rate limit, network, server, sign-in) stops the reads and leaves the rest pending.
 */
export async function attachEpisodeHistory(
  shows: TraktWatchedShow[],
  previousReads: Record<string, string>,
  getHistory: (traktShowId: number) => Promise<TraktHistoryItem[]>
): Promise<EpisodeHistoryResult> {
  const reads: Record<string, string> = {};
  const toRead: { show: TraktWatchedShow; signature: string }[] = [];
  shows.forEach((show) => {
    const traktId = show?.show?.ids?.trakt;
    if (typeof traktId !== 'number' || traktId <= 0 || !hasRewatchedEpisode(show)) return;
    const key = String(traktId);
    const signature = getEpisodePlaysSignature(show);
    if (previousReads[key] === signature) {
      reads[key] = signature;
    } else {
      toRead.push({ show, signature });
    }
  });

  let read = 0;
  for (const { show, signature } of toRead) {
    if (read >= TRAKT_EPISODE_HISTORY_SHOWS_PER_RUN) break;
    const traktId = show.show.ids.trakt;
    let items: TraktHistoryItem[];
    try {
      read += 1;
      items = await getHistory(traktId);
    } catch (error) {
      // A request Trakt rejected for this show (e.g. 404). Account-wide failures (sign-in, a
      // locked account) and temporary ones stop the reads and leave the rest pending.
      if (error instanceof TraktSyncError && error.category === 'internal') {
        console.warn(`[TraktSync] Skipping episode play history for show ${traktId}:`, error);
        reads[String(traktId)] = signature;
        continue;
      }
      console.warn(`[TraktSync] Could not read episode play history for show ${traktId}:`, error);
      break;
    }

    const playsByEpisode = new Map<string, TraktEpisodePlay[]>();
    items.forEach((item) => {
      const season = item?.episode?.season;
      const number = item?.episode?.number;
      if (typeof season !== 'number' || typeof number !== 'number' || !item.watched_at) return;
      const key = `${season}_${number}`;
      const plays = playsByEpisode.get(key) ?? [];
      plays.push({
        ...(typeof item.id === 'number' ? { id: item.id } : {}),
        watched_at: item.watched_at,
      });
      playsByEpisode.set(key, plays);
    });
    (show.seasons ?? []).forEach((season) =>
      (season?.episodes ?? []).forEach((episode) => {
        const plays = playsByEpisode.get(`${season.number}_${episode.number}`);
        if (plays && plays.length >= (episode.plays ?? 0)) episode.history = plays;
      })
    );
    reads[String(traktId)] = signature;
  }

  const pending = toRead.some(({ show }) => !(String(show.show.ids.trakt) in reads));
  return { pending, reads };
}
