import { normalizeEpisodeTrackingDoc } from '@/src/services/episodeTrackingNormalization';
import { compareAddedAt, toMillis } from '@/src/utils/timestamps';

describe('episodeTrackingNormalization', () => {
  it('keeps the rewatch flag only when it is set', () => {
    const doc = (metadata: Record<string, unknown>) =>
      normalizeEpisodeTrackingDoc(
        { metadata: { tvShowName: 'Soap', lastUpdated: 1, ...metadata }, episodes: {} },
        '42'
      );

    expect(doc({ hasRewatches: true })?.metadata.hasRewatches).toBe(true);
    expect(doc({ hasRewatches: 'yes' })?.metadata).not.toHaveProperty('hasRewatches');
    expect(doc({})?.metadata).not.toHaveProperty('hasRewatches');
  });

  it('keeps a well-formed rewatch session and drops a broken one', () => {
    const doc = (rewatchSession: unknown) =>
      normalizeEpisodeTrackingDoc(
        { metadata: { tvShowName: 'Soap', lastUpdated: 1, rewatchSession }, episodes: {} },
        '42'
      );

    expect(doc({ startedAt: 500, season: 2 })?.metadata.rewatchSession).toEqual({
      startedAt: 500,
      season: 2,
    });
    expect(doc({ startedAt: 500 })?.metadata.rewatchSession).toEqual({ startedAt: 500 });
    expect(doc({ startedAt: 'yesterday' })?.metadata).not.toHaveProperty('rewatchSession');
    expect(doc(undefined)?.metadata).not.toHaveProperty('rewatchSession');
  });

  it('normalizes sparse Trakt docs and derives missing identifiers from the episode key and doc id', () => {
    const watchedAtMs = new Date('2026-03-07T12:00:00Z').getTime();
    const lastUpdatedMs = new Date('2026-03-08T09:30:00Z').getTime();

    const result = normalizeEpisodeTrackingDoc(
      {
        metadata: {
          lastUpdated: {
            toDate: () => new Date(lastUpdatedMs),
          },
          tvShowName: 'Sparse Show',
        },
        episodes: {
          '2_3': {
            watched: true,
            watchedAt: {
              toMillis: () => watchedAtMs,
            },
          },
        },
      },
      '700'
    );

    expect(result).toEqual({
      metadata: {
        tvShowName: 'Sparse Show',
        posterPath: null,
        lastUpdated: lastUpdatedMs,
      },
      episodes: {
        '2_3': {
          episodeId: 0,
          tvShowId: 700,
          seasonNumber: 2,
          episodeNumber: 3,
          watchedAt: watchedAtMs,
          episodeName: 'Episode 3',
          episodeAirDate: null,
        },
      },
    });
  });

  it('falls back metadata.lastUpdated to the latest watchedAt while preserving posterPath', () => {
    const newestWatchedAt = new Date('2026-03-09T18:15:00Z').getTime();

    const result = normalizeEpisodeTrackingDoc(
      {
        metadata: {
          posterPath: '/poster.jpg',
          tvShowName: 'Poster Show',
        },
        episodes: {
          '1_1': {
            episodeAirDate: '2026-03-01',
            episodeId: '101',
            episodeName: 'Pilot',
            episodeNumber: '1',
            seasonNumber: '1',
            tvShowId: '701',
            watchedAt: '2026-03-09T18:15:00Z',
          },
        },
      },
      '701'
    );

    expect(result).toEqual({
      metadata: {
        tvShowName: 'Poster Show',
        posterPath: '/poster.jpg',
        lastUpdated: newestWatchedAt,
      },
      episodes: {
        '1_1': {
          episodeId: 101,
          tvShowId: 701,
          seasonNumber: 1,
          episodeNumber: 1,
          watchedAt: newestWatchedAt,
          episodeName: 'Pilot',
          episodeAirDate: '2026-03-01',
        },
      },
    });
  });

  it('rekeys episodes when stored identifiers disagree with the raw Firestore map key', () => {
    const watchedAtMs = new Date('2026-03-10T07:45:00Z').getTime();

    const result = normalizeEpisodeTrackingDoc(
      {
        metadata: {
          tvShowName: 'Rekeyed Show',
        },
        episodes: {
          '1_1': {
            seasonNumber: '2',
            episodeNumber: '3',
            tvShowId: '777',
            watchedAt: watchedAtMs,
          },
        },
      },
      '777'
    );

    expect(result).not.toBeNull();
    expect(Object.keys(result!.episodes)).toEqual(['2_3']);
    expect(result!.episodes['2_3']).toEqual({
      episodeId: 0,
      tvShowId: 777,
      seasonNumber: 2,
      episodeNumber: 3,
      watchedAt: watchedAtMs,
      episodeName: 'Episode 3',
      episodeAirDate: null,
    });
    expect(result!.episodes['1_1']).toBeUndefined();
  });
});

describe('toMillis', () => {
  it('passes finite numbers through unchanged', () => {
    expect(toMillis(1710000000000)).toBe(1710000000000);
    expect(toMillis(0)).toBe(0);
  });

  it('converts Timestamp-like objects via toMillis()', () => {
    expect(toMillis({ toMillis: () => 1710000000000 })).toBe(1710000000000);
  });

  it('converts toDate() objects via getTime()', () => {
    const date = new Date('2026-03-07T12:00:00Z');
    expect(toMillis({ toDate: () => date })).toBe(date.getTime());
  });

  it('converts numeric strings', () => {
    expect(toMillis('1710000000000')).toBe(1710000000000);
  });

  it('returns null for null, undefined, zero-width and garbage input', () => {
    expect(toMillis(null)).toBeNull();
    expect(toMillis(undefined)).toBeNull();
    expect(toMillis('')).toBeNull();
    expect(toMillis('not-a-date')).toBeNull();
    expect(toMillis(Number.NaN)).toBeNull();
    expect(toMillis(Number.POSITIVE_INFINITY)).toBeNull();
    expect(toMillis({})).toBeNull();
    expect(toMillis([])).toBeNull();
    expect(toMillis({ toMillis: () => Number.NaN })).toBeNull();
  });
});

describe('compareAddedAt', () => {
  const oldest = 1700000000000;
  const middle = 1750000000000;
  const newest = 1770000000000;

  it('sorts mixed numbers and Timestamps together in both directions', () => {
    const items = [
      { id: 'ts-new', addedAt: { toMillis: () => newest } },
      { id: 'num-old', addedAt: oldest },
      { id: 'num-new', addedAt: newest },
      { id: 'ts-mid', addedAt: { toMillis: () => middle } },
      { id: 'null', addedAt: null },
    ];

    const ascending = [...items].sort((a, b) => compareAddedAt(a, b, 1));
    expect(ascending.map((item) => item.id)).toEqual([
      'null',
      'num-old',
      'ts-mid',
      'ts-new',
      'num-new',
    ]);

    const descending = [...items].sort((a, b) => compareAddedAt(a, b, -1));
    expect(descending.map((item) => item.id)).toEqual([
      'ts-new',
      'num-new',
      'ts-mid',
      'num-old',
      'null',
    ]);
  });

  it('keeps pure-number ordering identical to raw subtraction', () => {
    const a = { addedAt: 100 };
    const b = { addedAt: 200 };
    expect(compareAddedAt(a, b, 1)).toBe(100 - 200);
    expect(compareAddedAt(a, b, -1)).toBe((100 - 200) * -1);
    expect(compareAddedAt(a, a, 1)).toBe(0);
  });
});
