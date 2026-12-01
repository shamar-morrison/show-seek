import { db } from '@/src/firebase/config';
import { getEpisodeRewatchesRef } from '@/src/services/episodeRewatchRefs';
import { requireSignedInUser, rethrowFirestoreError } from '@/src/services/serviceSupport';
import { sanitizeRewatchSession, type RewatchSession } from '@/src/utils/rewatchSession';
import { raceWithTimeout } from '@/src/utils/timeout';
import {
  deleteField,
  doc,
  runTransaction,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';

/** Rewatches to add, by episode key: watch id → when it was watched (epoch ms). */
export type SessionRewatchAdditions = Record<string, Record<string, number>>;

/** Rewatch ids to delete, by episode key. */
export type SessionRewatchRemovals = Record<string, string[]>;

const trackingRef = (userId: string, tvShowId: number) =>
  doc(db, 'users', userId, 'episode_tracking', String(tvShowId));

/**
 * Rewatch sessions (rewatching a show or a season): one field on the show's tracking document,
 * `metadata.rewatchSession`. Which episodes are rewatched comes from their watch dates, so only
 * the session itself and the rewatches it logs are written. See docs/season-rewatch-plan.md.
 */
class RewatchSessionService {
  /**
   * Starts a session, replacing any running one. The show moves to the top of Watch Progress
   * and, when `unhide` is set, comes back from Hidden.
   */
  async startSession(tvShowId: number, session: RewatchSession, unhide: boolean): Promise<void> {
    try {
      const user = requireSignedInUser();
      await raceWithTimeout(
        updateDoc(trackingRef(user.uid, tvShowId), {
          'metadata.rewatchSession': session,
          'metadata.lastUpdated': Date.now(),
          ...(unhide ? { 'metadata.hiddenFromProgress': false } : {}),
        })
      );
    } catch (error) {
      rethrowFirestoreError('RewatchSessionService.startSession', error);
    }
  }

  /**
   * Rewrites the session (a new start date). The whole session is written, so a session
   * stopped meanwhile on another device comes back as it was rather than as a whole-show one.
   */
  async updateSession(tvShowId: number, session: RewatchSession): Promise<void> {
    try {
      const user = requireSignedInUser();
      await raceWithTimeout(
        updateDoc(trackingRef(user.uid, tvShowId), { 'metadata.rewatchSession': session })
      );
    } catch (error) {
      rethrowFirestoreError('RewatchSessionService.updateSession', error);
    }
  }

  /**
   * Ends the session. Every rewatch it logged stays. With `onlyIfStartedAt` (clearing a session
   * found to have ended), only that session is removed: a newer one started meanwhile, on this
   * device or another, is left alone.
   */
  async endSession(tvShowId: number, options: { onlyIfStartedAt?: number } = {}): Promise<void> {
    try {
      const user = requireSignedInUser();
      const ref = trackingRef(user.uid, tvShowId);
      const { onlyIfStartedAt } = options;
      if (onlyIfStartedAt === undefined) {
        await raceWithTimeout(updateDoc(ref, { 'metadata.rewatchSession': deleteField() }));
        return;
      }
      await raceWithTimeout(
        runTransaction(db, async (transaction) => {
          const snapshot = await transaction.get(ref);
          const stored = sanitizeRewatchSession(snapshot.data()?.metadata?.rewatchSession);
          if (stored?.startedAt !== onlyIfStartedAt) return;
          transaction.update(ref, { 'metadata.rewatchSession': deleteField() });
        })
      );
    } catch (error) {
      rethrowFirestoreError('RewatchSessionService.endSession', error);
    }
  }

  /**
   * Adds rewatches to watched episodes in one write, flags the show as having rewatches and
   * bumps its `lastUpdated`, as Watch again does. Each new watch must be no earlier than the
   * episode's first watch (it stays a rewatch). With `endSession`, the session ends in the
   * same write (these rewatches finished it).
   */
  async addRewatches(
    tvShowId: number,
    additions: SessionRewatchAdditions,
    options: { endSession?: boolean } = {}
  ): Promise<void> {
    if (Object.keys(additions).length === 0 && !options.endSession) return;
    try {
      const user = requireSignedInUser();
      const batch = writeBatch(db);
      if (Object.keys(additions).length > 0) {
        batch.set(
          getEpisodeRewatchesRef(user.uid, tvShowId),
          { episodes: additions, updatedAt: serverTimestamp() },
          { merge: true }
        );
      }
      batch.set(
        trackingRef(user.uid, tvShowId),
        {
          metadata: {
            ...(Object.keys(additions).length > 0
              ? { hasRewatches: true, lastUpdated: Date.now() }
              : {}),
            ...(options.endSession ? { rewatchSession: deleteField() } : {}),
          },
        },
        { merge: true }
      );
      await raceWithTimeout(batch.commit());
    } catch (error) {
      rethrowFirestoreError('RewatchSessionService.addRewatches', error);
    }
  }

  /** Deletes rewatches (Undo of {@link addRewatches}) in one write. */
  async removeRewatches(tvShowId: number, removals: SessionRewatchRemovals): Promise<void> {
    const episodes = Object.fromEntries(
      Object.entries(removals)
        .filter(([, ids]) => ids.length > 0)
        .map(([episodeKey, ids]) => [
          episodeKey,
          Object.fromEntries(ids.map((id) => [id, deleteField()])),
        ])
    );
    if (Object.keys(episodes).length === 0) return;
    try {
      const user = requireSignedInUser();
      const batch = writeBatch(db);
      batch.set(
        getEpisodeRewatchesRef(user.uid, tvShowId),
        { episodes, updatedAt: serverTimestamp() },
        { merge: true }
      );
      await raceWithTimeout(batch.commit());
    } catch (error) {
      rethrowFirestoreError('RewatchSessionService.removeRewatches', error);
    }
  }
}

export const rewatchSessionService = new RewatchSessionService();
