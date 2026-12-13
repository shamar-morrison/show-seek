/**
 * Shared TMDB lookups and Firestore writes for the chunked import callables
 * (IMDb, TV Time). Server-only: unlike `shared/`, nothing here is imported by the app.
 */
import * as admin from 'firebase-admin';
import { HttpsError } from 'firebase-functions/v2/https';
import {
  applyPlanToPagedList,
  commitPagedListWrites,
  planPagedListWrites,
  withPages,
  type ListItemChanges,
  type PagedList,
} from './listPagesAdmin';
import {
  buildEpisodeListItemKey,
  buildListItemKey,
  getLegacyListItemKey,
  hasExistingListItem,
  hasListItemByRef,
} from './shared/listItemKeys';
import { REVERSE_TRIAL_IMPORT_GRACE_MS, userHasPremiumAccess } from './reverseTrialAccess';
import { createSinglePageLayout } from './shared/listPages';
import { buildEpisodeEntryTitle } from './trakt/seasons';

const TMDB_BASE_URL = 'https://api.themoviedb.org/3';
const TMDB_REQUEST_TIMEOUT_MS = 15_000;
const TMDB_MAX_RATE_LIMIT_RETRIES = 3;

export const DEFAULT_LIST_NAMES = {
  alreadyWatched: 'Already Watched',
  currentlyWatching: 'Watching',
  dropped: 'Dropped',
  favorites: 'Favorites',
  watchlist: 'Should Watch',
} as const;

export const DEFAULT_LIST_IDS = new Set([
  'already-watched',
  'currently-watching',
  'dropped',
  'favorites',
  'watchlist',
]);

export interface TmdbMovieResult {
  genre_ids?: number[];
  id: number;
  poster_path: string | null;
  release_date?: string;
  title: string;
  vote_average?: number;
}

export interface TmdbTvResult {
  first_air_date?: string;
  genre_ids?: number[];
  id: number;
  name: string;
  poster_path: string | null;
  vote_average?: number;
}

export interface TmdbEpisodeResult {
  air_date?: string | null;
  episode_number: number;
  id: number;
  name: string;
  runtime?: number | null;
  season_number: number;
  show_id: number;
  still_path?: string | null;
  vote_average?: number;
}

export interface TmdbFindResponse {
  movie_results?: TmdbMovieResult[];
  person_results?: Record<string, unknown>[];
  tv_episode_results?: TmdbEpisodeResult[];
  tv_results?: TmdbTvResult[];
}

export interface TmdbTvDetails {
  first_air_date?: string;
  genre_ids?: number[];
  /** What TMDB's details endpoint actually returns (`genre_ids` is only on list results). */
  genres?: { id: number }[];
  id: number;
  name: string;
  poster_path: string | null;
  status?: string;
  vote_average?: number;
}

export type ResolvedListMedia =
  | { kind: 'movie'; value: TmdbMovieResult }
  | { kind: 'tv'; value: TmdbTvResult }
  /** One episode of `show`. Only Should Watch and custom lists take episodes. */
  | { kind: 'episode'; value: TmdbEpisodeResult; show: TmdbTvDetails };

/** A whole movie or show (what ratings, watches and the file imports deal in). */
export type ResolvedTitleMedia = Extract<ResolvedListMedia, { kind: 'movie' | 'tv' }>;

/**
 * The list entry for an episode, in the shape the app writes: keyed by the show's ID and the
 * episode's numbers, with the show's genres and poster, a combined "Show · S2E12 · Name" title
 * for app versions that predate episodes, and the episode's own name, still, rating, air date
 * and runtime.
 */
