import { FIRST_WATCH_ID, sanitizeShowRewatches } from '@/src/types/episodeRewatches';
import {
  diffRewatches,
  getEpisodeWatchCount,
  getEpisodeWatches,
  planEpisodeWatches,
} from '@/src/utils/episodeWatches';

describe('getEpisodeWatches', () => {
  it('lists the first watch and every rewatch, newest first', () => {
    expect(getEpisodeWatches(100, { b: 300, a: 200 })).toEqual([
      { id: 'b', watchedAt: 300 },
      { id: 'a', watchedAt: 200 },
      { id: FIRST_WATCH_ID, watchedAt: 100 },
    ]);
  });

  it('keeps the first watch oldest among watches at the same moment', () => {
    expect(getEpisodeWatches(100, { a: 100 }).map((watch) => watch.id)).toEqual([
      'a',
      FIRST_WATCH_ID,
    ]);
  });

  it('ignores rewatches left behind for an episode that is not watched', () => {
    expect(getEpisodeWatches(undefined, { a: 200 })).toEqual([]);
    expect(getEpisodeWatchCount(undefined, { a: 200 })).toBe(0);
  });

  it('counts the first watch plus rewatches', () => {
    expect(getEpisodeWatchCount(100, undefined)).toBe(1);
    expect(getEpisodeWatchCount(100, { a: 200, b: 300 })).toBe(3);
  });
});

describe('planEpisodeWatches', () => {
  it('keeps the first watch when it is still the earliest', () => {
    expect(
      planEpisodeWatches([
        { id: FIRST_WATCH_ID, watchedAt: 100 },
        { id: 'a', watchedAt: 200 },
      ])
    ).toEqual({ firstWatchedAt: 100, rewatches: { a: 200 } });
  });

  it('swaps a watch earlier than the first watch into first place', () => {
    expect(
      planEpisodeWatches([
        { id: FIRST_WATCH_ID, watchedAt: 100 },
        { id: 'a', watchedAt: 200 },
        { id: 'early', watchedAt: 50 },
      ])
    ).toEqual({ firstWatchedAt: 50, rewatches: { a: 200, early: 100 } });
  });

  it('promotes the earliest rewatch when the first watch is deleted', () => {
    expect(
      planEpisodeWatches([
        { id: 'b', watchedAt: 300 },
        { id: 'a', watchedAt: 200 },
      ])
    ).toEqual({ firstWatchedAt: 200, rewatches: { b: 300 } });
  });

  it('leaves no first watch when every watch is gone', () => {
    expect(planEpisodeWatches([])).toEqual({ firstWatchedAt: null, rewatches: {} });
  });

  it('does not swap watches at the same moment', () => {
    expect(
      planEpisodeWatches([
        { id: 'a', watchedAt: 100 },
        { id: FIRST_WATCH_ID, watchedAt: 100 },
      ])
    ).toEqual({ firstWatchedAt: 100, rewatches: { a: 100 } });
  });
});

describe('diffRewatches', () => {
  it('sets new and re-dated watches and removes deleted ones', () => {
    expect(diffRewatches({ keep: 1, move: 2, gone: 3 }, { keep: 1, move: 5, added: 6 })).toEqual({
      set: { move: 5, added: 6 },
      remove: ['gone'],
    });
  });

  it('treats nothing stored as no rewatches', () => {
    expect(diffRewatches(undefined, { a: 1 })).toEqual({ set: { a: 1 }, remove: [] });
  });
});

describe('sanitizeShowRewatches', () => {
  it('keeps only well-formed episodes and watches', () => {
    expect(
      sanitizeShowRewatches({
        '1_2': { a: 100, bad: 'x', [FIRST_WATCH_ID]: 50, zero: 0, 'has space': 5 },
        '1_3': { onlyBad: -1 },
        notAnEpisode: { a: 100 },
        '2_1': 'not a map',
      })
    ).toEqual({ '1_2': { a: 100 } });
  });

  it('returns nothing for a missing or malformed document', () => {
    expect(sanitizeShowRewatches(undefined)).toEqual({});
    expect(sanitizeShowRewatches([])).toEqual({});
  });
});
