import * as admin from 'firebase-admin';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { planEpisodeWrites, readEpisodeTracking, stageEpisodeWrites } from '../episodePagesAdmin';
import { toMillis } from '../episodeRewatchImport';
import { EPISODE_REWATCHES_COLLECTION, sanitizeShowRewatches } from '../shared/episodeWatches';
import {
  planPagedListWrites,
  readPagedList,
  stagePagedListWrites,
  type PagedList,
} from '../listPagesAdmin';
import {
  buildEpisodeListItemKey,
  buildListItemKey,
  getLegacyListItemKey,
  hasExistingListItem,
} from '../shared/listItemKeys';
import {
  countsInRewatchSession,
  isInRewatchSessionScope,
  sanitizeRewatchSession,
} from '../shared/rewatchSession';
import { userHasPremiumAccess } from '../reverseTrialAccess';
import { STREMIO_MAX_FREE_LIST_ITEMS } from './constants';
import type { MappedTitle } from './tmdb';
import { hasActiveAddonToken } from './tokens';

export interface WatchWriteResult {
  outcome: 'written' | 'skipped_duplicate' | 'bad_token';
  listOutcome?: 'added' | 'already_present' | 'skipped_limit';
}

export const buildStremioWatchId = (movieId: number, receivedAt: number): string =>
  `stremio-${movieId}-${new Date(receivedAt).toISOString().slice(0, 10).replace(/-/g, '')}`;

const asMap = (value: unknown): Record<string, any> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, any>)
    : {};

const preferenceEnabled = (data: FirebaseFirestore.DocumentData, key: string): boolean =>
  typeof data.preferences?.[key] === 'boolean' ? data.preferences[key] : true;

function addListItem(
  transaction: FirebaseFirestore.Transaction,
  list: PagedList,
  name: string,
  item: Record<string, unknown> & { id: number; media_type: 'movie' | 'tv' },
  isPremium: boolean,
  receivedAt: number
): NonNullable<WatchWriteResult['listOutcome']> {
  // Every item, including those in a large list's overflow pages.
  const items = asMap(list.items);
  if (hasExistingListItem(items, item.media_type, item.id)) return 'already_present';
  // Count a legacy + canonical duplicate once, as the mobile list normalization does.
  const keys = new Set(
    Object.entries(items).map(([key, value]) =>
      (value?.media_type === 'movie' || value?.media_type === 'tv') && typeof value.id === 'number'
        ? buildListItemKey(value.media_type, value.id)
        : key
    )
  );
  if (!isPremium && keys.size >= STREMIO_MAX_FREE_LIST_ITEMS) return 'skipped_limit';

  const itemKey = buildListItemKey(item.media_type, item.id);
  const legacyKey = getLegacyListItemKey(item.id);
  const changes = {
    set: { [itemKey]: { ...item, addedAt: receivedAt } },
    ...(legacyKey in items ? { delete: [legacyKey] } : {}),
  };
  stagePagedListWrites(
    transaction,
    list,
    planPagedListWrites(list, changes),
    list.exists
      ? { updatedAt: receivedAt }
      : { name, createdAt: receivedAt, updatedAt: receivedAt },
    receivedAt
  );
  return 'added';
}

