import { notifyManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import React from 'react';

const mockGetAllWatchedShows = jest.fn();
const mockGetSeasonDetails = jest.fn();
const mockGetTVShowDetails = jest.fn();

jest.mock('@/src/context/auth', () => ({
  useAuth: () => ({
    user: {
      uid: 'test-user-id',
      isAnonymous: false,
    },
  }),
}));

jest.mock('@/src/services/EpisodeTrackingService', () => ({
  episodeTrackingService: {
    getAllWatchedShows: (...args: unknown[]) => mockGetAllWatchedShows(...args),
  },
}));

const mockGetShowRewatches = jest.fn();
const mockEndSession = jest.fn();

jest.mock('@/src/services/EpisodeRewatchService', () => ({
  episodeRewatchService: {
    getShowRewatches: (...args: unknown[]) => mockGetShowRewatches(...args),
  },
}));

jest.mock('@/src/services/RewatchSessionService', () => ({
  rewatchSessionService: {
    endSession: (...args: unknown[]) => mockEndSession(...args),
  },
}));

jest.mock('@/src/api/tmdb', () => ({
  tmdbApi: {
    getTVShowDetails: (...args: unknown[]) => mockGetTVShowDetails(...args),
    getSeasonDetails: (...args: unknown[]) => mockGetSeasonDetails(...args),
  },
}));

import {
  isContinuousNumbering,
  isTmdb404,
  useCurrentlyWatching,
} from '@/src/hooks/useCurrentlyWatching';
import i18n from '@/src/i18n';

function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });
}

