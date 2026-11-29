import { createHash } from 'node:crypto';
import type { ImportedPlay } from '../shared/episodeWatches';
import { TRAKT_EPISODE_HISTORY_SHOWS_PER_RUN } from './constants';
import {
  TraktSyncError,
  type TraktEpisodePlay,
  type TraktHistoryItem,
  type TraktWatchedShow,
} from './types';

/**
 * Trakt plays for episode rewatches (see docs/trakt-episode-rewatches-plan.md): collecting each
 * episode's plays and reading show play history for the account sync. Planning and writing them
 * is shared with the file imports (../episodeRewatchImport.ts).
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