export async function writeStremioWatch(
  uid: string,
  tokenHash: string,
  title: MappedTitle,
  receivedAt: number
): Promise<WatchWriteResult> {
  const db = admin.firestore();
  const userRef = db.collection('users').doc(uid);
  return db.runTransaction(async (transaction): Promise<WatchWriteResult> => {
    const user = await transaction.get(userRef);
    if (!user.exists || !hasActiveAddonToken(user.data(), tokenHash))
      return { outcome: 'bad_token' };
    const userData = user.data()!;
    // Paid or reverse trial: the free-tier cap applies to neither.
    const isPremium = await userHasPremiumAccess(db, userData);
    const lists = userRef.collection('lists');

    if (title.kind === 'movie') {
      const movie = title.movie;
      const watches = userRef
        .collection('watched_movies')
        .doc(String(movie.id))
        .collection('watches');
      const watchRef = watches.doc(buildStremioWatchId(movie.id, receivedAt));
      if ((await transaction.get(watchRef)).exists) return { outcome: 'skipped_duplicate' };

      const autoAdd = preferenceEnabled(userData, 'autoAddToAlreadyWatched');
      const hasPreviousWatch = autoAdd ? !(await transaction.get(watches.limit(1))).empty : true;
      const alreadyWatched =
        autoAdd && !hasPreviousWatch
          ? await readPagedList(lists.doc('already-watched'), transaction)
          : null;
      const watchlist = preferenceEnabled(userData, 'autoRemoveFromShouldWatch')
        ? await readPagedList(lists.doc('watchlist'), transaction)
        : null;

      // All reads precede writes. A transaction retry sees concurrent watches/revocation.
      transaction.create(watchRef, {
        movieId: movie.id,
        watchedAt: Timestamp.fromMillis(receivedAt),
      });
      let listOutcome: WatchWriteResult['listOutcome'];
      if (alreadyWatched) {
        listOutcome = addListItem(
          transaction,
          alreadyWatched,
          'Already Watched',
          {
            id: movie.id,
            title: movie.title,
            poster_path: movie.poster_path,
            media_type: 'movie',
            vote_average: movie.vote_average,
            release_date: movie.release_date,
            genre_ids: movie.genres.map((genre) => genre.id),
            ...(movie.runtime !== null && movie.runtime > 0
              ? { runtimeMinutes: movie.runtime }
              : {}),
          },
          isPremium,
          receivedAt
        );
      }
      if (watchlist?.exists && hasExistingListItem(watchlist.items, 'movie', movie.id)) {
        // Removes the movie from the watchlist document and every overflow page.
        stagePagedListWrites(
          transaction,
          watchlist,
          planPagedListWrites(watchlist, {
            delete: [buildListItemKey('movie', movie.id), getLegacyListItemKey(movie.id)],
          }),
          { updatedAt: receivedAt },
          receivedAt
        );
      }
      return { outcome: 'written', ...(listOutcome ? { listOutcome } : {}) };
    }

    const { show, episode } = title;
    const trackingRef = userRef.collection('episode_tracking').doc(String(show.id));
    // Includes episodes in overflow pages (very long shows).
    const tracking = await readEpisodeTracking(trackingRef, transaction);
    const episodeKey = `${episode.season_number}_${episode.episode_number}`;
    if (Object.prototype.hasOwnProperty.call(tracking.items, episodeKey)) {
      // Already watched: logged again only as a rewatch in a running rewatch session, once.
      const session = sanitizeRewatchSession(asMap(tracking.data.metadata).rewatchSession);
      const firstWatchedAt = toMillis(asMap(tracking.items[episodeKey]).watchedAt);
      if (
        !session ||
        firstWatchedAt === null ||
        !isInRewatchSessionScope(session, episode.season_number)
      ) {
        return { outcome: 'skipped_duplicate' };
      }
      const rewatchRef = userRef.collection(EPISODE_REWATCHES_COLLECTION).doc(String(show.id));
      const rewatchDoc = await transaction.get(rewatchRef);
      const rewatches = sanitizeShowRewatches(rewatchDoc.data()?.episodes)[episodeKey];
      if (countsInRewatchSession(session, firstWatchedAt, rewatches)) {
        return { outcome: 'skipped_duplicate' };
      }

      transaction.set(
        rewatchRef,
        {
          // Never before the first watch, so it stays a rewatch.
          episodes: {
            [episodeKey]: { [`stremio-${receivedAt}`]: Math.max(receivedAt, firstWatchedAt) },
          },
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
      transaction.set(
        trackingRef,
        { metadata: { hasRewatches: true, lastUpdated: receivedAt } },
        { merge: true }
      );
      return { outcome: 'written' };
    }
    const watching = preferenceEnabled(userData, 'autoAddToWatching')
      ? await readPagedList(lists.doc('currently-watching'), transaction)
      : null;
    const watchlist = preferenceEnabled(userData, 'autoRemoveFromShouldWatch')
      ? await readPagedList(lists.doc('watchlist'), transaction)
      : null;

    stageEpisodeWrites(
      transaction,
      tracking,
      planEpisodeWrites(tracking, {
        set: {
          [episodeKey]: {
            episodeId: episode.id,
            tvShowId: show.id,
            seasonNumber: episode.season_number,
            episodeNumber: episode.episode_number,
            watchedAt: receivedAt,
            episodeName: episode.name,
            episodeAirDate: episode.air_date,
            ...(episode.runtime !== null && episode.runtime > 0
              ? { runtimeMinutes: episode.runtime }
              : {}),
          },
        },
      }),
      {
        metadata: { tvShowName: show.name, posterPath: show.poster_path, lastUpdated: receivedAt },
      },
      receivedAt
    );
    const listOutcome = watching
      ? addListItem(
          transaction,
          watching,
          'Watching',
          {
            id: show.id,
            title: show.name,
            name: show.name,
            poster_path: show.poster_path,
            media_type: 'tv',
            vote_average: show.vote_average,
            release_date: show.first_air_date,
            first_air_date: show.first_air_date,
            genre_ids: show.genres.map((genre) => genre.id),
          },
          isPremium,
          receivedAt
        )
      : undefined;
    const listedEpisodeKey = buildEpisodeListItemKey(
      show.id,
      episode.season_number,
      episode.episode_number
    );
    if (watchlist?.exists && listedEpisodeKey in asMap(watchlist.items)) {
      // The watched episode leaves Should Watch (document and every overflow page). Episodes
      // never have a legacy numeric key, so the show's entry is untouched.
      stagePagedListWrites(
        transaction,
        watchlist,
        planPagedListWrites(watchlist, { delete: [listedEpisodeKey] }),
        { updatedAt: receivedAt },
        receivedAt
      );
    }
    return { outcome: 'written', ...(listOutcome ? { listOutcome } : {}) };
  });
}