function createWrapper(client: QueryClient) {
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

function buildShowDetails(overrides: Record<string, unknown> = {}) {
  return {
    id: 1,
    name: 'Mock Show',
    original_name: 'Mock Show',
    overview: '',
    poster_path: '/tmdb-show.jpg',
    backdrop_path: '/backdrop.jpg',
    first_air_date: '2026-01-01',
    vote_average: 8,
    vote_count: 100,
    popularity: 1,
    genre_ids: [],
    original_language: 'en',
    number_of_seasons: 1,
    number_of_episodes: 1,
    genres: [],
    status: 'Returning Series',
    seasons: [],
    episode_run_time: [30],
    last_air_date: '2026-03-01',
    production_countries: [],
    production_companies: [],
    content_ratings: { results: [] },
    created_by: [],
    next_episode_to_air: null,
    last_episode_to_air: null,
    ...overrides,
  } as any;
}

function buildSeasonDetails(episodes: Array<Record<string, unknown>>) {
  return {
    episodes,
  } as any;
}

function buildWatchedRange(
  tvShowId: number,
  seasonNumber: number,
  startEp: number,
  endEp: number
): Record<string, any> {
  const result: Record<string, any> = {};
  for (let ep = startEp; ep <= endEp; ep++) {
    result[`${seasonNumber}_${ep}`] = {
      episodeId: seasonNumber * 1000 + ep,
      tvShowId,
      seasonNumber,
      episodeNumber: ep,
      watchedAt: 1000 + ep,
      episodeName: `Episode ${ep}`,
      episodeAirDate: '2026-01-01',
    };
  }
  return result;
}

describe('useCurrentlyWatching', () => {
  beforeAll(() => {
    notifyManager.setNotifyFunction((fn: () => void) => act(fn));
  });

  afterAll(() => {
    notifyManager.setNotifyFunction((fn: () => void) => fn());
  });

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers().setSystemTime(new Date('2026-03-09T12:00:00Z'));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('selects the first unwatched aired episode when there are gaps before the furthest watched episode', async () => {
    mockGetAllWatchedShows.mockResolvedValue([
      {
        metadata: {
          tvShowName: 'Latest Pace Show',
          posterPath: null,
          lastUpdated: 5000,
        },
        episodes: {
          '1_1': {
            episodeId: 101,
            tvShowId: 700,
            seasonNumber: 1,
            episodeNumber: 1,
            watchedAt: 1000,
            episodeName: 'Pilot',
            episodeAirDate: '2026-01-01',
          },
          '2_3': {
            episodeId: 203,
            tvShowId: 700,
            seasonNumber: 2,
            episodeNumber: 3,
            watchedAt: 2000,
            episodeName: 'Episode 3',
            episodeAirDate: '2026-03-08',
          },
        },
      },
    ]);
    mockGetTVShowDetails.mockResolvedValue(
      buildShowDetails({
        id: 700,
        poster_path: '/tmdb-latest-pace.jpg',
        seasons: [
          { season_number: 1, episode_count: 10, air_date: '2026-01-01' },
          { season_number: 2, episode_count: 10, air_date: '2026-02-01' },
        ],
        last_episode_to_air: {
          season_number: 2,
          episode_number: 3,
          air_date: '2026-03-08',
        },
        next_episode_to_air: {
          season_number: 2,
          episode_number: 4,
          air_date: '2026-03-16',
        },
      })
    );
    mockGetSeasonDetails.mockResolvedValue(
      buildSeasonDetails([
        {
          season_number: 2,
          episode_number: 1,
          name: 'Season 2 Premiere',
          air_date: '2026-02-22',
        },
        {
          season_number: 2,
          episode_number: 2,
          name: 'Episode 2',
          air_date: '2026-03-01',
        },
        {
          season_number: 2,
          episode_number: 3,
          name: 'Episode 3',
          air_date: '2026-03-08',
        },
      ])
    );

    const client = createQueryClient();
    const { result } = renderHook(() => useCurrentlyWatching(), {
      wrapper: createWrapper(client),
    });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
      expect(result.current.data).toHaveLength(1);
    });

    expect(result.current.data[0]).toEqual(
      expect.objectContaining({
        tvShowId: 700,
        tvShowName: 'Latest Pace Show',
        posterPath: '/tmdb-latest-pace.jpg',
        percentage: 10,
        timeRemaining: 330,
        showEnded: false,
        nextEpisode: {
          kind: 'unwatched',
          season: 1,
          episode: 2,
          title: i18n.t('media.episodeNumber', { number: 2 }),
        },
        lastWatchedEpisode: {
          season: 2,
          episode: 3,
          title: 'Episode 3',
        },
      })
    );
  });

  it('computes next episode and time remaining from the aired frontier', async () => {
    mockGetAllWatchedShows.mockResolvedValue([
      {
        metadata: {
          tvShowName: 'Behind Show',
          posterPath: null,
          lastUpdated: 8000,
        },
        episodes: {
          '1_1': {
            episodeId: 101,
            tvShowId: 701,
            seasonNumber: 1,
            episodeNumber: 1,
            watchedAt: 1000,
            episodeName: 'Episode 1',
            episodeAirDate: '2026-03-01',
          },
          '1_2': {
            episodeId: 102,
            tvShowId: 701,
            seasonNumber: 1,
            episodeNumber: 2,
            watchedAt: 2000,
            episodeName: 'Episode 2',
            episodeAirDate: '2026-03-02',
          },
          '1_3': {
            episodeId: 103,
            tvShowId: 701,
            seasonNumber: 1,
            episodeNumber: 3,
            watchedAt: 3000,
            episodeName: 'Episode 3',
            episodeAirDate: '2026-03-03',
          },
        },
      },
    ]);
    mockGetTVShowDetails.mockResolvedValue(
      buildShowDetails({
        id: 701,
        poster_path: '/tmdb-behind.jpg',
        status: 'Ended',
        seasons: [{ season_number: 1, episode_count: 6, air_date: '2026-02-01' }],
        last_episode_to_air: {
          season_number: 1,
          episode_number: 5,
          air_date: '2026-03-05',
        },
      })
    );
    mockGetSeasonDetails.mockResolvedValue(
      buildSeasonDetails([
        { season_number: 1, episode_number: 1, name: 'Episode 1', air_date: '2026-03-01' },
        { season_number: 1, episode_number: 2, name: 'Episode 2', air_date: '2026-03-02' },
        { season_number: 1, episode_number: 3, name: 'Episode 3', air_date: '2026-03-03' },
        { season_number: 1, episode_number: 4, name: 'Episode 4', air_date: '2026-03-04' },
        { season_number: 1, episode_number: 5, name: 'Episode 5', air_date: '2026-03-05' },
      ])
    );

    const client = createQueryClient();
    const { result } = renderHook(() => useCurrentlyWatching(), {
      wrapper: createWrapper(client),
    });

    await waitFor(() => {
      expect(result.current.data[0]?.nextEpisode?.kind).toBe('unwatched');
    });

    expect(result.current.data[0]).toEqual(
      expect.objectContaining({
        tvShowId: 701,
        posterPath: '/tmdb-behind.jpg',
        percentage: 50,
        timeRemaining: 60,
        nextEpisode: {
          kind: 'unwatched',
          season: 1,
          episode: 4,
          title: 'Episode 4',
        },
      })
    );
  });

  it('uses the localized episode label when the fetched next episode name is missing', async () => {
    mockGetAllWatchedShows.mockResolvedValue([
      {
        metadata: {
          tvShowName: 'Localized Fallback Show',
          posterPath: null,
          lastUpdated: 8200,
        },
        episodes: {
          '1_1': {
            episodeId: 201,
            tvShowId: 703,
            seasonNumber: 1,
            episodeNumber: 1,
            watchedAt: 3000,
            episodeName: 'Pilot',
            episodeAirDate: '2026-03-01',
          },
        },
      },
    ]);
    mockGetTVShowDetails.mockResolvedValue(
      buildShowDetails({
        id: 703,
        poster_path: '/tmdb-localized.jpg',
        seasons: [{ season_number: 1, episode_count: 4, air_date: '2026-03-01' }],
        last_episode_to_air: {
          season_number: 1,
          episode_number: 2,
          air_date: '2026-03-02',
        },
      })
    );
    mockGetSeasonDetails.mockResolvedValue(
      buildSeasonDetails([
        { season_number: 1, episode_number: 1, name: 'Pilot', air_date: '2026-03-01' },
        { season_number: 1, episode_number: 2, name: '', air_date: '2026-03-02' },
      ])
    );

    const client = createQueryClient();
    const { result } = renderHook(() => useCurrentlyWatching(), {
      wrapper: createWrapper(client),
    });

    await waitFor(() => {
      expect(result.current.data[0]?.nextEpisode?.kind).toBe('unwatched');
    });

    expect(result.current.data[0]?.nextEpisode).toEqual({
      kind: 'unwatched',
      season: 1,
      episode: 2,
      title: i18n.t('media.episodeNumber', { number: 2 }),
    });
  });

  it('derives the aired frontier from fallback season details when last_episode_to_air is missing', async () => {
    mockGetAllWatchedShows.mockResolvedValue([
      {
        metadata: {
          tvShowName: 'Partial Airing Show',
          posterPath: null,
          lastUpdated: 9100,
        },
        episodes: {
          '1_1': {
            episodeId: 101,
            tvShowId: 704,
            seasonNumber: 1,
            episodeNumber: 1,
            watchedAt: 1000,
            episodeName: 'Episode 1',
            episodeAirDate: '2026-01-01',
          },
          '1_2': {
            episodeId: 102,
            tvShowId: 704,
            seasonNumber: 1,
            episodeNumber: 2,
            watchedAt: 1500,
            episodeName: 'Episode 2',
            episodeAirDate: '2026-01-08',
          },
          '1_3': {
            episodeId: 103,
            tvShowId: 704,
            seasonNumber: 1,
            episodeNumber: 3,
            watchedAt: 2000,
            episodeName: 'Episode 3',
            episodeAirDate: '2026-01-15',
          },
          '1_4': {
            episodeId: 104,
            tvShowId: 704,
            seasonNumber: 1,
            episodeNumber: 4,
            watchedAt: 2500,
            episodeName: 'Episode 4',
            episodeAirDate: '2026-01-22',
          },
          '1_5': {
            episodeId: 105,
            tvShowId: 704,
            seasonNumber: 1,
            episodeNumber: 5,
            watchedAt: 3000,
            episodeName: 'Episode 5',
            episodeAirDate: '2026-01-29',
          },
          '1_6': {
            episodeId: 106,
            tvShowId: 704,
            seasonNumber: 1,
            episodeNumber: 6,
            watchedAt: 3500,
            episodeName: 'Episode 6',
            episodeAirDate: '2026-02-05',
          },
          '1_7': {
            episodeId: 107,
            tvShowId: 704,
            seasonNumber: 1,
            episodeNumber: 7,
            watchedAt: 4000,
            episodeName: 'Episode 7',
            episodeAirDate: '2026-02-12',
          },
          '1_8': {
            episodeId: 108,
            tvShowId: 704,
            seasonNumber: 1,
            episodeNumber: 8,
            watchedAt: 4500,
            episodeName: 'Episode 8',
            episodeAirDate: '2026-02-19',
          },
          '1_9': {
            episodeId: 109,
            tvShowId: 704,
            seasonNumber: 1,
            episodeNumber: 9,
            watchedAt: 5000,
            episodeName: 'Episode 9',
            episodeAirDate: '2026-02-26',
          },
          '1_10': {
            episodeId: 110,
            tvShowId: 704,
            seasonNumber: 1,
            episodeNumber: 10,
            watchedAt: 6000,
            episodeName: 'Season 1 Finale',
            episodeAirDate: '2026-02-20',
          },
        },
      },
    ]);
    mockGetTVShowDetails.mockResolvedValue(
      buildShowDetails({
        id: 704,
        poster_path: '/tmdb-partial.jpg',
        seasons: [
          { season_number: 1, episode_count: 10, air_date: '2026-01-01' },
          { season_number: 2, episode_count: 10, air_date: '2026-03-01' },
        ],
        last_episode_to_air: null,
      })
    );
    mockGetSeasonDetails.mockResolvedValue(
      buildSeasonDetails([
        { season_number: 2, episode_number: 1, name: 'Season 2 Premiere', air_date: '2026-03-01' },
        { season_number: 2, episode_number: 2, name: 'Episode 2', air_date: '2026-03-08' },
        { season_number: 2, episode_number: 3, name: 'Episode 3', air_date: '2026-03-15' },
      ])
    );

    const client = createQueryClient();
    const { result } = renderHook(() => useCurrentlyWatching(), {
      wrapper: createWrapper(client),
    });

    await waitFor(() => {
      expect(result.current.data[0]?.nextEpisode?.kind).toBe('unwatched');
    });

    expect(result.current.data[0]).toEqual(
      expect.objectContaining({
        tvShowId: 704,
        posterPath: '/tmdb-partial.jpg',
        percentage: 50,
        timeRemaining: 60,
        nextEpisode: {
          kind: 'unwatched',
          season: 2,
          episode: 1,
          title: 'Season 2 Premiere',
        },
      })
    );
    expect(mockGetSeasonDetails).toHaveBeenCalledWith(704, 2);
  });

  it('uses the full known total when a watched episode is ahead of the aired frontier', async () => {
    mockGetAllWatchedShows.mockResolvedValue([
      {
        metadata: {
          tvShowName: 'Watched Ahead Show',
          posterPath: null,
          lastUpdated: 9200,
        },
        episodes: {
          '1_1': {
            episodeId: 301,
            tvShowId: 705,
            seasonNumber: 1,
            episodeNumber: 1,
            watchedAt: 3000,
            episodeName: 'Episode 1',
            episodeAirDate: '2026-03-01',
          },
          '1_2': {
            episodeId: 302,
            tvShowId: 705,
            seasonNumber: 1,
            episodeNumber: 2,
            watchedAt: 4000,
            episodeName: 'Episode 2',
            episodeAirDate: '2026-03-02',
          },
          '1_3': {
            episodeId: 303,
            tvShowId: 705,
            seasonNumber: 1,
            episodeNumber: 3,
            watchedAt: 5000,
            episodeName: 'Episode 3',
            episodeAirDate: '2026-03-03',
          },
          '1_4': {
            episodeId: 304,
            tvShowId: 705,
            seasonNumber: 1,
            episodeNumber: 4,
            watchedAt: 6000,
            episodeName: 'Episode 4',
            episodeAirDate: '2026-03-10',
          },
          '1_5': {
            episodeId: 305,
            tvShowId: 705,
            seasonNumber: 1,
            episodeNumber: 5,
            watchedAt: 7000,
            episodeName: 'Episode 5',
            episodeAirDate: '2026-03-17',
          },
        },
      },
    ]);
    mockGetTVShowDetails.mockResolvedValue(
      buildShowDetails({
        id: 705,
        poster_path: '/tmdb-ahead.jpg',
        seasons: [{ season_number: 1, episode_count: 6, air_date: '2026-03-01' }],
        last_episode_to_air: {
          season_number: 1,
          episode_number: 3,
          air_date: '2026-03-03',
        },
        next_episode_to_air: {
          season_number: 1,
          episode_number: 4,
          air_date: '2026-03-10',
        },
      })
    );
    mockGetSeasonDetails.mockResolvedValue(
      buildSeasonDetails([
        { season_number: 1, episode_number: 4, name: 'Episode 4', air_date: '2026-03-10' },
        { season_number: 1, episode_number: 5, name: 'Episode 5', air_date: '2026-03-17' },
        { season_number: 1, episode_number: 6, name: 'Episode 6', air_date: '2026-03-24' },
      ])
    );

    const client = createQueryClient();
    const { result } = renderHook(() => useCurrentlyWatching(), {
      wrapper: createWrapper(client),
    });

    await waitFor(() => {
      expect(result.current.data[0]?.nextEpisode?.kind).toBe('upcoming');
    });

    expect(result.current.data[0]).toEqual(
      expect.objectContaining({
        tvShowId: 705,
        posterPath: '/tmdb-ahead.jpg',
        percentage: 83,
        timeRemaining: 0,
        nextEpisode: {
          kind: 'upcoming',
          season: 1,
          episode: 6,
          title: 'Episode 6',
        },
      })
    );
  });

  it('includes fully completed ended shows in the list with kind complete', async () => {
    mockGetAllWatchedShows.mockResolvedValue([
      {
        metadata: {
          tvShowName: 'Finished Show',
          posterPath: '/stored-poster.jpg',
          lastUpdated: 9000,
        },
        episodes: {
          '1_1': {
            episodeId: 101,
            tvShowId: 702,
            seasonNumber: 1,
            episodeNumber: 1,
            watchedAt: 1000,
            episodeName: 'Episode 1',
            episodeAirDate: '2026-02-01',
          },
          '1_2': {
            episodeId: 102,
            tvShowId: 702,
            seasonNumber: 1,
            episodeNumber: 2,
            watchedAt: 2000,
            episodeName: 'Episode 2',
            episodeAirDate: '2026-02-08',
          },
          '1_3': {
            episodeId: 103,
            tvShowId: 702,
            seasonNumber: 1,
            episodeNumber: 3,
            watchedAt: 3000,
            episodeName: 'Episode 3',
            episodeAirDate: '2026-02-15',
          },
          '1_4': {
            episodeId: 104,
            tvShowId: 702,
            seasonNumber: 1,
            episodeNumber: 4,
            watchedAt: 4000,
            episodeName: 'Episode 4',
            episodeAirDate: '2026-02-22',
          },
          '1_5': {
            episodeId: 105,
            tvShowId: 702,
            seasonNumber: 1,
            episodeNumber: 5,
            watchedAt: 5000,
            episodeName: 'Finale',
            episodeAirDate: '2026-03-05',
          },
        },
      },
    ]);
    mockGetTVShowDetails.mockResolvedValue(
      buildShowDetails({
        id: 702,
        poster_path: null,
        status: 'Ended',
        seasons: [{ season_number: 1, episode_count: 5, air_date: '2026-02-01' }],
        last_episode_to_air: {
          season_number: 1,
          episode_number: 5,
          air_date: '2026-03-05',
        },
      })
    );
    mockGetSeasonDetails.mockResolvedValue(
      buildSeasonDetails([
        { season_number: 1, episode_number: 5, name: 'Finale', air_date: '2026-03-05' },
      ])
    );

    const client = createQueryClient();
    const { result } = renderHook(() => useCurrentlyWatching(), {
      wrapper: createWrapper(client),
    });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
      expect(result.current.data).toHaveLength(1);
    });

    expect(result.current.data[0]).toEqual(
      expect.objectContaining({
        tvShowId: 702,
        tvShowName: 'Finished Show',
        percentage: 100,
        timeRemaining: 0,
        showEnded: true,
        nextEpisode: {
          kind: 'complete',
        },
        lastWatchedEpisode: {
          season: 1,
          episode: 5,
          title: 'Finale',
        },
      })
    );
  });

  it('handles caught-up-but-still-airing shows with percentage < 100% and upcoming nextEpisode', async () => {
    mockGetAllWatchedShows.mockResolvedValue([
      {
        metadata: {
          tvShowName: 'Ongoing Airing Show',
          posterPath: '/stored-poster.jpg',
          lastUpdated: 9500,
        },
        episodes: {
          '1_1': {
            episodeId: 401,
            tvShowId: 706,
            seasonNumber: 1,
            episodeNumber: 1,
            watchedAt: 1000,
            episodeName: 'Episode 1',
            episodeAirDate: '2026-03-01',
          },
          '1_2': {
            episodeId: 402,
            tvShowId: 706,
            seasonNumber: 1,
            episodeNumber: 2,
            watchedAt: 2000,
            episodeName: 'Episode 2',
            episodeAirDate: '2026-03-02',
          },
          '1_3': {
            episodeId: 403,
            tvShowId: 706,
            seasonNumber: 1,
            episodeNumber: 3,
            watchedAt: 3000,
            episodeName: 'Episode 3',
            episodeAirDate: '2026-03-03',
          },
        },
      },
    ]);
    mockGetTVShowDetails.mockResolvedValue(
      buildShowDetails({
        id: 706,
        poster_path: '/tmdb-ongoing.jpg',
        status: 'Returning Series',
        seasons: [{ season_number: 1, episode_count: 6, air_date: '2026-03-01' }],
        last_episode_to_air: {
          season_number: 1,
          episode_number: 3,
          air_date: '2026-03-03',
        },
        next_episode_to_air: {
          season_number: 1,
          episode_number: 4,
          name: 'The Reckoning',
          air_date: '2026-03-15',
        },
      })
    );
    mockGetSeasonDetails.mockResolvedValue(
      buildSeasonDetails([
        { season_number: 1, episode_number: 4, name: 'The Reckoning', air_date: '2026-03-15' },
      ])
    );

    const client = createQueryClient();
    const { result } = renderHook(() => useCurrentlyWatching(), {
      wrapper: createWrapper(client),
    });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
      expect(result.current.data).toHaveLength(1);
    });

    expect(result.current.data[0]).toEqual(
      expect.objectContaining({
        tvShowId: 706,
        tvShowName: 'Ongoing Airing Show',
        // 3 watched aired episodes out of 6 total known = 50%, NOT 100%
        percentage: 50,
        timeRemaining: 0,
        showEnded: false,
        nextEpisode: {
          kind: 'upcoming',
          season: 1,
          episode: 4,
          title: 'The Reckoning',
        },
        lastWatchedEpisode: {
          season: 1,
          episode: 3,
          title: 'Episode 3',
        },
      })
    );
  });

  it('handles fully-watched show with continuous episode numbering (HxH bug)', async () => {
    mockGetAllWatchedShows.mockResolvedValue([
      {
        metadata: {
          tvShowName: 'Hunter x Hunter',
          posterPath: '/hxh.jpg',
          lastUpdated: 5000,
        },
        episodes: {
          ...buildWatchedRange(46298, 1, 1, 62),
          ...buildWatchedRange(46298, 2, 63, 136),
          ...buildWatchedRange(46298, 3, 137, 148),
        },
      },
    ]);
    mockGetTVShowDetails.mockResolvedValue(
      buildShowDetails({
        id: 46298,
        name: 'Hunter x Hunter',
        status: 'Ended',
        number_of_episodes: 148,
        number_of_seasons: 3,
        seasons: [
          { season_number: 1, episode_count: 62, air_date: '2011-10-02' },
          { season_number: 2, episode_count: 74, air_date: '2012-12-15' },
          { season_number: 3, episode_count: 12, air_date: '2014-07-07' },
        ],
        last_episode_to_air: {
          season_number: 3,
          episode_number: 148,
          air_date: '2014-09-24',
        },
      })
    );
    mockGetSeasonDetails.mockResolvedValue(
      buildSeasonDetails([
        { season_number: 3, episode_number: 148, name: 'Finale', air_date: '2014-09-24' },
      ])
    );

    const client = createQueryClient();
    const { result } = renderHook(() => useCurrentlyWatching(), {
      wrapper: createWrapper(client),
    });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
      expect(result.current.data).toHaveLength(1);
    });

    expect(result.current.data[0]).toEqual(
      expect.objectContaining({
        tvShowId: 46298,
        percentage: 100,
        timeRemaining: 0,
        showEnded: true,
        nextEpisode: { kind: 'complete' },
      })
    );
  });

  it('handles partially-watched mid-continuous-season show', async () => {
    mockGetAllWatchedShows.mockResolvedValue([
      {
        metadata: {
          tvShowName: 'Hunter x Hunter',
          posterPath: '/hxh.jpg',
          lastUpdated: 5000,
        },
        episodes: {
          ...buildWatchedRange(46298, 1, 1, 62),
          ...buildWatchedRange(46298, 2, 63, 72),
        },
      },
    ]);
    mockGetTVShowDetails.mockResolvedValue(
      buildShowDetails({
        id: 46298,
        status: 'Ended',
        seasons: [
          { season_number: 1, episode_count: 62, air_date: '2011-10-02' },
          { season_number: 2, episode_count: 74, air_date: '2012-12-15' },
          { season_number: 3, episode_count: 12, air_date: '2014-07-07' },
        ],
        last_episode_to_air: {
          season_number: 3,
          episode_number: 148,
          air_date: '2014-09-24',
        },
      })
    );
    const s2Episodes = [];
    for (let ep = 63; ep <= 136; ep++) {
      s2Episodes.push({
        season_number: 2,
        episode_number: ep,
        name: ep === 73 ? 'Insane x Inquest' : `Episode ${ep}`,
        air_date: '2013-03-10',
      });
    }
    mockGetSeasonDetails.mockResolvedValue(buildSeasonDetails(s2Episodes));

    const client = createQueryClient();
    const { result } = renderHook(() => useCurrentlyWatching(), {
      wrapper: createWrapper(client),
    });

    await waitFor(() => {
      expect((result.current.data[0]?.nextEpisode as any)?.title).toBe('Insane x Inquest');
    });

    expect(result.current.data[0]).toEqual(
      expect.objectContaining({
        tvShowId: 46298,
        // 72 watched out of 148 total = 49%
        percentage: 49,
        // 76 unwatched aired episodes * 30 min = 2280 min
        timeRemaining: 2280,
        nextEpisode: {
          kind: 'unwatched',
          season: 2,
          episode: 73,
          title: 'Insane x Inquest',
        },
      })
    );
  });

  it('handles zero-watched freshly-started continuous season with season-details fetch', async () => {
    mockGetAllWatchedShows.mockResolvedValue([
      {
        metadata: {
          tvShowName: 'Hunter x Hunter',
          posterPath: '/hxh.jpg',
          lastUpdated: 5000,
        },
        episodes: {
          ...buildWatchedRange(46298, 1, 1, 62),
        },
      },
    ]);
    mockGetTVShowDetails.mockResolvedValue(
      buildShowDetails({
        id: 46298,
        status: 'Returning Series',
        seasons: [
          { season_number: 1, episode_count: 62, air_date: '2011-10-02' },
          { season_number: 2, episode_count: 74, air_date: '2026-03-01' },
        ],
        last_episode_to_air: {
          season_number: 2,
          episode_number: 65,
          air_date: '2026-03-05',
        },
      })
    );
    mockGetSeasonDetails.mockResolvedValue(
      buildSeasonDetails([
        { season_number: 2, episode_number: 63, name: 'S2 Premiere', air_date: '2026-03-01' },
        { season_number: 2, episode_number: 64, name: 'S2 Episode 2', air_date: '2026-03-03' },
        { season_number: 2, episode_number: 65, name: 'S2 Episode 3', air_date: '2026-03-05' },
        { season_number: 2, episode_number: 66, name: 'S2 Episode 4', air_date: '2026-03-15' },
      ])
    );

    const client = createQueryClient();
    const { result } = renderHook(() => useCurrentlyWatching(), {
      wrapper: createWrapper(client),
    });

    await waitFor(() => {
      expect((result.current.data[0]?.nextEpisode as any)?.title).toBe('S2 Premiere');
    });

    expect(result.current.data[0]).toEqual(
      expect.objectContaining({
        tvShowId: 46298,
        // 62 watched out of 136 total = 46%
        percentage: 46,
        // 3 unwatched aired episodes * 30 min = 90 min
        timeRemaining: 90,
        nextEpisode: {
          kind: 'unwatched',
          season: 2,
          episode: 63,
          title: 'S2 Premiere',
        },
      })
    );
  });

  it('handles continuously-numbered show with still-airing final season capping correctly', async () => {
    mockGetAllWatchedShows.mockResolvedValue([
      {
        metadata: {
          tvShowName: 'Hunter x Hunter',
          posterPath: '/hxh.jpg',
          lastUpdated: 5000,
        },
        episodes: {
          ...buildWatchedRange(46298, 1, 1, 62),
          ...buildWatchedRange(46298, 2, 63, 136),
          // User watched 2 of the 4 aired episodes in S3
          ...buildWatchedRange(46298, 3, 137, 138),
        },
      },
    ]);
    mockGetTVShowDetails.mockResolvedValue(
      buildShowDetails({
        id: 46298,
        status: 'Returning Series',
        seasons: [
          { season_number: 1, episode_count: 62, air_date: '2011-10-02' },
          { season_number: 2, episode_count: 74, air_date: '2012-12-15' },
          { season_number: 3, episode_count: 12, air_date: '2026-03-01' },
        ],
        last_episode_to_air: {
          season_number: 3,
          episode_number: 140,
          air_date: '2026-03-08',
        },
      })
    );
    mockGetSeasonDetails.mockResolvedValue(
      buildSeasonDetails([
        { season_number: 3, episode_number: 137, name: 'S3E1', air_date: '2026-03-01' },
        { season_number: 3, episode_number: 138, name: 'S3E2', air_date: '2026-03-03' },
        { season_number: 3, episode_number: 139, name: 'S3E3', air_date: '2026-03-05' },
        { season_number: 3, episode_number: 140, name: 'S3E4', air_date: '2026-03-08' },
        { season_number: 3, episode_number: 141, name: 'S3E5', air_date: '2026-03-15' },
      ])
    );

    const client = createQueryClient();
    const { result } = renderHook(() => useCurrentlyWatching(), {
      wrapper: createWrapper(client),
    });

    await waitFor(() => {
      expect((result.current.data[0]?.nextEpisode as any)?.title).toBe('S3E3');
    });

    expect(result.current.data[0]).toEqual(
      expect.objectContaining({
        tvShowId: 46298,
        // 138 watched out of 148 total = 93%
        percentage: 93,
        // 2 unwatched aired episodes (139, 140) * 30 min = 60 min
        timeRemaining: 60,
        nextEpisode: {
          kind: 'unwatched',
          season: 3,
          episode: 139,
          title: 'S3E3',
        },
      })
    );
  });

  it('handles standard 1-based show as regression check', async () => {
    mockGetAllWatchedShows.mockResolvedValue([
      {
        metadata: {
          tvShowName: 'Standard Show',
          posterPath: '/standard.jpg',
          lastUpdated: 5000,
        },
        episodes: {
          ...buildWatchedRange(800, 1, 1, 10),
          ...buildWatchedRange(800, 2, 1, 2),
        },
      },
    ]);
    mockGetTVShowDetails.mockResolvedValue(
      buildShowDetails({
        id: 800,
        status: 'Returning Series',
        seasons: [
          { season_number: 1, episode_count: 10, air_date: '2025-01-01' },
          { season_number: 2, episode_count: 10, air_date: '2026-03-01' },
        ],
        last_episode_to_air: {
          season_number: 2,
          episode_number: 5,
          air_date: '2026-03-08',
        },
      })
    );
    mockGetSeasonDetails.mockResolvedValue(
      buildSeasonDetails([
        { season_number: 2, episode_number: 1, name: 'S2E1', air_date: '2026-03-01' },
        { season_number: 2, episode_number: 2, name: 'S2E2', air_date: '2026-03-02' },
        { season_number: 2, episode_number: 3, name: 'S2E3', air_date: '2026-03-03' },
        { season_number: 2, episode_number: 4, name: 'S2E4', air_date: '2026-03-05' },
        { season_number: 2, episode_number: 5, name: 'S2E5', air_date: '2026-03-08' },
        { season_number: 2, episode_number: 6, name: 'S2E6', air_date: '2026-03-15' },
      ])
    );

    const client = createQueryClient();
    const { result } = renderHook(() => useCurrentlyWatching(), {
      wrapper: createWrapper(client),
    });

    await waitFor(() => {
      expect((result.current.data[0]?.nextEpisode as any)?.title).toBe('S2E3');
    });

    expect(result.current.data[0]).toEqual(
      expect.objectContaining({
        tvShowId: 800,
        // 12 watched out of 20 total = 60%
        percentage: 60,
        // 3 unwatched aired episodes (3, 4, 5) * 30 min = 90 min
        timeRemaining: 90,
        nextEpisode: {
          kind: 'unwatched',
          season: 2,
          episode: 3,
          title: 'S2E3',
        },
      })
    );
  });

  it('handles fallback heuristic for freshly-started continuous season when season-details query is pending', async () => {
    let resolveSeasonDetails!: (value: any) => void;
    const pendingSeasonDetailsPromise = new Promise((resolve) => {
      resolveSeasonDetails = resolve;
    });

    mockGetAllWatchedShows.mockResolvedValue([
      {
        metadata: {
          tvShowName: 'Continuous Fresh Season Show',
          posterPath: null,
          lastUpdated: 5000,
        },
        episodes: {
          ...buildWatchedRange(714, 1, 1, 62),
        },
      },
    ]);
    mockGetTVShowDetails.mockResolvedValue(
      buildShowDetails({
        id: 714,
        status: 'Returning Series',
        seasons: [
          { season_number: 1, episode_count: 62, air_date: '2020-01-01' },
          { season_number: 2, episode_count: 74, air_date: '2026-03-01' },
        ],
        last_episode_to_air: {
          season_number: 2,
          episode_number: 65,
          air_date: '2026-03-05',
        },
      })
    );
    mockGetSeasonDetails.mockImplementation(() => pendingSeasonDetailsPromise);

    const client = createQueryClient();
    const { result } = renderHook(() => useCurrentlyWatching(), {
      wrapper: createWrapper(client),
    });

    // 1 & 2: While season details query is still pending, verify fallback heuristic
    await waitFor(() => {
      expect(result.current.data).toHaveLength(1);
    });

    const pendingResult = result.current.data[0];
    expect(pendingResult.nextEpisode).toEqual({
      kind: 'unwatched',
      season: 2,
      episode: 63,
      title: i18n.t('media.episodeNumber', { number: 63 }),
    });

    // 3: Once season-details query resolves, verify result stays consistent (S2E63 with real title, no flicker)
    act(() => {
      resolveSeasonDetails(
        buildSeasonDetails([
          {
            season_number: 2,
            episode_number: 63,
            name: 'S2 Ep 63 Real Title',
            air_date: '2026-03-01',
          },
          {
            season_number: 2,
            episode_number: 64,
            name: 'S2 Ep 64 Real Title',
            air_date: '2026-03-03',
          },
          {
            season_number: 2,
            episode_number: 65,
            name: 'S2 Ep 65 Real Title',
            air_date: '2026-03-05',
          },
        ])
      );
    });

    await waitFor(() => {
      expect(result.current.data[0].nextEpisode).toEqual({
        kind: 'unwatched',
        season: 2,
        episode: 63,
        title: 'S2 Ep 63 Real Title',
      });
    });
  });

  it('treats standard show with later season episode exceeding prior count as standard 1-based numbering when season details pending', async () => {
    let resolveSeasonDetails!: (value: any) => void;
    const pendingSeasonDetailsPromise = new Promise((resolve) => {
      resolveSeasonDetails = resolve;
    });

    mockGetAllWatchedShows.mockResolvedValue([
      {
        metadata: {
          tvShowName: 'Standard Show Later Season',
          posterPath: null,
          lastUpdated: 5000,
        },
        episodes: {
          ...buildWatchedRange(805, 1, 1, 5),
        },
      },
    ]);
    mockGetTVShowDetails.mockResolvedValue(
      buildShowDetails({
        id: 805,
        status: 'Returning Series',
        seasons: [
          { season_number: 1, episode_count: 5, air_date: '2025-01-01' },
          { season_number: 2, episode_count: 20, air_date: '2026-03-01' },
        ],
        last_episode_to_air: {
          season_number: 2,
          episode_number: 6,
          air_date: '2026-03-08',
        },
      })
    );
    mockGetSeasonDetails.mockImplementation(() => pendingSeasonDetailsPromise);

    const client = createQueryClient();
    const { result } = renderHook(() => useCurrentlyWatching(), {
      wrapper: createWrapper(client),
    });

    await waitFor(() => {
      expect(result.current.data).toHaveLength(1);
    });

    const pendingResult = result.current.data[0];
    expect(pendingResult).toEqual(
      expect.objectContaining({
        tvShowId: 805,
        percentage: 20,
        timeRemaining: 180,
        nextEpisode: {
          kind: 'unwatched',
          season: 2,
          episode: 1,
          title: i18n.t('media.episodeNumber', { number: 1 }),
        },
      })
    );

    act(() => {
      resolveSeasonDetails(
        buildSeasonDetails([
          { season_number: 2, episode_number: 1, name: 'S2E1 Real Title', air_date: '2026-03-01' },
          { season_number: 2, episode_number: 2, name: 'S2E2', air_date: '2026-03-02' },
          { season_number: 2, episode_number: 3, name: 'S2E3', air_date: '2026-03-03' },
          { season_number: 2, episode_number: 4, name: 'S2E4', air_date: '2026-03-04' },
          { season_number: 2, episode_number: 5, name: 'S2E5', air_date: '2026-03-05' },
          { season_number: 2, episode_number: 6, name: 'S2E6', air_date: '2026-03-08' },
        ])
      );
    });

    await waitFor(() => {
      expect(result.current.data[0].nextEpisode).toEqual({
        kind: 'unwatched',
        season: 2,
        episode: 1,
        title: 'S2E1 Real Title',
      });
    });
  });

  it('evaluates pending window behavior for standard show with large season count (S1=30, S2=40, S2E35)', async () => {
    let resolveSeasonDetails!: (value: any) => void;
    const pendingSeasonDetailsPromise = new Promise((resolve) => {
      resolveSeasonDetails = resolve;
    });

    mockGetAllWatchedShows.mockResolvedValue([
      {
        metadata: {
          tvShowName: 'Large Standard Show',
          posterPath: null,
          lastUpdated: 5000,
        },
        episodes: {
          ...buildWatchedRange(806, 1, 1, 30),
        },
      },
    ]);
    mockGetTVShowDetails.mockResolvedValue(
      buildShowDetails({
        id: 806,
        status: 'Returning Series',
        seasons: [
          { season_number: 1, episode_count: 30, air_date: '2024-01-01' },
          { season_number: 2, episode_count: 40, air_date: '2026-03-01' },
        ],
        last_episode_to_air: {
          season_number: 2,
          episode_number: 35,
          air_date: '2026-03-08',
        },
      })
    );
    mockGetSeasonDetails.mockImplementation(() => pendingSeasonDetailsPromise);

    const client = createQueryClient();
    const { result } = renderHook(() => useCurrentlyWatching(), {
      wrapper: createWrapper(client),
    });

    await waitFor(() => {
      expect(result.current.data).toHaveLength(1);
    });

    const pendingResult = result.current.data[0];
    // During the pending window before S2 details resolve:
    // Fallback heuristic flags continuous (35 > 30 && 30 >= 30), guessing S2E31 instead of S2E1
    expect(pendingResult).toEqual(
      expect.objectContaining({
        tvShowId: 806,
        percentage: 43,
        timeRemaining: 150, // 5 unwatched (31-35) * 30 min
        nextEpisode: {
          kind: 'unwatched',
          season: 2,
          episode: 31,
          title: i18n.t('media.episodeNumber', { number: 31 }),
        },
      })
    );

    // Resolve season details with real TMDB 1-based episodes 1..35
    const realEpisodes: Array<Record<string, unknown>> = [];
    for (let ep = 1; ep <= 35; ep++) {
      realEpisodes.push({
        season_number: 2,
        episode_number: ep,
        name: ep === 1 ? 'S2E1 Real Title' : `Episode ${ep}`,
        air_date: '2026-03-08',
      });
    }

    act(() => {
      resolveSeasonDetails(buildSeasonDetails(realEpisodes));
    });

    // Once resolved, Signal 1 overrides: self-corrects to S2E1 with full 35 unwatched episodes (1050 min)
    await waitFor(() => {
      expect(result.current.data[0]).toEqual(
        expect.objectContaining({
          tvShowId: 806,
          percentage: 43,
          timeRemaining: 1050, // 35 unwatched (1-35) * 30 min
          nextEpisode: {
            kind: 'unwatched',
            season: 2,
            episode: 1,
            title: 'S2E1 Real Title',
          },
        })
      );
    });
  });

  it('does not lock isContinuous to false when target is Season 1 and later season carries continuation evidence', async () => {
    mockGetAllWatchedShows.mockResolvedValue([
      {
        metadata: {
          tvShowName: 'Continuous Show S1 Active',
          posterPath: null,
          lastUpdated: 5000,
        },
        episodes: {
          ...buildWatchedRange(901, 1, 1, 10),
        },
      },
    ]);
    mockGetTVShowDetails.mockResolvedValue(
      buildShowDetails({
        id: 901,
        status: 'Returning Series',
        seasons: [
          { season_number: 1, episode_count: 62, air_date: '2020-01-01' },
          { season_number: 2, episode_count: 74, air_date: '2026-03-01' },
        ],
        last_episode_to_air: {
          season_number: 2,
          episode_number: 65,
          air_date: '2026-03-08',
        },
      })
    );
    // S1 details loaded (begins at episode 1)
    const s1Episodes: Array<Record<string, unknown>> = [];
    for (let ep = 1; ep <= 62; ep++) {
      s1Episodes.push({
        season_number: 1,
        episode_number: ep,
        name: `S1 Episode ${ep}`,
        air_date: '2020-01-01',
      });
    }
    mockGetSeasonDetails.mockResolvedValue(buildSeasonDetails(s1Episodes));

    const client = createQueryClient();
    const { result } = renderHook(() => useCurrentlyWatching(), {
      wrapper: createWrapper(client),
    });

    await waitFor(() => {
      expect((result.current.data[0]?.nextEpisode as any)?.title).toBe('S1 Episode 11');
    });

    // Verify S1 details starting at 1 did not lock isContinuous to false:
    // With isContinuous = true:
    // - totalAiredEpisodes = 65 (62 in S1 + 3 in S2: 63, 64, 65)
    // - remainingAiredEpisodes = 52 (S1 unwatched: 11-62) + 3 (S2 continuous unwatched: 63-65) = 55
    // - timeRemaining = 55 * 30 = 1650 min (NOT 117 * 30 = 3510 min from false standard scanning)
    expect(result.current.data[0]).toEqual(
      expect.objectContaining({
        tvShowId: 901,
        percentage: 7, // 10 watched / 136 total
        timeRemaining: 1650,
        nextEpisode: {
          kind: 'unwatched',
          season: 1,
          episode: 11,
          title: 'S1 Episode 11',
        },
      })
    );
  });

  it('correctly short-circuits to false when loaded Season 2 data begins at episode 1', async () => {
    mockGetAllWatchedShows.mockResolvedValue([
      {
        metadata: {
          tvShowName: 'Standard Show Loaded S2',
          posterPath: null,
          lastUpdated: 5000,
        },
        episodes: {
          ...buildWatchedRange(902, 1, 1, 10),
        },
      },
    ]);
    mockGetTVShowDetails.mockResolvedValue(
      buildShowDetails({
        id: 902,
        status: 'Returning Series',
        seasons: [
          { season_number: 1, episode_count: 10, air_date: '2025-01-01' },
          { season_number: 2, episode_count: 20, air_date: '2026-03-01' },
        ],
        last_episode_to_air: {
          season_number: 2,
          episode_number: 6,
          air_date: '2026-03-08',
        },
      })
    );
    // S2 details loaded and starts at episode 1
    mockGetSeasonDetails.mockResolvedValue(
      buildSeasonDetails([
        { season_number: 2, episode_number: 1, name: 'S2 Premiere', air_date: '2026-03-01' },
        { season_number: 2, episode_number: 2, name: 'S2 Episode 2', air_date: '2026-03-02' },
        { season_number: 2, episode_number: 3, name: 'S2 Episode 3', air_date: '2026-03-03' },
        { season_number: 2, episode_number: 4, name: 'S2 Episode 4', air_date: '2026-03-04' },
        { season_number: 2, episode_number: 5, name: 'S2 Episode 5', air_date: '2026-03-05' },
        { season_number: 2, episode_number: 6, name: 'S2 Episode 6', air_date: '2026-03-08' },
      ])
    );

    const client = createQueryClient();
    const { result } = renderHook(() => useCurrentlyWatching(), {
      wrapper: createWrapper(client),
    });

    await waitFor(() => {
      expect((result.current.data[0]?.nextEpisode as any)?.title).toBe('S2 Premiere');
    });

    // Verify S2 beginning at 1 short-circuits isContinuous to false:
    expect(result.current.data[0]).toEqual(
      expect.objectContaining({
        tvShowId: 902,
        percentage: 33, // 10 watched / 30 total
        timeRemaining: 180, // 6 unwatched aired (1-6) * 30 min
        nextEpisode: {
          kind: 'unwatched',
          season: 2,
          episode: 1,
          title: 'S2 Premiere',
        },
      })
    );
  });

  it('detects continuous numbering via unconditional current-season-count check when target is S1 and lastAired is in S3', async () => {
    // Direct check: Verify isContinuousNumbering evaluates true regardless of target season
    expect(
      isContinuousNumbering(
        [
          [1, 62],
          [2, 74],
          [3, 12],
        ],
        { seasonNumber: 3, episodeNumber: 148 },
        {},
        new Map(),
        1 // target season 1
      )
    ).toBe(true);

    expect(
      isContinuousNumbering(
        [
          [1, 62],
          [2, 74],
          [3, 12],
        ],
        { seasonNumber: 3, episodeNumber: 148 },
        {},
        new Map(),
        2 // target season 2 (previously returned false due to target-season gating)
      )
    ).toBe(true);

    mockGetAllWatchedShows.mockResolvedValue([
      {
        metadata: {
          tvShowName: 'Continuous Multi-Season Show',
          posterPath: null,
          lastUpdated: 5000,
        },
        episodes: {
          ...buildWatchedRange(903, 1, 1, 10),
        },
      },
    ]);
    mockGetTVShowDetails.mockResolvedValue(
      buildShowDetails({
        id: 903,
        status: 'Returning Series',
        seasons: [
          { season_number: 1, episode_count: 62, air_date: '2020-01-01' },
          { season_number: 2, episode_count: 74, air_date: '2022-01-01' },
          { season_number: 3, episode_count: 12, air_date: '2026-03-01' },
        ],
        last_episode_to_air: {
          season_number: 3,
          episode_number: 148,
          air_date: '2026-03-08',
        },
      })
    );
    // S1 details loaded (begins at episode 1, 62 episodes)
    const s1Episodes: Array<Record<string, unknown>> = [];
    for (let ep = 1; ep <= 62; ep++) {
      s1Episodes.push({
        season_number: 1,
        episode_number: ep,
        name: `S1 Episode ${ep}`,
        air_date: '2020-01-01',
      });
    }
    mockGetSeasonDetails.mockResolvedValue(buildSeasonDetails(s1Episodes));

    const client = createQueryClient();
    const { result } = renderHook(() => useCurrentlyWatching(), {
      wrapper: createWrapper(client),
    });

    await waitFor(() => {
      expect((result.current.data[0]?.nextEpisode as any)?.title).toBe('S1 Episode 11');
    });

    // Verify continuous detection via definitive proof (148 > 12):
    // - totalAiredEpisodes = 148
    // - remainingAiredEpisodes: S1 (52: 11-62) + S2 continuous (74: 63-136) + S3 continuous (12: 137-148) = 138
    // - timeRemaining = 138 * 30 min = 4140 min
    expect(result.current.data[0]).toEqual(
      expect.objectContaining({
        tvShowId: 903,
        percentage: 7, // 10 watched / 148 total
        timeRemaining: 4140,
        nextEpisode: {
          kind: 'unwatched',
          season: 1,
          episode: 11,
          title: 'S1 Episode 11',
        },
      })
    );
  });

  describe('isTmdb404', () => {
    it('identifies 404 from status property, response.status, and error message', () => {
      expect(isTmdb404({ status: 404 })).toBe(true);
      expect(isTmdb404({ response: { status: 404 } })).toBe(true);
      expect(isTmdb404(new Error('TMDB API error: 404'))).toBe(true);
      expect(isTmdb404({ status: 500 })).toBe(false);
      expect(isTmdb404({ response: { status: 500 } })).toBe(false);
      expect(isTmdb404(null)).toBe(false);
      expect(isTmdb404('string error')).toBe(false);
    });
  });

  it('handles permanent 404 from TMDB by marking show as isUnavailable', async () => {
    mockGetAllWatchedShows.mockResolvedValue([
      {
        episodes: buildWatchedRange(306684, 1, 1, 12),
        metadata: {
          tvShowName: 'Dead TMDB Show',
          posterPath: '/dead.jpg',
          lastUpdated: 5000,
        },
      },
    ]);
    mockGetTVShowDetails.mockRejectedValue({
      status: 404,
      message: 'Not found',
    });

    const client = createQueryClient();
    const { result } = renderHook(() => useCurrentlyWatching(), {
      wrapper: createWrapper(client),
    });

    await waitFor(() => {
      expect(result.current.data.length).toBe(1);
    });

    expect(result.current.data[0]).toEqual(
      expect.objectContaining({
        tvShowId: 306684,
        tvShowName: 'Dead TMDB Show',
        isUnavailable: true,
        isHidden: true,
        percentage: 0,
        timeRemaining: 0,
        nextEpisode: null,
      })
    );
    expect(result.current.error).toBeNull();
  });

  it('does NOT mark a show as isUnavailable on transient 500 failure and retains error state', async () => {
    mockGetAllWatchedShows.mockResolvedValue([
      {
        episodes: buildWatchedRange(101, 1, 1, 5),
        metadata: {
          tvShowName: 'Healthy Show',
          posterPath: '/healthy.jpg',
          lastUpdated: 5000,
        },
      },
    ]);
    mockGetTVShowDetails.mockRejectedValue({
      status: 500,
      message: 'Internal Server Error',
    });

    const client = createQueryClient();
    const { result } = renderHook(() => useCurrentlyWatching(), {
      wrapper: createWrapper(client),
    });

    await waitFor(
      () => {
        expect(result.current.isLoading).toBe(false);
      },
      { timeout: 5000 }
    );

    // Should NOT add unavailable show to data
    expect(result.current.data).toEqual([]);
    expect(result.current.error).toBe('Failed to load show details.');
  });
});

