import {
  FIRST_WATCH_ID,
  MAX_REWATCHES_PER_EPISODE,
} from '../../functions/src/shared/episodeWatches';
import {
  countsInRewatchSession,
  getRewatchSessionEpisodeKeys,
  getRewatchSessionProgress,
  getRewatchSessionWatch,
  hasWatchedEpisodesInRewatchScope,
  isInRewatchSessionScope,
  sanitizeRewatchSession,
} from '../../functions/src/shared/rewatchSession';

const START = 1_000;
const show = { startedAt: START };
const season2 = { startedAt: START, season: 2 };

describe('sanitizeRewatchSession', () => {
  it('keeps a whole-show or one-season session', () => {
    expect(sanitizeRewatchSession({ startedAt: START })).toEqual({ startedAt: START });
    expect(sanitizeRewatchSession({ startedAt: START, season: 2 })).toEqual(season2);
    expect(sanitizeRewatchSession({ startedAt: START, season: null })).toEqual(show);
  });

  it('drops malformed sessions', () => {
    expect(sanitizeRewatchSession(undefined)).toBeUndefined();
    expect(sanitizeRewatchSession('soon')).toBeUndefined();
    expect(sanitizeRewatchSession({})).toBeUndefined();
    expect(sanitizeRewatchSession({ startedAt: 0 })).toBeUndefined();
    expect(sanitizeRewatchSession({ startedAt: Number.NaN })).toBeUndefined();
    expect(sanitizeRewatchSession({ startedAt: START, season: 0 })).toBeUndefined();
    expect(sanitizeRewatchSession({ startedAt: START, season: 1.5 })).toBeUndefined();
  });
});

describe('isInRewatchSessionScope', () => {
  it('covers every regular season of the show, never specials', () => {
    expect(isInRewatchSessionScope(show, 1)).toBe(true);
    expect(isInRewatchSessionScope(show, 9)).toBe(true);
    expect(isInRewatchSessionScope(show, 0)).toBe(false);
  });

  it('covers only its season', () => {
    expect(isInRewatchSessionScope(season2, 2)).toBe(true);
    expect(isInRewatchSessionScope(season2, 1)).toBe(false);
    expect(isInRewatchSessionScope(season2, 3)).toBe(false);
  });
});

describe('countsInRewatchSession', () => {
  it('counts an episode with a watch on or after the start', () => {
    expect(countsInRewatchSession(show, 500, { a: START })).toBe(true);
    expect(countsInRewatchSession(show, 500, { a: 700, b: 2_000 })).toBe(true);
    // First watched during the session (an episode never seen before).
    expect(countsInRewatchSession(show, 1_500, undefined)).toBe(true);
  });

  it("doesn't count an episode whose watches are all before the start", () => {
    expect(countsInRewatchSession(show, 500, { a: 999 })).toBe(false);
    expect(countsInRewatchSession(show, 500, undefined)).toBe(false);
  });

  it('never counts an unwatched episode, even with rewatches left behind', () => {
    expect(countsInRewatchSession(show, undefined, { a: 2_000 })).toBe(false);
  });

  it('counts an episode at the rewatch limit, so the session can finish', () => {
    const full = Object.fromEntries(
      Array.from({ length: MAX_REWATCHES_PER_EPISODE }, (_, index) => [`r${index}`, 600])
    );
    expect(countsInRewatchSession(show, 500, full)).toBe(true);
  });
});

describe('getRewatchSessionWatch', () => {
  it('is the latest watch dated after the start', () => {
    expect(getRewatchSessionWatch(show, 500, { a: 1_200, b: 1_800, c: 700 })).toEqual({
      id: 'b',
      watchedAt: 1_800,
    });
  });

  it('is the first watch when the episode was first watched during the session', () => {
    expect(getRewatchSessionWatch(show, 1_500, undefined)).toEqual({
      id: FIRST_WATCH_ID,
      watchedAt: 1_500,
    });
  });

  it('is null when no watch is in the session', () => {
    expect(getRewatchSessionWatch(show, 500, { a: 900 })).toBeNull();
    expect(getRewatchSessionWatch(show, undefined, undefined)).toBeNull();
  });
});

describe('getRewatchSessionEpisodeKeys', () => {
  const episodes = {
    '0_1': { seasonNumber: 0, watchedAt: 2_000 },
    '1_1': { seasonNumber: 1, watchedAt: 500 },
    '1_2': { seasonNumber: 1, watchedAt: 500 },
    '2_1': { seasonNumber: 2, watchedAt: 500 },
    '2_2': { seasonNumber: 2, watchedAt: 1_100 },
  };
  const rewatches = { '1_1': { a: 1_300 }, '2_1': { b: 800 } };

  it('lists the episodes in scope that count', () => {
    expect([...getRewatchSessionEpisodeKeys(show, episodes, rewatches)].sort()).toEqual([
      '1_1',
      '2_2',
    ]);
    expect([...getRewatchSessionEpisodeKeys(season2, episodes, rewatches)]).toEqual(['2_2']);
  });
});

describe('hasWatchedEpisodesInRewatchScope', () => {
  it('is false once nothing in the scope is watched (the session has ended)', () => {
    const episodes = { '1_1': { seasonNumber: 1, watchedAt: 500 } };
    expect(hasWatchedEpisodesInRewatchScope(show, episodes)).toBe(true);
    expect(hasWatchedEpisodesInRewatchScope(season2, episodes)).toBe(false);
    expect(hasWatchedEpisodesInRewatchScope(show, {})).toBe(false);
  });
});

describe('getRewatchSessionProgress', () => {
  it('counts the aired episodes in scope', () => {
    expect(getRewatchSessionProgress(['1_1', '1_2', '1_3'], new Set(['1_1', '9_9']))).toEqual({
      done: 1,
      total: 3,
      finished: false,
    });
  });

  it('is finished when every aired episode counts', () => {
    expect(getRewatchSessionProgress(['1_1'], new Set(['1_1']))).toEqual({
      done: 1,
      total: 1,
      finished: true,
    });
  });

  it('is never finished with nothing aired', () => {
    expect(getRewatchSessionProgress([], new Set()).finished).toBe(false);
  });
});