const buildEpisodeListPayload = (
  episode: TmdbEpisodeResult,
  show: TmdbTvDetails,
  addedAt: number
): Record<string, unknown> => {
  const episodeName = episode.name?.trim() ?? '';
  // The same title the Trakt sync saves, so imported and synced entries match.
  const title = buildEpisodeEntryTitle(
    show.name,
    episode.season_number,
    episode.episode_number,
    episodeName
  );
  const airDate = episode.air_date ?? '';
  const runtime =
    typeof episode.runtime === 'number' && episode.runtime > 0 ? episode.runtime : undefined;
  return {
    addedAt,
    episode_name: episodeName,
    episode_number: episode.episode_number,
    first_air_date: airDate,
    genre_ids: show.genre_ids ?? (show.genres ?? []).map((genre) => genre.id),
    id: show.id,
    media_type: 'episode',
    name: title,
    poster_path: show.poster_path ?? null,
    release_date: airDate,
    season_number: episode.season_number,
    show_name: show.name,
    still_path: episode.still_path ?? null,
    title,
    vote_average: episode.vote_average ?? 0,
    ...(runtime ? { episodeRuntimeMinutes: runtime, runtimeMinutes: runtime } : {}),
  };
};

export interface CachedListRecord {
  /** The list with its items merged across overflow pages. */
  list: PagedList;
  id: string;
  name: string;
  ref: FirebaseFirestore.DocumentReference;
}

export interface ImportWriteContext {
  db: FirebaseFirestore.Firestore;
  listCache: Map<string, CachedListRecord>;
  listNameCache: Map<string, string>;
  userId: string;
}

interface UserDocData {
  createdAt?: unknown;
  premium?: {
    isPremium?: boolean;
  };
}

/** Rejects unauthenticated and anonymous callers; returns the caller's uid. */
export function requireSignedInUser(auth: { token?: unknown; uid?: string } | undefined): string {
  const token = auth?.token as
    | { firebase?: { sign_in_provider?: string }; sign_in_provider?: string }
    | undefined;
  const signInProvider = token?.firebase?.sign_in_provider ?? token?.sign_in_provider;
  const userId = auth?.uid;

  if (!userId || signInProvider === 'anonymous') {
    throw new HttpsError('unauthenticated', 'Please sign in to continue.');
  }

  return userId;
}

export async function assertPremiumUser(
  db: FirebaseFirestore.Firestore,
  userId: string,
  message: string
): Promise<void> {
  const userDoc = await db.collection('users').doc(userId).get();
  const userData = userDoc.data() as UserDocData | undefined;

  // Paid or reverse trial; a trial that just ended still lets a running import finish.
  const hasAccess = await userHasPremiumAccess(db, userData, {
    graceMs: REVERSE_TRIAL_IMPORT_GRACE_MS,
  });
  if (!hasAccess) {
    throw new HttpsError('permission-denied', message);
  }
}

export async function createImportWriteContext(
  db: FirebaseFirestore.Firestore,
  userId: string
): Promise<ImportWriteContext> {
  const listCache = await loadUserListCache(db, userId);
  const listNameCache = new Map<string, string>();
  listCache.forEach((record) => {
    if (DEFAULT_LIST_IDS.has(record.id)) {
      return;
    }
    listNameCache.set(record.name.toLowerCase(), record.id);
  });

  return { db, listCache, listNameCache, userId };
}

async function loadUserListCache(
  db: FirebaseFirestore.Firestore,
  userId: string
): Promise<Map<string, CachedListRecord>> {
  const snapshot = await db.collection('users').doc(userId).collection('lists').get();
  const listCache = new Map<string, CachedListRecord>();
  const lists = await Promise.all(snapshot.docs.map((doc) => withPages(doc)));

  lists.forEach((list) => {
    listCache.set(list.ref.id, {
      id: list.ref.id,
      list,
      name: String(list.data.name ?? list.ref.id),
      ref: list.ref,
    });
  });

  return listCache;
}

export const normalizeListIdBase = (listName: string): string =>
  listName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'imported-list';

/**
 * Finds the user's custom list with this name (ignoring case) or creates it. A
 * `description` is written only on a list this creates; existing lists are never changed.
 */
