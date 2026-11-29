let store: Map<string, Record<string, unknown>>;
const firestoreFn: jest.Mock = jest.fn();
const mockDefineSecret = jest.fn(() => ({
  value: () => 'test-secret',
}));
const mockEnqueue = jest.fn();

jest.mock(
  'firebase-functions/params',
  () => ({
    defineSecret: mockDefineSecret,
  }),
  { virtual: true }
);

jest.mock(
  'firebase-admin/functions',
  () => ({
    getFunctions: jest.fn(() => ({
      taskQueue: jest.fn(() => ({
        enqueue: mockEnqueue,
      })),
    })),
  }),
  { virtual: true }
);

class MockTimestamp {
  constructor(readonly millis: number) {}

  static fromDate(date: Date): MockTimestamp {
    return new MockTimestamp(date.getTime());
  }

  static fromMillis(millis: number): MockTimestamp {
    return new MockTimestamp(millis);
  }

  static now(): MockTimestamp {
    return new MockTimestamp(Date.now());
  }

  toDate(): Date {
    return new Date(this.millis);
  }

  toMillis(): number {
    return this.millis;
  }
}

function cloneValue(val: unknown): unknown {
  if (val instanceof MockTimestamp) {
    return MockTimestamp.fromMillis(val.toMillis());
  }
  if (Array.isArray(val)) {
    return val.map(cloneValue);
  }
  if (val && typeof val === 'object') {
    const copy: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val)) {
      copy[k] = cloneValue(v);
    }
    return copy;
  }
  return val;
}

class MockDocSnapshot {
  constructor(
    readonly ref: MockDocRef,
    private readonly value: Record<string, unknown> | undefined
  ) {}

  get exists() {
    return this.value !== undefined;
  }

  get id() {
    return this.ref.id;
  }

  data() {
    return this.value ? (cloneValue(this.value) as Record<string, unknown>) : undefined;
  }
}

class MockDocRef {
  constructor(
    readonly path: string,
    private readonly backingStore: Map<string, Record<string, unknown>>
  ) {}

  get id() {
    return this.path.split('/').pop() ?? '';
  }

  collection(name: string) {
    return new MockCollectionRef(`${this.path}/${name}`, this.backingStore);
  }

  async get() {
    return new MockDocSnapshot(this, this.backingStore.get(this.path));
  }

  async set(value: Record<string, unknown>, options?: { merge?: boolean }) {
    const existing = this.backingStore.get(this.path);
    if (options?.merge && existing) {
      this.backingStore.set(this.path, deepMerge(existing, value));
    } else {
      this.backingStore.set(this.path, cloneValue(value) as Record<string, unknown>);
    }
  }
}

const isDeleteSentinel = (value: unknown) =>
  value === '__deleteField__' ||
  value === 'FIELD_DELETE' ||
  (typeof value === 'object' &&
    value !== null &&
    (value as { _methodName?: string })._methodName === 'FieldValue.delete');

const isPlainMap = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  !(value instanceof MockTimestamp);

/** Firestore's merge: nested maps merge at every level; delete sentinels remove fields. */
function deepMerge(
  existing: Record<string, unknown>,
  value: Record<string, unknown>
): Record<string, unknown> {
  const merged = { ...existing };
  Object.entries(value).forEach(([key, next]) => {
    if (isDeleteSentinel(next)) {
      delete merged[key];
    } else if (isPlainMap(next) && isPlainMap(existing[key])) {
      merged[key] = deepMerge(existing[key] as Record<string, unknown>, next);
    } else {
      merged[key] = cloneValue(next);
    }
  });
  return merged;
}

class MockCollectionRef {
  constructor(
    readonly path: string,
    private readonly backingStore: Map<string, Record<string, unknown>>
  ) {}

  doc(id: string) {
    return new MockDocRef(`${this.path}/${id}`, this.backingStore);
  }

  async get() {
    const docs = [...this.backingStore.entries()]
      .filter(([path]) => isDirectChildDocPath(this.path, path))
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([path, value]) => new MockDocSnapshot(new MockDocRef(path, this.backingStore), value));