describe('useCurrentlyWatching continueWatchingFrom', () => {
  beforeAll(() => {
    notifyManager.setNotifyFunction((fn: () => void) => act(fn));
  });

  afterAll(() => {
    notifyManager.setNotifyFunction((fn: () => void) => fn());
  });

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers().setSystemTime(new Date('2026-03-09T12:00:00Z'));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  const TV_ID = 900;

  /** Watched episodes of season `season`, by episode number. */
  const watched = (season: number, episodes: number[], airDate = '2026-01-01') =>
    Object.fromEntries(
      episodes.map((episode) => [
        `${season}_${episode}`,
        {
          episodeId: season * 1000 + episode,
          tvShowId: TV_ID,
          seasonNumber: season,
          episodeNumber: episode,
          watchedAt: 1000 + episode,
          episodeName: `S${season}E${episode} name`,
          episodeAirDate: airDate,
        },
      ])
    );

  /** A show whose seasons each have `episodeCount` episodes, named `S{n}E{m} name`. */
  const mockShow = ({
    episodes,
    seasons,
    lastAired,
    nextToAir = null,
    status = 'Returning Series',
  }: {
    episodes: Record<string, unknown>;
    seasons: number[];
    lastAired: { season: number; episode: number };
    nextToAir?: { season: number; episode: number; name: string } | null;
    status?: string;
  }) => {
    mockGetAllWatchedShows.mockResolvedValue([
      { metadata: { tvShowName: 'Skipping Show', posterPath: null, lastUpdated: 5000 }, episodes },
    ]);
    mockGetTVShowDetails.mockResolvedValue(
      buildShowDetails({
        id: TV_ID,
        status,
        seasons: seasons.map((count, index) => ({
          season_number: index + 1,
          episode_count: count,
          air_date: '2026-01-01',
        })),
        last_episode_to_air: {
          season_number: lastAired.season,
          episode_number: lastAired.episode,
          air_date: '2026-03-01',
        },
        next_episode_to_air: nextToAir
          ? {
              season_number: nextToAir.season,
              episode_number: nextToAir.episode,
              name: nextToAir.name,
              air_date: '2026-03-20',
            }
          : null,
      })
    );
    mockGetSeasonDetails.mockImplementation(async (_tvId: number, season: number) =>
      buildSeasonDetails(
        Array.from({ length: seasons[season - 1] ?? 0 }, (_, index) => ({
          season_number: season,
          episode_number: index + 1,
          name: `S${season}E${index + 1} name`,
          air_date:
            season < lastAired.season ||
            (season === lastAired.season && index + 1 <= lastAired.episode)
              ? '2026-02-01'
              : '2026-03-20',
        }))
      )
    );
  };

  const renderShow = async (continueWatchingFrom?: 'first-unwatched' | 'after-furthest') => {
    const client = createQueryClient();
    const { result } = renderHook(
      () => useCurrentlyWatching(continueWatchingFrom ? { continueWatchingFrom } : undefined),
      { wrapper: createWrapper(client) }
    );
    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
      expect(result.current.data).toHaveLength(1);
      expect(result.current.data[0].nextEpisode).not.toBeNull();
      if (result.current.data[0].nextEpisode?.kind === 'unwatched') {
        expect(result.current.data[0].nextEpisode.title).toMatch(/ name$/);
      }
    });
    return result.current.data[0];
  };

  it('suggests the skipped episode by default, and the one after the furthest when asked', async () => {
    // Watched 1–4 and 6 of 10 aired episodes.
    mockShow({
      episodes: watched(1, [1, 2, 3, 4, 6]),
      seasons: [10],
      lastAired: { season: 1, episode: 10 },
    });

    const firstUnwatched = await renderShow();
    expect(firstUnwatched).toEqual(
      expect.objectContaining({
        nextEpisode: { kind: 'unwatched', season: 1, episode: 5, title: 'S1E5 name' },
        skippedCount: 0,
        percentage: 50,
        timeRemaining: 150,
      })
    );

    const afterFurthest = await renderShow('after-furthest');
    expect(afterFurthest).toEqual(
      expect.objectContaining({
        nextEpisode: { kind: 'unwatched', season: 1, episode: 7, title: 'S1E7 name' },
        skippedCount: 1,
        // Progress and time remaining still count the skipped episode.
        percentage: 50,
        timeRemaining: 150,
      })
    );
  });

  it('continues in a later season, fetching that season for the episode name', async () => {
    mockShow({
      episodes: { ...watched(1, [1, 2, 4, 5, 6, 7, 8, 9, 10]), ...watched(2, [1, 2]) },
      seasons: [10, 10],
      lastAired: { season: 2, episode: 10 },
    });

    expect((await renderShow('first-unwatched')).nextEpisode).toEqual({
      kind: 'unwatched',
      season: 1,
      episode: 3,
      title: 'S1E3 name',
    });
    expect(mockGetSeasonDetails).toHaveBeenCalledWith(TV_ID, 1);

    mockGetSeasonDetails.mockClear();
    const afterFurthest = await renderShow('after-furthest');
    expect(afterFurthest.nextEpisode).toEqual({
      kind: 'unwatched',
      season: 2,
      episode: 3,
      title: 'S2E3 name',
    });
    expect(afterFurthest.skippedCount).toBe(1);
    expect(mockGetSeasonDetails).toHaveBeenCalledWith(TV_ID, 2);
  });

  it('counts a still-airing show as caught up once nothing aired after the furthest episode', async () => {
    mockShow({
      episodes: watched(1, [1, 2, 4]),
      seasons: [6],
      lastAired: { season: 1, episode: 4 },
      nextToAir: { season: 1, episode: 5, name: 'The Reckoning' },
    });

    expect((await renderShow()).nextEpisode).toEqual(
      expect.objectContaining({ kind: 'unwatched', season: 1, episode: 3 })
    );

    expect(await renderShow('after-furthest')).toEqual(
      expect.objectContaining({
        nextEpisode: { kind: 'upcoming', season: 1, episode: 5, title: 'The Reckoning' },
        skippedCount: 1,
        percentage: 50,
      })
    );
  });

  it('counts an ended show as complete once its last episode is watched, keeping the skipped ones', async () => {
    mockShow({
      episodes: watched(1, [1, 2, 4, 5]),
      seasons: [5],
      lastAired: { season: 1, episode: 5 },
      status: 'Ended',
    });

    expect((await renderShow()).nextEpisode).toEqual(
      expect.objectContaining({ kind: 'unwatched', season: 1, episode: 3 })
    );

    expect(await renderShow('after-furthest')).toEqual(
      expect.objectContaining({
        nextEpisode: { kind: 'complete' },
        skippedCount: 1,
        percentage: 80,
      })
    );
  });

  it('treats every aired unwatched episode as skipped when the furthest one has not aired', async () => {
    // Episode 5 was marked watched ahead of its air date; only 1–3 have aired.
    mockShow({
      episodes: { ...watched(1, [1]), ...watched(1, [5], '2026-03-20') },
      seasons: [6],
      lastAired: { season: 1, episode: 3 },
      nextToAir: { season: 1, episode: 4, name: 'Episode Four' },
    });

    expect((await renderShow()).nextEpisode).toEqual(
      expect.objectContaining({ kind: 'unwatched', season: 1, episode: 2 })
    );

    expect(await renderShow('after-furthest')).toEqual(
      expect.objectContaining({
        nextEpisode: expect.objectContaining({ kind: 'upcoming', season: 1, episode: 6 }),
        skippedCount: 2,
      })
    );
  });

  it('reports nothing skipped without gaps, in either mode', async () => {
    mockShow({
      episodes: watched(1, [1, 2, 3]),
      seasons: [6],
      lastAired: { season: 1, episode: 6 },
    });

    const firstUnwatched = await renderShow();
    const afterFurthest = await renderShow('after-furthest');

    expect(afterFurthest).toEqual(firstUnwatched);
    expect(afterFurthest.nextEpisode).toEqual(
      expect.objectContaining({ kind: 'unwatched', season: 1, episode: 4 })
    );
    expect(afterFurthest.skippedCount).toBe(0);
  });
});

