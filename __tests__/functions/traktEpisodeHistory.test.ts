jest.mock(
  'firebase-admin/firestore',
  () => ({ FieldValue: { delete: jest.fn(), serverTimestamp: jest.fn() } }),
  { virtual: true }
);

import { TRAKT_EPISODE_HISTORY_SHOWS_PER_RUN } from '../../functions/src/trakt/constants';
import { attachEpisodeHistory, collectShowPlays } from '../../functions/src/trakt/episodeRewatches';
import type { TraktHistoryItem, TraktWatchedShow } from '../../functions/src/trakt/types';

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
  it('reads the history of shows with a rewatched episode and attaches each play', async () => {
    const shows = [show(188205, 3), show(7, 1)];
    const getHistory = jest.fn().mockResolvedValue(FROM_HISTORY);

    const next = await attachEpisodeHistory(shows, {}, getHistory);

    // The show without a rewatched episode costs no request.
    expect(getHistory).toHaveBeenCalledTimes(1);
    expect(getHistory).toHaveBeenCalledWith(188205);
    expect(next).toEqual({ '188205': 4 });
    expect(collectShowPlays(shows[0]).get('1_1')).toEqual([
      { id: 14671752994, watchedAt: Date.parse('2026-02-06T20:07:00.000Z') },
      { id: 12016762059, watchedAt: Date.parse('2026-02-06T19:37:00.000Z') },
      { id: 14671752992, watchedAt: Date.parse('2025-03-10T20:00:00.000Z') },
    ]);
    expect(shows[1].seasons![0].episodes![0].history).toBeUndefined();
  });

  it('skips shows whose play count is unchanged since the last read', async () => {
    const getHistory = jest.fn().mockResolvedValue(FROM_HISTORY);

    const next = await attachEpisodeHistory([show(188205, 3)], { '188205': 4 }, getHistory);

    expect(getHistory).not.toHaveBeenCalled();
    expect(next).toEqual({ '188205': 4 });
  });

  it('reads again when the play count changed', async () => {
    const getHistory = jest.fn().mockResolvedValue(FROM_HISTORY);

    const next = await attachEpisodeHistory([show(188205, 3)], { '188205': 3 }, getHistory);

    expect(getHistory).toHaveBeenCalledTimes(1);
    expect(next).toEqual({ '188205': 4 });
  });

  it('reads at most the per-sync cap and leaves the rest for later', async () => {
    const shows = Array.from({ length: TRAKT_EPISODE_HISTORY_SHOWS_PER_RUN + 5 }, (_, index) =>
      show(index + 1, 2)
    );
    const getHistory = jest.fn().mockResolvedValue([]);

    const next = await attachEpisodeHistory(shows, {}, getHistory);

    expect(getHistory).toHaveBeenCalledTimes(TRAKT_EPISODE_HISTORY_SHOWS_PER_RUN);
    expect(Object.keys(next)).toHaveLength(TRAKT_EPISODE_HISTORY_SHOWS_PER_RUN);
  });

  it('stops reading after a failure and reads that show again next time', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const getHistory = jest
      .fn()
      .mockResolvedValueOnce(FROM_HISTORY)
      .mockRejectedValueOnce(new Error('rate limited'));

    const next = await attachEpisodeHistory([show(1, 2), show(2, 2), show(3, 2)], {}, getHistory);

    expect(getHistory).toHaveBeenCalledTimes(2);
    expect(next).toEqual({ '1': 3 });
    warn.mockRestore();
  });

  it('forgets shows that no longer have a rewatched episode', async () => {
    const next = await attachEpisodeHistory([show(9, 1)], { '9': 5 }, jest.fn());
    expect(next).toEqual({});
  });
});