    return {
      docs,
      empty: docs.length === 0,
      size: docs.length,
    };
  }
}

class MockWriteBatch {
  static maxOperationsInBatch = 0;
  static totalBatchesCommitted = 0;

  private readonly operations: Array<() => Promise<void>> = [];

  static resetStats() {
    MockWriteBatch.maxOperationsInBatch = 0;
    MockWriteBatch.totalBatchesCommitted = 0;
  }

  set(docRef: MockDocRef, data: Record<string, unknown>, options?: { merge?: boolean }) {
    this.operations.push(async () => {
      await docRef.set(data, options);
    });
    return this;
  }

  delete(docRef: MockDocRef) {
    this.operations.push(async () => {
      store.delete(docRef.path);
    });
    return this;
  }

  async commit() {
    MockWriteBatch.totalBatchesCommitted += 1;
    MockWriteBatch.maxOperationsInBatch = Math.max(
      MockWriteBatch.maxOperationsInBatch,
      this.operations.length
    );

    // Hard fail if batch exceeds Firestore's 500 limit
    if (this.operations.length > 500) {
      throw new Error(`Firestore batch limit exceeded: ${this.operations.length} operations in a single batch`);
    }

    for (const op of this.operations) {
      await op();
    }
  }
}

function isDirectChildDocPath(collectionPath: string, docPath: string): boolean {
  if (!docPath.startsWith(`${collectionPath}/`)) {
    return false;
  }
  const relative = docPath.slice(collectionPath.length + 1);
  return !relative.includes('/');
}

const mockFirestore = {
  batch: () => new MockWriteBatch(),
  collection: (name: string) => new MockCollectionRef(name, store),
  doc: (path: string) => new MockDocRef(path, store),
};

firestoreFn.mockImplementation(() => mockFirestore);

jest.mock(
  'firebase-admin',
  () => ({
    auth: jest.fn(() => ({
      verifyIdToken: jest.fn(),
    })),
    firestore: firestoreFn,
    initializeApp: jest.fn(),
  }),
  { virtual: true }
);

jest.mock(
  'firebase-admin/firestore',
  () => ({
    FieldValue: {
      delete: jest.fn(() => 'FIELD_DELETE'),
      serverTimestamp: jest.fn(() => 'SERVER_TIMESTAMP'),
    },
    Timestamp: MockTimestamp,
  }),
  { virtual: true }
);

import {
  reconcileCustomListsFromZip,
  syncTraktZipImport,
} from '../../functions/src/trakt/zipSync';
import type { AggregatedTraktData } from '../../functions/src/trakt/zipAggregator';

