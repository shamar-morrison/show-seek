jest.mock(
  'firebase-admin/firestore',
  () => ({ FieldValue: { delete: jest.fn(), serverTimestamp: jest.fn() } }),
  { virtual: true }
);

import { TRAKT_EPISODE_HISTORY_SHOWS_PER_RUN } from '../../functions/src/trakt/constants';
import {
  attachEpisodeHistory,
  collectShowPlays,
  getEpisodePlaysSignature,
} from '../../functions/src/trakt/episodeRewatches';
import { getSyncSteps } from '../../functions/src/trakt/sync';
import {
  TraktSyncError,
  type TraktHistoryItem,
  type TraktWatchedShow,
} from '../../functions/src/trakt/types';

const show = (traktId: number, s1e1Plays: number, plays = s1e1Plays + 1): TraktWatchedShow => ({
  last_updated_at: '2026-02-07T19:00:00.000Z',
  last_watched_at: '2026-02-07T19:00:00.000Z',
  plays,
  seasons: [
    {
      episodes: [
        { last_watched_at: '2026-02-06T20:07:00.000Z', number: 1, plays: s1e1Plays },
        { last_watched_at: '2026-02-07T19:00:00.000Z', number: 2, plays: 1 },
      ],
      number: 1,
    },
  ],
  show: {
    ids: { slug: `show-${traktId}`, tmdb: traktId + 1000, trakt: traktId },
    title: 'Show',
    year: 2022,
  },
});

// What /sync/history/shows/{id} returned for FROM (newest first).
const FROM_HISTORY: TraktHistoryItem[] = [
  {
    action: 'watch',
    episode: { number: 2, season: 1 },
    id: 500,
    type: 'episode',
    watched_at: '2026-02-07T19:00:00.000Z',
  },
  {
    action: 'watch',
    episode: { number: 1, season: 1 },
    id: 14671752994,
    type: 'episode',
    watched_at: '2026-02-06T20:07:00.000Z',
  },
  {
    action: 'watch',
    episode: { number: 1, season: 1 },
    id: 12016762059,
    type: 'episode',
    watched_at: '2026-02-06T19:37:00.000Z',
  },
  {
    action: 'checkin',
    episode: { number: 1, season: 1 },
    id: 14671752992,
    type: 'episode',
    watched_at: '2025-03-10T20:00:00.000Z',
  },
];