describe('useCurrentlyWatching rewatch sessions', () => {
  beforeAll(() => {
    notifyManager.setNotifyFunction((fn: () => void) => act(fn));
  });

  afterAll(() => {
    notifyManager.setNotifyFunction((fn: () => void) => fn());
  });

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers().setSystemTime(new Date('2026-03-09T12:00:00Z'));
    mockGetShowRewatches.mockResolvedValue({});
    mockEndSession.mockResolvedValue(undefined);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  const TV_ID = 950;
  const START = 10_000;

  /** Every episode of `seasons` watched before the session (watchedAt 1000 + episode). */
  const watchedAll = (seasons: number[]) =>
    Object.fromEntries(
      seasons.flatMap((count, index) =>
        Array.from({ length: count }, (_, episodeIndex) => {
          const season = index + 1;
          const episode = episodeIndex + 1;
          return [
            `${season}_${episode}`,
            {
              episodeId: season * 1000 + episode,
              tvShowId: TV_ID,
              seasonNumber: season,
              episodeNumber: episode,
              watchedAt: 1000 + episode,
              episodeName: `S${season}E${episode} name`,
              episodeAirDate: '2026-01-01',
            },
          ];
        })
      )
    );

  /** An ended show, fully watched, with `seasons[n]` episodes per season. */
  const mockShow = ({
    seasons,
    session,
    hasRewatches = false,
    episodes = watchedAll(seasons),
  }: {
    seasons: number[];
    session?: { startedAt: number; season?: number };
    hasRewatches?: boolean;
    episodes?: Record<string, unknown>;
  }) => {
    mockGetAllWatchedShows.mockResolvedValue([
      {
        metadata: {
          tvShowName: 'Rewatched Show',
          posterPath: null,
          lastUpdated: 5000,
          ...(hasRewatches ? { hasRewatches: true } : {}),
          ...(session ? { rewatchSession: session } : {}),
        },
        episodes,
      },
    ]);
    mockGetTVShowDetails.mockResolvedValue(
      buildShowDetails({
        id: TV_ID,
        status: 'Ended',
        seasons: seasons.map((count, index) => ({
          season_number: index + 1,
          episode_count: count,
          air_date: '2026-01-01',
        })),
        last_episode_to_air: {
          season_number: seasons.length,
          episode_number: seasons[seasons.length - 1],
          air_date: '2026-02-01',
        },
      })
    );
    mockGetSeasonDetails.mockImplementation(async (_tvId: number, season: number) =>
      buildSeasonDetails(
        Array.from({ length: seasons[season - 1] ?? 0 }, (_, index) => ({
          season_number: season,
          episode_number: index + 1,
          name: `S${season}E${index + 1} name`,
          air_date: '2026-02-01',
        }))
      )
    );
  };

  const renderShow = async (continueWatchingFrom?: 'first-unwatched' | 'after-furthest') => {
    const client = createQueryClient();
    const { result } = renderHook(
      () => useCurrentlyWatching(continueWatchingFrom ? { continueWatchingFrom } : undefined),
      { wrapper: createWrapper(client) }
    );
    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
      expect(result.current.data).toHaveLength(1);
      if (result.current.data[0].nextEpisode?.kind === 'unwatched') {
        expect(result.current.data[0].nextEpisode.title).toMatch(/ name$/);
      }
    });
    return result.current.data[0];
  };

  it('follows a whole-show rewatch of a finished show', async () => {
    mockShow({ seasons: [4, 4], session: { startedAt: START }, hasRewatches: true });
    // S1E1 and S1E2 rewatched since the start; S1E3 rewatched before it.
    mockGetShowRewatches.mockResolvedValue({
      '1_1': { a: START + 1 },
      '1_2': { b: START + 2 },
      '1_3': { c: START - 1 },
    });

    expect(await renderShow()).toEqual(
      expect.objectContaining({
        nextEpisode: { kind: 'unwatched', season: 1, episode: 3, title: 'S1E3 name' },
        percentage: 25,
        timeRemaining: 6 * 30,
        rewatch: { done: 2, total: 8 },
      })
    );
    expect(mockGetShowRewatches).toHaveBeenCalledWith(TV_ID);
    expect(mockEndSession).not.toHaveBeenCalled();
  });

  it('starts a fresh rewatch at the first episode, reading no rewatches when there are none', async () => {
    mockShow({ seasons: [3], session: { startedAt: START } });

    expect(await renderShow()).toEqual(
      expect.objectContaining({
        nextEpisode: { kind: 'unwatched', season: 1, episode: 1, title: 'S1E1 name' },
        percentage: 0,
        rewatch: { done: 0, total: 3 },
      })
    );
    expect(mockGetShowRewatches).not.toHaveBeenCalled();
  });

  it('follows only its season in a season rewatch', async () => {
    mockShow({ seasons: [3, 4, 2], session: { startedAt: START, season: 2 }, hasRewatches: true });
    mockGetShowRewatches.mockResolvedValue({ '2_1': { a: START + 1 }, '1_1': { b: START + 1 } });

    expect(await renderShow()).toEqual(
      expect.objectContaining({
        nextEpisode: { kind: 'unwatched', season: 2, episode: 2, title: 'S2E2 name' },
        percentage: 25,
        timeRemaining: 3 * 30,
        rewatch: { season: 2, done: 1, total: 4 },
      })
    );
  });

  it('goes on after the furthest rewatched episode when set to, then back to the skipped ones', async () => {
    mockShow({ seasons: [4], session: { startedAt: START }, hasRewatches: true });
    mockGetShowRewatches.mockResolvedValue({ '1_1': { a: START + 1 }, '1_3': { b: START + 3 } });

    expect((await renderShow('after-furthest')).nextEpisode).toEqual(
      expect.objectContaining({ season: 1, episode: 4 })
    );

    mockGetShowRewatches.mockResolvedValue({
      '1_1': { a: START + 1 },
      '1_3': { b: START + 3 },
      '1_4': { c: START + 4 },
    });
    expect(await renderShow('after-furthest')).toEqual(
      expect.objectContaining({
        nextEpisode: expect.objectContaining({ season: 1, episode: 2 }),
        skippedCount: 1,
      })
    );
  });

  it('shows a finished rewatch as complete again and ends the session', async () => {
    mockShow({ seasons: [2], session: { startedAt: START }, hasRewatches: true });
    mockGetShowRewatches.mockResolvedValue({ '1_1': { a: START + 1 }, '1_2': { b: START + 2 } });

    const show = await renderShow();
    expect(show.nextEpisode).toEqual({ kind: 'complete' });
    expect(show).not.toHaveProperty('rewatch');
    await waitFor(() =>
      expect(mockEndSession).toHaveBeenCalledWith(TV_ID, { onlyIfStartedAt: START })
    );
  });

  it('ends a session whose season has nothing watched left', async () => {
    const episodes = watchedAll([2]);
    mockShow({ seasons: [2, 2], session: { startedAt: START, season: 2 }, episodes });

    const show = await renderShow();
    expect(show).not.toHaveProperty('rewatch');
    await waitFor(() =>
      expect(mockEndSession).toHaveBeenCalledWith(TV_ID, { onlyIfStartedAt: START })
    );
  });

  it('waits for the rewatch counts rather than showing the rewatch at 0%', async () => {
    mockShow({ seasons: [4], session: { startedAt: START }, hasRewatches: true });
    let resolveRewatches: (value: unknown) => void = () => {};
    mockGetShowRewatches.mockImplementation(
      () => new Promise((resolve) => (resolveRewatches = resolve))
    );
    const client = createQueryClient();
    const { result } = renderHook(() => useCurrentlyWatching(), {
      wrapper: createWrapper(client),
    });

    await waitFor(() => expect(mockGetShowRewatches).toHaveBeenCalled());
    // Its only show is waiting: loading, never the empty state.
    expect(result.current.data).toHaveLength(0);
    expect(result.current.isLoading).toBe(true);

    await act(async () => {
      resolveRewatches({ '1_1': { a: START + 1 } });
    });
    await waitFor(() =>
      expect(result.current.data[0]).toEqual(
        expect.objectContaining({ rewatch: { done: 1, total: 4 } })
      )
    );
  });

  it("shows the show as it is when its rewatch counts can't be read", async () => {
    mockShow({ seasons: [2], session: { startedAt: START }, hasRewatches: true });
    mockGetShowRewatches.mockRejectedValue(new Error('offline'));

    const show = await renderShow();
    expect(show.nextEpisode).toEqual({ kind: 'complete' });
    expect(show).not.toHaveProperty('rewatch');
    expect(mockEndSession).not.toHaveBeenCalled();
  });

  it("fetches the rewatch's season for its name when TMDB has no last aired episode", async () => {
    mockShow({ seasons: [3, 3], session: { startedAt: START } });
    mockGetTVShowDetails.mockResolvedValue(
      buildShowDetails({
        id: TV_ID,
        status: 'Ended',
        seasons: [
          { season_number: 1, episode_count: 3, air_date: '2026-01-01' },
          { season_number: 2, episode_count: 3, air_date: '2026-01-15' },
        ],
        last_episode_to_air: null,
      })
    );

    const show = await renderShow();
    expect(show.nextEpisode).toEqual({
      kind: 'unwatched',
      season: 1,
      episode: 1,
      title: 'S1E1 name',
    });
    expect(mockGetSeasonDetails).toHaveBeenCalledWith(TV_ID, 1);
  });
});