describe('Trakt Zip Sync Orchestrator (Stage 2)', () => {
  const userId = 'test-user-123';

  beforeEach(() => {
    store = new Map<string, Record<string, unknown>>();
    MockWriteBatch.resetStats();
    firestoreFn.mockImplementation(() => mockFirestore);
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ id: 1396, name: 'Breaking Bad' }),
    }) as any;
  });

  describe('reconcileCustomListsFromZip', () => {
    it('reconciles custom lists from local zip data with zero HTTP calls', async () => {
      const customListsData = [
        {
          items: [
            {
              id: 157336,
              listed_at: '2023-01-01T12:00:00.000Z',
              movie: {
                ids: { imdb: 'tt0816692', slug: 'interstellar-2014', tmdb: 157336, trakt: 100 },
                title: 'Interstellar',
                year: 2014,
              },
              rank: 1,
              type: 'movie' as const,
            },
          ],
          list: {
            created_at: '2023-01-01T00:00:00.000Z',
            description: 'Favorite space movies',
            ids: { slug: 'space-movies', trakt: 901 },
            name: 'Space Movies',
            privacy: 'public' as const,
            updated_at: '2023-01-02T00:00:00.000Z',
          },
        },
      ];

      const result = await reconcileCustomListsFromZip(userId, customListsData);

      expect(result.changedCount).toBe(1);
      expect(result.customLists).toEqual({
        '901': {
          slug: 'space-movies',
          updatedAt: '2023-01-02T00:00:00.000Z',
        },
      });
      expect(result.listsToEnrich).toContain('trakt_901');

      const savedDoc = store.get(`users/${userId}/lists/trakt_901`);
      expect(savedDoc).toBeDefined();
      expect(savedDoc?.name).toBe('Space Movies');
      expect(savedDoc?.isCustom).toBe(true);
      expect(savedDoc?.traktId).toBe(901);
      expect(savedDoc?.items).toBeDefined();
      const items = savedDoc?.items as Record<string, unknown>;
      expect(items['movie-157336']).toBeDefined();
    });
  });

  describe('syncTraktZipImport', () => {
    it('reconciles movies, shows, episodes, ratings, watchlist, favorites, and writes granular watch documents', async () => {
      const mockZipData: AggregatedTraktData = {
        customLists: [
          {
            items: [
              {
                id: 27205,
                listed_at: '2023-01-01T00:00:00.000Z',
                movie: { ids: { slug: 'inception-2010', tmdb: 27205, trakt: 16662 }, title: 'Inception', year: 2010 },
                rank: 1,
                type: 'movie',
              },
            ],
            list: {
              created_at: '2023-01-01T00:00:00.000Z',
              description: 'Nolan List',
              ids: { slug: 'nolan-movies', trakt: 501 },
              name: 'Nolan Movies',
              privacy: 'public',
              updated_at: '2023-01-01T00:00:00.000Z',
            },
          },
        ],
        favorites: [
          {
            id: 278,
            listed_at: '2023-01-01T10:00:00.000Z',
            movie: { ids: { slug: 'the-shawshank-redemption-1994', tmdb: 278, trakt: 300 }, title: 'The Shawshank Redemption', year: 1994 },
            rank: 1,
            type: 'movie',
          },
        ],
        ratings: [
          {
            movie: { ids: { slug: 'the-shawshank-redemption-1994', tmdb: 278, trakt: 300 }, title: 'The Shawshank Redemption', year: 1994 },
            rated_at: '2023-01-01T12:00:00.000Z',
            rating: 10,
            type: 'movie',
          },
          {
            rated_at: '2023-01-02T12:00:00.000Z',
            rating: 9,
            show: { ids: { slug: 'breaking-bad', tmdb: 1396, trakt: 1388 }, title: 'Breaking Bad', year: 2008 },
            type: 'show',
          },
        ],
        stats: {
          customLists: 1,
          episodes: 2,
          favorites: 1,
          movieWatches: 2,
          movies: 1,
          ratings: 2,
          shows: 1,
          watchlistItems: 1,
        },
        watchedMovieEvents: [
          {
            docId: 'trakt-278-1672574400000',
            movieId: 278,
            title: 'The Shawshank Redemption',
            watchedAt: 1672574400000,
          },
          {
            docId: 'trakt-278-1688212800000',
            movieId: 278,
            title: 'The Shawshank Redemption',
            watchedAt: 1688212800000,
          },
        ],
        watchedMovies: [
          {
            last_updated_at: '2023-07-01T12:00:00.000Z',
            last_watched_at: '2023-07-01T12:00:00.000Z',
            movie: { ids: { tmdb: 278, slug: 'the-shawshank-redemption-1994', trakt: 300 }, title: 'The Shawshank Redemption', year: 1994 },
            plays: 2,
          },
        ],
        watchedShows: [
          {
            last_updated_at: '2023-01-02T10:00:00.000Z',
            last_watched_at: '2023-01-02T10:00:00.000Z',
            plays: 2,
            seasons: [
              {
                episodes: [
                  { last_watched_at: '2023-01-01T10:00:00.000Z', number: 1, plays: 1 },
                  { last_watched_at: '2023-01-02T10:00:00.000Z', number: 2, plays: 1 },
                ],
                number: 1,
              },
            ],
            show: { ids: { slug: 'breaking-bad', tmdb: 1396, trakt: 1388 }, title: 'Breaking Bad', year: 2008 },
          },
        ],
        watchlist: [
          {
            id: 872585,
            listed_at: '2023-08-01T10:00:00.000Z',
            movie: { ids: { slug: 'oppenheimer-2023', tmdb: 872585, trakt: 7890 }, title: 'Oppenheimer', year: 2023 },
            rank: 1,
            type: 'movie',
          },
        ],
      };

      const result = await syncTraktZipImport(userId, mockZipData);

      // 1. Verify flat per-category counts returned in result
      expect(result).toEqual({
        customListsSynced: 1,
        episodeRewatchesSynced: 0,
        episodesSynced: 2,
        favoritesSynced: 1,
        listsToEnrich: expect.arrayContaining(['already-watched', 'watchlist', 'favorites', 'trakt_501']),
        moviesSynced: 1,
        movieWatchesSynced: 2,
        ratingsSynced: 2,
        showsSynced: 1,
        watchlistSynced: 1,
      });

      // 2. Verify granular movie watch documents in users/{uid}/watched_movies/{movieId}/watches/
      const watchDoc1 = store.get(`users/${userId}/watched_movies/278/watches/trakt-278-1672574400000`);
      expect(watchDoc1).toBeDefined();
      expect(watchDoc1?.movieId).toBe(278);

      const watchDoc2 = store.get(`users/${userId}/watched_movies/278/watches/trakt-278-1688212800000`);
      expect(watchDoc2).toBeDefined();
      expect(watchDoc2?.movieId).toBe(278);

      // 3. Verify already-watched list
      const alreadyWatched = store.get(`users/${userId}/lists/already-watched`);
      expect(alreadyWatched).toBeDefined();
      const awItems = alreadyWatched?.items as Record<string, unknown>;
      expect(awItems['movie-278']).toBeDefined();
      expect(awItems['tv-1396']).toBeDefined();

      // 4. Verify episode tracking document
      const episodeDoc = store.get(`users/${userId}/episode_tracking/1396`);
      expect(episodeDoc).toBeDefined();
      const episodes = episodeDoc?.episodes as Record<string, unknown>;
      expect(episodes['1_1']).toBeDefined();
      expect(episodes['1_2']).toBeDefined();

      // 5. Verify ratings documents
      const movieRating = store.get(`users/${userId}/ratings/movie-278`);
      expect(movieRating).toBeDefined();
      expect(movieRating?.rating).toBe(10);

      const showRating = store.get(`users/${userId}/ratings/tv-1396`);
      expect(showRating).toBeDefined();
      expect(showRating?.rating).toBe(9);

      // 6. Verify watchlist and favorites
      const watchlist = store.get(`users/${userId}/lists/watchlist`);
      expect(watchlist).toBeDefined();
      const wlItems = watchlist?.items as Record<string, unknown>;
      expect(wlItems['movie-872585']).toBeDefined();

      const favorites = store.get(`users/${userId}/lists/favorites`);
      expect(favorites).toBeDefined();
      const favItems = favorites?.items as Record<string, unknown>;
      expect(favItems['movie-278']).toBeDefined();
    });

    it('chunks granular movie watch writes into sequential batches of 400 when more than 500 watch events exist', async () => {
      const TOTAL_WATCHES = 1050;
      const watchedMovieEvents = [];

      for (let i = 1; i <= TOTAL_WATCHES; i += 1) {
        const movieId = 1000 + (i % 50);
        const watchedAt = 1600000000000 + i * 1000;
        watchedMovieEvents.push({
          docId: `trakt-${movieId}-${watchedAt}`,
          movieId,
          title: `Movie ${movieId}`,
          watchedAt,
        });
      }

      const zipDataWithHeavyWatches: Partial<AggregatedTraktData> = {
        watchedMovieEvents,
      };

      const result = await syncTraktZipImport(userId, zipDataWithHeavyWatches);

      expect(result.movieWatchesSynced).toBe(TOTAL_WATCHES);

      // Verify that batching chunked properly without exceeding Firestore's 500 limit:
      // 1,050 items with BATCH_SIZE = 400 -> 3 batches (400, 400, 250)
      expect(MockWriteBatch.maxOperationsInBatch).toBeLessThanOrEqual(400);
      expect(MockWriteBatch.maxOperationsInBatch).toBe(400);

      // Check random sample of watch documents to confirm they were persisted
      const sample1 = store.get(`users/${userId}/watched_movies/${1000 + (1 % 50)}/watches/trakt-${1000 + (1 % 50)}-${1600000000000 + 1000}`);
      expect(sample1).toBeDefined();

      const sampleLast = store.get(`users/${userId}/watched_movies/${1000 + (TOTAL_WATCHES % 50)}/watches/trakt-${1000 + (TOTAL_WATCHES % 50)}-${1600000000000 + TOTAL_WATCHES * 1000}`);
      expect(sampleLast).toBeDefined();
    });

    it('applies recency-based conflict resolution when overlapping data exists', async () => {
      // Pre-seed a newer local rating for movie-278
      const newerLocalRatedAt = new MockTimestamp(Date.parse('2024-01-01T00:00:00.000Z'));
      store.set(`users/${userId}/ratings/movie-278`, {
        id: '278',
        mediaType: 'movie',
        ratedAt: newerLocalRatedAt,
        rating: 6,
        title: 'The Shawshank Redemption',
      });

      // Zip import contains an older rating (from 2022) with rating: 10
      const zipDataWithOlderRating: Partial<AggregatedTraktData> = {
        ratings: [
          {
            movie: { ids: { slug: 'the-shawshank-redemption-1994', tmdb: 278, trakt: 300 }, title: 'The Shawshank Redemption', year: 1994 },
            rated_at: '2022-01-01T00:00:00.000Z',
            rating: 10,
            type: 'movie',
          },
        ],
      };

      await syncTraktZipImport(userId, zipDataWithOlderRating);

      // Newer local rating (6) should NOT be overwritten by older zip rating (10)
      const movieRating = store.get(`users/${userId}/ratings/movie-278`);
      expect(movieRating?.rating).toBe(6);
    });

    it('overwrites older local rating when zip data contains a newer rating', async () => {
      // Pre-seed an older local rating for movie-278
      const olderLocalRatedAt = new MockTimestamp(Date.parse('2020-01-01T00:00:00.000Z'));
      store.set(`users/${userId}/ratings/movie-278`, {
        id: '278',
        mediaType: 'movie',
        ratedAt: olderLocalRatedAt,
        rating: 6,
        title: 'The Shawshank Redemption',
      });

      // Zip import contains a newer rating (from 2024) with rating: 10
      const zipDataWithNewerRating: Partial<AggregatedTraktData> = {
        ratings: [
          {
            movie: { ids: { slug: 'the-shawshank-redemption-1994', tmdb: 278, trakt: 300 }, title: 'The Shawshank Redemption', year: 1994 },
            rated_at: '2024-06-01T00:00:00.000Z',
            rating: 10,
            type: 'movie',
          },
        ],
      };

      await syncTraktZipImport(userId, zipDataWithNewerRating);

      // Older local rating (6) SHOULD be updated to newer zip rating (10)
      const movieRating = store.get(`users/${userId}/ratings/movie-278`);
      expect(movieRating?.rating).toBe(10);
    });

    it('enrolls lists in listsToEnrich when they already have needsEnrichment: true even with 0 new items', async () => {
      // Pre-seed already-watched with needsEnrichment: true and matching item
      const watchedAt = new MockTimestamp(Date.parse('2024-01-01T00:00:00.000Z'));
      store.set(`users/${userId}/lists/already-watched`, {
        id: 'already-watched',
        items: {
          'movie-278': {
            addedAt: watchedAt,
            id: 278,
            media_type: 'movie',
            title: 'The Shawshank Redemption',
          },
        },
        metadata: {
          itemCount: 1,
          needsEnrichment: true,
        },
        name: 'Already Watched',
      });

      // Zip import contains the identical item (addedOrUpdatedCount will be 0)
      const zipDataWithIdenticalMovie: Partial<AggregatedTraktData> = {
        watchedMovies: [
          {
            last_updated_at: '2024-01-01T00:00:00.000Z',
            last_watched_at: '2024-01-01T00:00:00.000Z',
            movie: { ids: { slug: 'the-shawshank-redemption-1994', tmdb: 278, trakt: 300 }, title: 'The Shawshank Redemption', year: 1994 },
            plays: 1,
          },
        ],
      };

      const result = await syncTraktZipImport(userId, zipDataWithIdenticalMovie);

      // Should still be enqueued for enrichment because it needs enrichment
      expect(result.listsToEnrich).toContain('already-watched');
    });

    it('does not re-enroll lists in listsToEnrich when they are already fully enriched (needsEnrichment: false) and 0 new items are added', async () => {
      // Pre-seed already-watched with needsEnrichment: false and matching item
      const watchedAt = new MockTimestamp(Date.parse('2024-01-01T00:00:00.000Z'));
      store.set(`users/${userId}/lists/already-watched`, {
        id: 'already-watched',
        items: {
          'movie-278': {
            addedAt: watchedAt,
            id: 278,
            media_type: 'movie',
            poster_path: '/poster.jpg',
            release_date: '1994-01-01',
            title: 'The Shawshank Redemption',
          },
        },
        metadata: {
          itemCount: 1,
          needsEnrichment: false,
        },
        name: 'Already Watched',
      });

      // Zip import contains the identical item (addedOrUpdatedCount will be 0)
      const zipDataWithIdenticalMovie: Partial<AggregatedTraktData> = {
        watchedMovies: [
          {
            last_updated_at: '2024-01-01T00:00:00.000Z',
            last_watched_at: '2024-01-01T00:00:00.000Z',
            movie: { ids: { slug: 'the-shawshank-redemption-1994', tmdb: 278, trakt: 300 }, title: 'The Shawshank Redemption', year: 1994 },
            plays: 1,
          },
        ],
      };

      const result = await syncTraktZipImport(userId, zipDataWithIdenticalMovie);

      // Should NOT be enqueued for enrichment because it is already enriched
      expect(result.listsToEnrich).not.toContain('already-watched');
    });

    it('handles empty or partial aggregated input gracefully without throwing', async () => {
      const emptyZipData: Partial<AggregatedTraktData> = {};

      const result = await syncTraktZipImport(userId, emptyZipData);

      expect(result).toEqual({
        customListsSynced: 0,
        episodeRewatchesSynced: 0,
        episodesSynced: 0,
        favoritesSynced: 0,
        listsToEnrich: [],
        moviesSynced: 0,
        movieWatchesSynced: 0,
        ratingsSynced: 0,
        showsSynced: 0,
        watchlistSynced: 0,
      });
    });
  });
});

