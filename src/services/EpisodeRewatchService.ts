import { db } from '@/src/firebase/config';
import { episodeTrackingService } from '@/src/services/EpisodeTrackingService';
import { getEpisodeRewatchesRef } from '@/src/services/episodeRewatchRefs';
import { auditedGetDoc } from '@/src/services/firestoreReadAudit';
import {
  getSignedInUser,
  requireSignedInUser,
  rethrowFirestoreError,
} from '@/src/services/serviceSupport';
import {
  EPISODE_REWATCHES_COLLECTION,
  MAX_REWATCHES_PER_EPISODE,
  sanitizeShowRewatches,
  type EpisodeRewatchMap,
  type EpisodeWatch,
  type ShowRewatches,
} from '@/src/types/episodeRewatches';
import type { EpisodeTrackingMetadata, WatchedEpisode } from '@/src/types/episodeTracking';
import { diffRewatches, planEpisodeWatches } from '@/src/utils/episodeWatches';
import { raceWithTimeout } from '@/src/utils/timeout';
import { deleteField, doc, serverTimestamp, writeBatch } from 'firebase/firestore';

export class EpisodeRewatchLimitError extends Error {
  constructor() {
    super(`An episode can hold up to ${MAX_REWATCHES_PER_EPISODE + 1} watches`);
    this.name = 'EpisodeRewatchLimitError';
  }
}

export interface ApplyEpisodeWatchesParams {
  tvShowId: number;
  /** The episode's tracking entry, as last read. Its `watchedAt` is the first watch. */
  episode: WatchedEpisode;
  /** The show's tracking metadata, as last read. */
  metadata: EpisodeTrackingMetadata;
  /** The episode's stored rewatches, as last read. */
  currentRewatches: EpisodeRewatchMap | undefined;
  /** Every watch the episode should have afterwards (an empty list unwatches it). */
  nextWatches: readonly EpisodeWatch[];
  /** Bump the show's `lastUpdated`, as watching does (adding a watch, not editing one). */
  touchLastUpdated?: boolean;
}

/** Where a change left the episode. */
export type ApplyEpisodeWatchesResult = 'updated' | 'unwatched';

/**
 * Rewatches of episodes: watches after the first, one document per show. The first watch is the
 * episode's tracking entry, so everything that reads tracking is unaffected.
 * See docs/episode-rewatches-plan.md.
 */
class EpisodeRewatchService {
  async getShowRewatches(tvShowId: number): Promise<ShowRewatches> {
    const user = getSignedInUser();
    if (!user) return {};

    try {
      const snapshot = await raceWithTimeout(
        auditedGetDoc(getEpisodeRewatchesRef(user.uid, tvShowId), {
          path: `users/${user.uid}/${EPISODE_REWATCHES_COLLECTION}/${tvShowId}`,
          queryKey: 'episodeRewatchesByShow',
          callsite: 'EpisodeRewatchService.getShowRewatches',
        })
      );
      if (!snapshot.exists()) return {};
      return sanitizeShowRewatches(snapshot.data()?.episodes);
    } catch (error) {
      return rethrowFirestoreError('EpisodeRewatchService.getShowRewatches', error);
    }
  }

  /**
   * Puts back rewatches that unwatching deleted (Undo), keeping their ids, and flags the show.
   * The episodes must already be watched again.
   */
  async restoreRewatches(tvShowId: number, rewatches: ShowRewatches): Promise<void> {
    if (Object.keys(rewatches).length === 0) return;
    try {
      const user = requireSignedInUser();
      const batch = writeBatch(db);
      batch.set(
        getEpisodeRewatchesRef(user.uid, tvShowId),
        { episodes: rewatches, updatedAt: serverTimestamp() },
        { merge: true }
      );
      batch.set(
        doc(db, 'users', user.uid, 'episode_tracking', String(tvShowId)),
        { metadata: { hasRewatches: true } },
        { merge: true }
      );
      await raceWithTimeout(batch.commit());
    } catch (error) {
      rethrowFirestoreError('EpisodeRewatchService.restoreRewatches', error);
    }
  }

  /**
   * Writes an episode's watches. The earliest becomes the first watch (the tracking entry's
   * `watchedAt`) and the rest rewatches. When both documents change, additions go first and
   * removals last, so an interrupted change can leave a duplicate date but never loses one.
   */
  async applyEpisodeWatches({
    tvShowId,
    episode,
    metadata,
    currentRewatches,
    nextWatches,
    touchLastUpdated = false,
  }: ApplyEpisodeWatchesParams): Promise<ApplyEpisodeWatchesResult> {
    const plan = planEpisodeWatches(nextWatches);

    if (plan.firstWatchedAt === null) {
      // No watches left: the episode becomes unwatched, which also clears its rewatches.
      await episodeTrackingService.markEpisodeUnwatched(
        tvShowId,
        episode.seasonNumber,
        episode.episodeNumber
      );
      return 'unwatched';
    }

    if (Object.keys(plan.rewatches).length > MAX_REWATCHES_PER_EPISODE) {
      throw new EpisodeRewatchLimitError();
    }

    try {
      const user = requireSignedInUser();
      const episodeKey = `${episode.seasonNumber}_${episode.episodeNumber}`;
      const changes = diffRewatches(currentRewatches, plan.rewatches);
      const firstChanged = plan.firstWatchedAt !== episode.watchedAt;
      const hasRewatches = Object.keys(plan.rewatches).length > 0;
      const now = Date.now();

      const rewatchesRef = getEpisodeRewatchesRef(user.uid, tvShowId);
      const writeRewatches = (
        batch: ReturnType<typeof writeBatch>,
        episodeChanges: Record<string, unknown>
      ) =>
        batch.set(
          rewatchesRef,
          { episodes: { [episodeKey]: episodeChanges }, updatedAt: serverTimestamp() },
          { merge: true }
        );
      const removals = Object.fromEntries(changes.remove.map((id) => [id, deleteField()]));

      // 1. Additions, plus removals when the first watch stays put, with the show's flag.
      const additions: Record<string, unknown> = {
        ...changes.set,
        ...(firstChanged ? {} : removals),
      };
      const trackingMetadata: Record<string, unknown> = {
        ...(hasRewatches && !metadata.hasRewatches ? { hasRewatches: true } : {}),
        ...(touchLastUpdated ? { lastUpdated: now } : {}),
      };
      if (Object.keys(additions).length > 0 || Object.keys(trackingMetadata).length > 0) {
        const batch = writeBatch(db);
        if (Object.keys(additions).length > 0) {
          writeRewatches(batch, additions);
        }
        if (Object.keys(trackingMetadata).length > 0) {
          batch.set(
            doc(db, 'users', user.uid, 'episode_tracking', String(tvShowId)),
            { metadata: trackingMetadata },
            { merge: true }
          );
        }
        await raceWithTimeout(batch.commit());
      }

      if (!firstChanged) return 'updated';

      // 2. The new first watch.
      await episodeTrackingService.setEpisodeFirstWatchedAt(
        tvShowId,
        episode,
        plan.firstWatchedAt,
        { ...metadata, lastUpdated: touchLastUpdated ? now : metadata.lastUpdated }
      );

      // 3. Removals, last.
      if (changes.remove.length > 0) {
        const batch = writeBatch(db);
        writeRewatches(batch, removals);
        await raceWithTimeout(batch.commit());
      }
      return 'updated';
    } catch (error) {
      return rethrowFirestoreError('EpisodeRewatchService.applyEpisodeWatches', error);
    }
  }
}

export const episodeRewatchService = new EpisodeRewatchService();