describe('attachEpisodeHistory', () => {
  const signatureOf = (value: TraktWatchedShow) => getEpisodePlaysSignature(value);

  it('reads the history of shows with a rewatched episode and attaches each play', async () => {
    const shows = [show(188205, 3), show(7, 1)];
    const getHistory = jest.fn().mockResolvedValue(FROM_HISTORY);

    const result = await attachEpisodeHistory(shows, {}, getHistory);

    // The show without a rewatched episode costs no request.
    expect(getHistory).toHaveBeenCalledTimes(1);
    expect(getHistory).toHaveBeenCalledWith(188205);
    expect(result).toEqual({ pending: false, reads: { '188205': signatureOf(shows[0]) } });
    expect(collectShowPlays(shows[0]).get('1_1')).toEqual([
      { id: 14671752994, watchedAt: Date.parse('2026-02-06T20:07:00.000Z') },
      { id: 12016762059, watchedAt: Date.parse('2026-02-06T19:37:00.000Z') },
      { id: 14671752992, watchedAt: Date.parse('2025-03-10T20:00:00.000Z') },
    ]);
    expect(shows[1].seasons![0].episodes![0].history).toBeUndefined();
  });

  it('skips shows whose per-episode play counts are unchanged', async () => {
    const from = show(188205, 3);
    const getHistory = jest.fn().mockResolvedValue(FROM_HISTORY);

    const result = await attachEpisodeHistory([from], { '188205': signatureOf(from) }, getHistory);

    expect(getHistory).not.toHaveBeenCalled();
    expect(result).toEqual({ pending: false, reads: { '188205': signatureOf(from) } });
  });

  it('reads again when a play moves between episodes, even with the same total', async () => {
    const before = show(188205, 3, 4);
    const after = show(188205, 2, 4);
    after.seasons![0].episodes![1].plays = 2;
    const getHistory = jest.fn().mockResolvedValue([]);

    await attachEpisodeHistory([after], { '188205': signatureOf(before) }, getHistory);

    expect(getHistory).toHaveBeenCalledTimes(1);
  });

  it('leaves an episode whose history is cut short without plays', async () => {
    // Trakt says four plays, but only three came back (a history past the pagination limit).
    const from = show(188205, 4);
    await attachEpisodeHistory([from], {}, jest.fn().mockResolvedValue(FROM_HISTORY));

    expect(from.seasons![0].episodes![0].history).toBeUndefined();
    expect(from.seasons![0].episodes![1].history).toHaveLength(1);
  });

  it('reads at most the per-sync cap and leaves the rest pending', async () => {
    const shows = Array.from({ length: TRAKT_EPISODE_HISTORY_SHOWS_PER_RUN + 5 }, (_, index) =>
      show(index + 1, 2)
    );
    const getHistory = jest.fn().mockResolvedValue([]);

    const result = await attachEpisodeHistory(shows, {}, getHistory);

    expect(getHistory).toHaveBeenCalledTimes(TRAKT_EPISODE_HISTORY_SHOWS_PER_RUN);
    expect(Object.keys(result.reads)).toHaveLength(TRAKT_EPISODE_HISTORY_SHOWS_PER_RUN);
    expect(result.pending).toBe(true);
  });

  it('stops on a sign-in failure instead of skipping every show', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const getHistory = jest
      .fn()
      .mockRejectedValue(new TraktSyncError('Reconnect Trakt', 'auth_invalid', false));

    const result = await attachEpisodeHistory([show(1, 2), show(2, 2)], {}, getHistory);

    expect(getHistory).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ pending: true, reads: {} });
    warn.mockRestore();
  });

  it('stops after a temporary failure and leaves that show pending', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const shows = [show(1, 2), show(2, 2), show(3, 2)];
    const getHistory = jest
      .fn()
      .mockResolvedValueOnce(FROM_HISTORY)
      .mockRejectedValueOnce(new TraktSyncError('Rate limited', 'rate_limited', true));

    const result = await attachEpisodeHistory(shows, {}, getHistory);

    expect(getHistory).toHaveBeenCalledTimes(2);
    expect(result).toEqual({ pending: true, reads: { '1': signatureOf(shows[0]) } });
    warn.mockRestore();
  });

  it('skips a show that fails for good, so it never holds up later syncs', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const shows = [show(1, 2), show(2, 2)];
    const getHistory = jest
      .fn()
      .mockRejectedValueOnce(
        new TraktSyncError('Trakt API request failed with status 404.', 'internal', false)
      )
      .mockResolvedValueOnce([]);

    const result = await attachEpisodeHistory(shows, {}, getHistory);

    expect(getHistory).toHaveBeenCalledTimes(2);
    expect(result.pending).toBe(false);
    expect(Object.keys(result.reads)).toEqual(['1', '2']);
    warn.mockRestore();
  });

  it('forgets shows that no longer have a rewatched episode', async () => {
    const result = await attachEpisodeHistory([show(9, 1)], { '9': 'old' }, jest.fn());
    expect(result).toEqual({ pending: false, reads: {} });
  });
});

describe('getSyncSteps with pending history reads', () => {
  const activities = { episodes: { watched_at: '2026-01-01T00:00:00.000Z' } } as never;

  it('runs the watched step while history reads are pending, even without new activity', () => {
    const steps = getSyncSteps({
      bootstrap: false,
      episodeHistoryPending: true,
      lastActivities: activities,
      listsSchemaVersion: undefined,
      previousActivities: activities,
    });
    expect(steps.shouldSyncWatched).toBe(true);
  });

  it('skips it when nothing is pending and nothing was watched', () => {
    const steps = getSyncSteps({
      bootstrap: false,
      lastActivities: activities,
      listsSchemaVersion: undefined,
      previousActivities: activities,
    });
    expect(steps.shouldSyncWatched).toBe(false);
  });
});