describe('Trakt ZIP import: episode rewatches', () => {
  const userId = 'rewatch-user';
  const trackingPath = `users/${userId}/episode_tracking/124364`;
  const rewatchPath = `users/${userId}/episode_rewatches/124364`;
  const ms = (iso: string) => Date.parse(iso);

  // FROM S1E1 and S1E2 as a real Trakt export has them (history ids are unique per play).
  const fromShow = (s1e1Plays = FROM_S1E1_PLAYS) => ({
    last_updated_at: '2026-02-06T20:07:00.000Z',
    last_watched_at: '2026-02-06T20:07:00.000Z',
    plays: s1e1Plays.length + 1,
    seasons: [
      {
        episodes: [
          {
            history: s1e1Plays,
            last_watched_at: s1e1Plays[0]?.watched_at ?? '2026-02-06T20:07:00.000Z',
            number: 1,
            plays: s1e1Plays.length,
          },
          {
            history: [{ id: 500, watched_at: '2026-02-07T19:00:00.000Z' }],
            last_watched_at: '2026-02-07T19:00:00.000Z',
            number: 2,
            plays: 1,
          },
        ],
        number: 1,
      },
    ],
    show: { ids: { slug: 'from', tmdb: 124364, trakt: 188205 }, title: 'FROM', year: 2022 },
  });
  const FROM_S1E1_PLAYS = [
    { id: 14671752994, watched_at: '2026-02-06T20:07:00.000Z' },
    { id: 12016762059, watched_at: '2026-02-06T19:37:00.000Z' },
    { id: 14671752993, watched_at: '2025-08-15T21:00:00.000Z' },
    { id: 14671752992, watched_at: '2025-03-10T20:00:00.000Z' },
  ];

  const importShows = (watchedShows: unknown[]) =>
    syncTraktZipImport(userId, { watchedShows } as Partial<AggregatedTraktData>);
  const episodeAt = (key: string) =>
    (
      (store.get(trackingPath)?.episodes as Record<string, { watchedAt: MockTimestamp }>)[key]
        ?.watchedAt as MockTimestamp
    ).toMillis();
  const rewatchesOf = (key: string) =>
    ((store.get(rewatchPath)?.episodes as Record<string, Record<string, number>>) ?? {})[key] ?? {};

  beforeEach(() => {
    store = new Map<string, Record<string, unknown>>();
    firestoreFn.mockImplementation(() => mockFirestore);
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ id: 124364, name: 'FROM' }),
    }) as any;
  });

  it('imports every play: the earliest is the first watch, the rest rewatches', async () => {
    const result = await importShows([fromShow()]);

    expect(result.episodeRewatchesSynced).toBe(3);
    expect(episodeAt('1_1')).toBe(ms('2025-03-10T20:00:00.000Z'));
    expect(rewatchesOf('1_1')).toEqual({
      'trakt-12016762059': ms('2026-02-06T19:37:00.000Z'),
      'trakt-14671752993': ms('2025-08-15T21:00:00.000Z'),
      'trakt-14671752994': ms('2026-02-06T20:07:00.000Z'),
    });
    expect((store.get(trackingPath)?.metadata as Record<string, unknown>).hasRewatches).toBe(true);
    // An episode played once keeps the usual rule and gets no rewatches.
    expect(episodeAt('1_2')).toBe(ms('2026-02-07T19:00:00.000Z'));
    expect(rewatchesOf('1_2')).toEqual({});
  });

  it('adds the earlier plays behind a date an earlier import kept', async () => {
    store.set(trackingPath, {
      episodes: {
        '1_1': {
          watched: true,
          watchedAt: MockTimestamp.fromMillis(ms('2026-02-06T20:07:00.000Z')),
        },
      },
      metadata: { tvShowName: 'FROM' },
    });

    const result = await importShows([fromShow()]);

    expect(result.episodeRewatchesSynced).toBe(3);
    expect(episodeAt('1_1')).toBe(ms('2025-03-10T20:00:00.000Z'));
    expect(Object.values(rewatchesOf('1_1')).sort()).toEqual(
      [
        ms('2025-08-15T21:00:00.000Z'),
        ms('2026-02-06T19:37:00.000Z'),
        ms('2026-02-06T20:07:00.000Z'),
      ].sort()
    );
  });

  it('changes nothing when the same export is imported again', async () => {
    await importShows([fromShow()]);
    const before = cloneValue(Object.fromEntries(store));

    const result = await importShows([fromShow()]);

    expect(result.episodeRewatchesSynced).toBe(0);
    expect(rewatchesOf('1_1')).toEqual((before as any)[rewatchPath].episodes['1_1']);
    expect(episodeAt('1_1')).toBe(ms('2025-03-10T20:00:00.000Z'));
  });

  it('never moves a first watch past its rewatches', async () => {
    store.set(trackingPath, {
      episodes: {
        '1_1': {
          watched: true,
          watchedAt: MockTimestamp.fromMillis(ms('2024-01-01T00:00:00.000Z')),
        },
      },
      metadata: { hasRewatches: true, tvShowName: 'FROM' },
    });
    store.set(rewatchPath, { episodes: { '1_1': { local1: ms('2024-06-01T00:00:00.000Z') } } });

    // One newer play (as the account sync reports it, or a single play in a ZIP).
    const result = await importShows([
      fromShow([{ id: 1, watched_at: '2026-01-01T00:00:00.000Z' }]),
    ]);

    expect(result.episodeRewatchesSynced).toBe(0);
    expect(episodeAt('1_1')).toBe(ms('2024-01-01T00:00:00.000Z'));
    expect(rewatchesOf('1_1')).toEqual({ local1: ms('2024-06-01T00:00:00.000Z') });
  });

  it('keeps an episode with rewatches as it is when Trakt has no play history for it', async () => {
    store.set(trackingPath, {
      episodes: {
        '1_1': {
          watched: true,
          watchedAt: MockTimestamp.fromMillis(ms('2024-01-01T00:00:00.000Z')),
        },
      },
      metadata: { hasRewatches: true, tvShowName: 'FROM' },
    });
    store.set(rewatchPath, { episodes: { '1_1': { local1: ms('2024-06-01T00:00:00.000Z') } } });
    const show = fromShow();
    delete (show.seasons[0].episodes[0] as { history?: unknown }).history;

    await importShows([show]);

    expect(episodeAt('1_1')).toBe(ms('2024-01-01T00:00:00.000Z'));
  });

  it('finishes a long show on retry when its rewatch write was interrupted', async () => {
    // A show whose episodes span two documents can't commit at once.
    const seasonMark = MockTimestamp.fromMillis(ms('2026-03-27T04:46:46.197Z'));
    store.set(trackingPath, {
      episodes: { '1_1': { watched: true, watchedAt: seasonMark } },
      metadata: { tvShowName: 'FROM' },
      pageCount: 1,
    });
    store.set(`${trackingPath}/episode_pages/1`, {
      episodes: { '9_9': { watched: true, watchedAt: seasonMark } },
    });
    const realSet = MockDocRef.prototype.set;
    const setSpy = jest.spyOn(MockDocRef.prototype, 'set').mockImplementation(async function (
      this: MockDocRef,
      ...args: Parameters<MockDocRef['set']>
    ) {
      if (this.path === rewatchPath) {
        throw new Error('interrupted');
      }
      return realSet.apply(this, args);
    });

    await expect(importShows([fromShow()])).rejects.toThrow('interrupted');
    setSpy.mockRestore();

    // The episode was written first, so it holds fewer watches than Trakt has plays...
    expect(episodeAt('1_1')).toBe(ms('2025-03-10T20:00:00.000Z'));
    expect(store.get(rewatchPath)).toBeUndefined();

    // ...and the retry redoes the merge.
    await importShows([fromShow()]);

    expect(episodeAt('1_1')).toBe(ms('2025-03-10T20:00:00.000Z'));
    expect(Object.values(rewatchesOf('1_1')).sort()).toEqual(
      [ms('2025-08-15T21:00:00.000Z'), ms('2026-02-06T19:37:00.000Z'), ms('2026-02-06T20:07:00.000Z')].sort()
    );
  });

  it('matches watches from ShowSeek instead of counting them twice, taking the play dates', async () => {
    store.set(trackingPath, {
      episodes: {
        '1_1': {
          watched: true,
          watchedAt: MockTimestamp.fromMillis(ms('2025-03-11T09:00:00.000Z')),
        },
      },
      metadata: { hasRewatches: true, tvShowName: 'FROM' },
    });
    store.set(rewatchPath, { episodes: { '1_1': { local1: ms('2025-08-16T09:00:00.000Z') } } });

    const result = await importShows([fromShow()]);

    // Two local watches pair with the March and August plays and take their dates (keeping their
    // ids); the February plays are added.
    expect(result.episodeRewatchesSynced).toBe(2);
    expect(episodeAt('1_1')).toBe(ms('2025-03-10T20:00:00.000Z'));
    expect(rewatchesOf('1_1')).toEqual({
      local1: ms('2025-08-15T21:00:00.000Z'),
      'trakt-12016762059': ms('2026-02-06T19:37:00.000Z'),
      'trakt-14671752994': ms('2026-02-06T20:07:00.000Z'),
    });
  });
});