export async function ensureCustomList(
  context: ImportWriteContext,
  listName: string,
  description?: string
): Promise<{ created: boolean; listId: string }> {
  const normalizedName = listName.trim().toLowerCase();
  const existingId = context.listNameCache.get(normalizedName);
  const trimmedDescription = description?.trim() || undefined;

  if (existingId) {
    return { created: false, listId: existingId };
  }

  const baseId = normalizeListIdBase(listName);
  let nextId = baseId;
  let attempt = 0;
  const lists = context.db.collection('users').doc(context.userId).collection('lists');
  let ref: FirebaseFirestore.DocumentReference;

  // create() fails if the id is taken (e.g. the user just made a list in the app), so an
  // existing list is never replaced; try the next suffix instead.
  for (;;) {
    while (DEFAULT_LIST_IDS.has(nextId) || context.listCache.has(nextId)) {
      attempt += 1;
      nextId = `${baseId}-${attempt}`;
    }
    ref = lists.doc(nextId);
    try {
      await ref.create({
        createdAt: Date.now(),
        isCustom: true,
        items: {},
        name: listName,
        ...(trimmedDescription ? { description: trimmedDescription } : {}),
      });
      break;
    } catch (error) {
      if (!isAlreadyExistsError(error) || attempt >= MAX_LIST_ID_ATTEMPTS) {
        throw error;
      }
      // Same name: another call (e.g. a retried chunk still running) just made this list. Reuse it.
      const existing = await ref.get();
      const existingData = existing.data();
      if (
        existingData &&
        String(existingData.name ?? '')
          .trim()
          .toLowerCase() === normalizedName
      ) {
        context.listCache.set(nextId, {
          id: nextId,
          // Just created by another call: no items yet worth merging.
          list: emptyPagedList(ref, existingData),
          name: String(existingData.name),
          ref,
        });
        context.listNameCache.set(normalizedName, nextId);
        return { created: false, listId: nextId };
      }
      attempt += 1;
      nextId = `${baseId}-${attempt}`;
    }
  }

  context.listCache.set(nextId, {
    id: nextId,
    list: emptyPagedList(ref, {
      createdAt: Date.now(),
      isCustom: true,
      items: {},
      name: listName,
      ...(trimmedDescription ? { description: trimmedDescription } : {}),
    }),
    name: listName,
    ref,
  });
  context.listNameCache.set(normalizedName, nextId);

  return { created: true, listId: nextId };
}

/**
 * Adds a movie, show or episode to a list. Never replaces an existing membership; returns
 * whether it wrote.
 */
export async function upsertListMembership(
  context: ImportWriteContext,
  listId: string,
  listName: string,
  addedAt: number,
  resolvedResult: ResolvedListMedia
): Promise<boolean> {
  const existingRecord = context.listCache.get(listId);
  const ref =
    existingRecord?.ref ??
    context.db.collection('users').doc(context.userId).collection('lists').doc(listId);
  const list = existingRecord?.list ?? emptyPagedList(ref, null);

  if (resolvedResult.kind === 'episode') {
    const { show, value: episode } = resolvedResult;
    const episodeRef = {
      episode_number: episode.episode_number,
      id: show.id,
      media_type: 'episode' as const,
      season_number: episode.season_number,
    };
    if (hasListItemByRef(list.items, episodeRef)) {
      return false;
    }
    // Episodes never have a legacy numeric key, so nothing else is cleared.
    return commitListMembership(context, listId, listName, ref, list, {
      set: {
        [buildEpisodeListItemKey(show.id, episode.season_number, episode.episode_number)]:
          removeUndefined(buildEpisodeListPayload(episode, show, addedAt)),
      },
    });
  }

  const mediaType = resolvedResult.kind === 'movie' ? 'movie' : 'tv';
  const itemKey = buildListItemKey(mediaType, resolvedResult.value.id);
  const legacyItemKey = getLegacyListItemKey(resolvedResult.value.id);

  if (hasExistingListItem(list.items, mediaType, resolvedResult.value.id)) {
    return false;
  }

  const basePayload =
    resolvedResult.kind === 'movie'
      ? {
          addedAt,
          genre_ids: resolvedResult.value.genre_ids,
          id: resolvedResult.value.id,
          media_type: mediaType,
          poster_path: resolvedResult.value.poster_path ?? null,
          release_date: resolvedResult.value.release_date ?? '',
          title: resolvedResult.value.title,
          vote_average: resolvedResult.value.vote_average ?? 0,
        }
      : {
          addedAt,
          first_air_date: resolvedResult.value.first_air_date ?? '',
          genre_ids: resolvedResult.value.genre_ids,
          id: resolvedResult.value.id,
          media_type: mediaType,
          name: resolvedResult.value.name,
          poster_path: resolvedResult.value.poster_path ?? null,
          release_date: resolvedResult.value.first_air_date ?? '',
          title: resolvedResult.value.name,
          vote_average: resolvedResult.value.vote_average ?? 0,
        };

  return commitListMembership(context, listId, listName, ref, list, {
    set: { [itemKey]: removeUndefined(basePayload) },
    ...(legacyItemKey in list.items ? { delete: [legacyItemKey] } : {}),
  });
}

/** Writes one membership change and keeps the cached list in step. Always returns true. */
async function commitListMembership(
  context: ImportWriteContext,
  listId: string,
  listName: string,
  ref: FirebaseFirestore.DocumentReference,
  list: PagedList,
  changes: ListItemChanges
): Promise<boolean> {
  // Large lists spill into overflow pages; the item goes wherever there's room.
  const plan = planPagedListWrites(list, changes);
  const now = Date.now();
  const storedName = String(list.data.name ?? listName);
  const listFields = { createdAt: list.data.createdAt ?? now, name: storedName, updatedAt: now };
  await commitPagedListWrites(context.db, list, plan, listFields, now);

  const nextList = applyPlanToPagedList(list, changes, plan);
  context.listCache.set(listId, {
    id: listId,
    list: { ...nextList, data: { ...nextList.data, ...listFields } },
    name: storedName,
    ref,
  });

  return true;
}

function emptyPagedList(
  ref: FirebaseFirestore.DocumentReference,
  data: FirebaseFirestore.DocumentData | null
): PagedList {
  return {
    data: data ?? {},
    duplicateDocKeys: [],
    exists: data !== null,
    items: {},
    layout: createSinglePageLayout(0),
    ref,
  };
}

/**
 * 'newer': replace an existing rating only when the incoming one is more recent (IMDb).
 * 'never': leave any existing rating untouched (TV Time).
 */
export type RatingConflictPolicy = 'newer' | 'never';

/**
 * Writes a season or episode rating doc (users/{uid}/ratings/{docId}) in the shape the
 * app's RatingService writes, unless one already exists. Returns whether it wrote.
 */
export async function insertDetailRatingIfAbsent(
  context: ImportWriteContext,
  docId: string,
  data: Record<string, unknown>
): Promise<boolean> {
  const ref = context.db.collection('users').doc(context.userId).collection('ratings').doc(docId);
  // A transaction, so a rating the user saves in the app meanwhile is never overwritten.
  return context.db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (snapshot.exists) {
      return false;
    }
    transaction.set(ref, { ...data, id: docId }, { merge: false });
    return true;
  });
}

export async function upsertMovieOrTvRating(
  context: ImportWriteContext,
  resolved: ResolvedTitleMedia,
  rating: { ratedAt: number; rating: number },
  policy: RatingConflictPolicy
): Promise<boolean> {
  const mediaType = resolved.kind;
  const mediaId = String(resolved.value.id);
  const ref = context.db
    .collection('users')
    .doc(context.userId)
    .collection('ratings')
    .doc(`${mediaType}-${mediaId}`);
  // A transaction, so a rating the user saves in the app meanwhile is never overwritten.
  return context.db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);

    if (snapshot.exists) {
      if (policy === 'never') {
        return false;
      }

      const existingData = snapshot.data() ?? {};
      if (typeof existingData.ratedAt === 'number' && existingData.ratedAt >= rating.ratedAt) {
        return false;
      }
    }

    transaction.set(
      ref,
      {
        id: mediaId,
        mediaType,
        posterPath: resolved.value.poster_path ?? null,
        ratedAt: rating.ratedAt,
        rating: rating.rating,
        releaseDate:
          resolved.kind === 'movie'
            ? (resolved.value.release_date ?? null)
            : (resolved.value.first_air_date ?? null),
        title: resolved.kind === 'movie' ? resolved.value.title : resolved.value.name,
      },
      { merge: false }
    );

    return true;
  });
}

const MAX_LIST_ID_ATTEMPTS = 50;

/** Firestore's ALREADY_EXISTS (gRPC code 6), as thrown by DocumentReference.create(). */
function isAlreadyExistsError(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  return code === 6 || code === 'already-exists' || code === 'ALREADY_EXISTS';
}

/** Writes one deterministic watch doc; a re-run with the same id is a no-op. */
export async function upsertMovieWatch(
  context: ImportWriteContext,
  movieId: number,
  watchDocId: string,
  watchedAt: number
): Promise<boolean> {
  const ref = context.db
    .collection('users')
    .doc(context.userId)
    .collection('watched_movies')
    .doc(String(movieId))
    .collection('watches')
    .doc(watchDocId);
  const snapshot = await ref.get();

  if (snapshot.exists) {
    return false;
  }

  await ref.set({
    movieId,
    watchedAt: admin.firestore.Timestamp.fromMillis(watchedAt),
  });
  return true;
}

export async function requestTmdb<T>(path: string, apiKey: string): Promise<T> {
  return (await fetchTmdb<T>(path, apiKey, false, 0)) as T;
}

/** Same as `requestTmdb`, but resolves to null on a 404 instead of throwing. */
export async function requestTmdbOrNull<T>(path: string, apiKey: string): Promise<T | null> {
  return fetchTmdb<T>(path, apiKey, true, 0);
}

async function fetchTmdb<T>(
  path: string,
  apiKey: string,
  allowNotFound: boolean,
  attempt: number
): Promise<T | null> {
  const separator = path.includes('?') ? '&' : '?';
  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort();
  }, TMDB_REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(
      `${TMDB_BASE_URL}${path}${separator}api_key=${encodeURIComponent(apiKey)}`,
      {
        signal: controller.signal,
      }
    );

    if (response.status === 429 && attempt < TMDB_MAX_RATE_LIMIT_RETRIES) {
      const retryAfter = Number(response.headers.get('retry-after') ?? 0);
      const delayMs = retryAfter > 0 ? retryAfter * 1000 : 500 * 2 ** attempt;
      clearTimeout(timeoutId);
      await wait(delayMs);
      return fetchTmdb<T>(path, apiKey, allowNotFound, attempt + 1);
    }

    if (allowNotFound && response.status === 404) {
      return null;
    }

    if (!response.ok) {
      throw new HttpsError('internal', `TMDB request failed with status ${response.status}`);
    }

    return (await response.json()) as T;
  } catch (error) {
    if (isAbortError(error)) {
      throw new HttpsError('unavailable', 'TMDB request timed out');
    }

    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}

export function removeUndefined<T extends Record<string, unknown>>(value: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(value).filter(([, entryValue]) => entryValue !== undefined)
  ) as Partial<T>;
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function isAbortError(error: unknown): boolean {
  return (
    (error instanceof Error && error.name === 'AbortError') ||
    (typeof error === 'object' &&
      error !== null &&
      'name' in error &&
      (error as { name?: string }).name === 'AbortError')
  );
}
