import type { Episode } from '@/src/api/tmdb';
import { READ_QUERY_CACHE_WINDOWS } from '@/src/config/readOptimization';
import { episodeTrackingService } from '@/src/services/EpisodeTrackingService';
import { listService } from '@/src/services/ListService';
import { useQuery } from '@tanstack/react-query';

const mockInvalidateQueries = jest.fn();
const mockGetQueryData = jest.fn();
// The show's tracking as the hooks read it; nothing watched unless a test says otherwise.
const mockFetchQuery = jest.fn(
  async (_options?: { queryKey: unknown[] }): Promise<unknown> => null
);

// Mock dependencies
jest.mock('@/src/services/EpisodeTrackingService', () => ({
  episodeTrackingService: {
    markEpisodeWatched: jest.fn().mockResolvedValue(undefined),
    markEpisodeUnwatched: jest.fn().mockResolvedValue(undefined),
    markAllEpisodesWatched: jest.fn().mockResolvedValue(undefined),
    markAllEpisodesUnwatched: jest.fn().mockResolvedValue(undefined),
    markMultipleEpisodesUnwatched: jest
      .fn()
      .mockResolvedValue({ unmarkedCount: 5, wasCancelled: false }),
    markMultipleEpisodesWatched: jest
      .fn()
      .mockResolvedValue({ markedCount: 5, wasCancelled: false }),
    getShowTracking: jest.fn().mockResolvedValue(null),
    isEpisodeWatched: jest.fn().mockReturnValue(false),
    calculateSeasonProgress: jest.fn().mockReturnValue({
      watchedCount: 0,
      totalCount: 10,
      totalAiredCount: 10,
      progressTotalCount: 10,
      percentage: 0,
    }),
    calculateShowProgress: jest.fn().mockReturnValue({
      totalWatched: 0,
      totalEpisodes: 50,
      totalAiredEpisodes: 50,
      progressTotalEpisodes: 50,
      percentage: 0,
      seasonProgress: [],
    }),
  },
}));

jest.mock('@/src/services/ListService', () => ({
  listService: {
    addToList: jest.fn().mockResolvedValue(undefined),
    removeManyFromList: jest.fn().mockResolvedValue(undefined),
  },
}));

jest.mock('@/src/firebase/config', () => ({
  auth: {
    currentUser: { uid: 'test-user-123' },
  },
  db: {},
}));

jest.mock('@tanstack/react-query', () => ({
  useQueryClient: jest.fn(() => ({
    getQueryData: mockGetQueryData,
    fetchQuery: mockFetchQuery,
    setQueryData: jest.fn(),
    invalidateQueries: mockInvalidateQueries,
  })),
  useQuery: jest.fn(() => ({
    data: null,
    isLoading: false,
    error: null,
  })),
  useMutation: jest.fn((config) => {
    return {
      mutate: (params: any) => {
        Promise.resolve(config.mutationFn(params)).then((data) => {
          if (config.onSuccess) {
            return config.onSuccess(data, params, undefined);
          }
          return undefined;
        });
      },
      mutateAsync: async (params: any) => {
        const data = await config.mutationFn(params);
        if (config.onSuccess) {
          await config.onSuccess(data, params, undefined);
        }
        return data;
      },
      isPending: false,
      isError: false,
    };
  }),
}));

// Dynamically import after mocks are set up
import {
  useMarkAllEpisodesUnwatched,
  useMarkAllEpisodesWatched,
  useMarkEpisodeUnwatched,
  useMarkEpisodeWatched,
  useMarkShowAllEpisodesUnwatched,
  useMarkShowAllEpisodesWatched,
  useShowEpisodeTracking,
} from '@/src/hooks/useEpisodeTracking';
import { act, renderHook } from '@testing-library/react-native';

describe('useMarkEpisodeWatched', () => {
  const mockShowMetadata = {
    tvShowName: 'Test Show',
    posterPath: '/test.jpg',
  };
  const mockWatchingAutoAddOptions = {
    showStatus: 'Returning Series',
    shouldAutoAdd: true,
    listMembership: {},
    firstAirDate: '2024-01-01',
    voteAverage: 8.7,
    genreIds: [18, 35],
    isPremium: false,
    currentListCount: 0,
  };

  const mockSeasonEpisodes: Episode[] = [
    {
      id: 1,
      name: 'Episode 1',
      episode_number: 1,
      season_number: 1,
      air_date: '2024-01-01',
      overview: '',
      still_path: null,
      runtime: null,
      vote_average: 8,
    },
    {
      id: 2,
      name: 'Episode 2',
      episode_number: 2,
      season_number: 1,
      air_date: '2024-01-08',
      overview: '',
      still_path: null,
      runtime: null,
      vote_average: 8,
    },
    {
      id: 3,
      name: 'Episode 3',
      episode_number: 3,
      season_number: 1,
      air_date: '2024-01-15',
      overview: '',
      still_path: null,
      runtime: null,
      vote_average: 8,
    },
    {
      id: 4,
      name: 'Episode 4',
      episode_number: 4,
      season_number: 1,
      air_date: '2024-01-22',
      overview: '',
      still_path: null,
      runtime: null,
      vote_average: 8,
    },
    {
      id: 5,
      name: 'Episode 5',
      episode_number: 5,
      season_number: 1,
      air_date: '2024-01-29',
      overview: '',
      still_path: null,
      runtime: null,
      vote_average: 8,
    },
  ];

  beforeEach(() => {
    jest.clearAllMocks();
    mockInvalidateQueries.mockClear();
  });

  it('should only mark current episode when shouldMarkPrevious is false', async () => {
    const { result } = renderHook(() => useMarkEpisodeWatched());

    await act(async () => {
      result.current.mutate({
        tvShowId: 123,
        seasonNumber: 1,
        episodeNumber: 5,
        episodeData: {
          episodeId: 5,
          episodeName: 'Episode 5',
          episodeAirDate: '2024-01-29',
        },
        showMetadata: mockShowMetadata,
        previousEpisodesOptions: {
          seasonEpisodes: mockSeasonEpisodes,
          shouldMarkPrevious: false,
        },
      });
    });

    // Should mark current episode
    expect(episodeTrackingService.markEpisodeWatched).toHaveBeenCalledWith(
      123,
      1,
      5,
      expect.any(Object),
      mockShowMetadata,
      undefined
    );

    // Should NOT mark previous episodes
    expect(episodeTrackingService.markAllEpisodesWatched).not.toHaveBeenCalled();
  });

  it('passes the chosen watch date through to the service', async () => {
    const { result } = renderHook(() => useMarkEpisodeWatched());
    const watchedAt = new Date('2025-06-02T20:00:00Z').getTime();

    await act(async () => {
      result.current.mutate({
        tvShowId: 123,
        seasonNumber: 1,
        episodeNumber: 5,
        episodeData: {
          episodeId: 5,
          episodeName: 'Episode 5',
          episodeAirDate: '2024-01-29',
        },
        showMetadata: mockShowMetadata,
        watchedAt,
      });
    });

    expect(episodeTrackingService.markEpisodeWatched).toHaveBeenCalledWith(
      123,
      1,
      5,
      expect.any(Object),
      mockShowMetadata,
      watchedAt
    );
  });

  it('should mark previous episodes when shouldMarkPrevious is true', async () => {
    const { result } = renderHook(() => useMarkEpisodeWatched());

    await act(async () => {
      result.current.mutate({
        tvShowId: 123,
        seasonNumber: 1,
        episodeNumber: 5,
        episodeData: {
          episodeId: 5,
          episodeName: 'Episode 5',
          episodeAirDate: '2024-01-29',
        },
        showMetadata: mockShowMetadata,
        previousEpisodesOptions: {
          seasonEpisodes: mockSeasonEpisodes,
          shouldMarkPrevious: true,
        },
      });
    });

    // Should mark current episode
    expect(episodeTrackingService.markEpisodeWatched).toHaveBeenCalledWith(
      123,
      1,
      5,
      expect.any(Object),
      mockShowMetadata,
      undefined
    );

    // Should mark previous episodes (1-4)
    expect(episodeTrackingService.markAllEpisodesWatched).toHaveBeenCalledWith(
      123,
      1,
      expect.arrayContaining([
        expect.objectContaining({ episode_number: 1 }),
        expect.objectContaining({ episode_number: 2 }),
        expect.objectContaining({ episode_number: 3 }),
        expect.objectContaining({ episode_number: 4 }),
      ]),
      mockShowMetadata
    );

    // Should have 4 previous episodes
    const callArgs = (episodeTrackingService.markAllEpisodesWatched as jest.Mock).mock.calls[0];
    expect(callArgs[2]).toHaveLength(4);
  });

  it('includes earlier unreleased episodes when auto-marking previous episodes', async () => {
    const seasonEpisodesWithFuture: Episode[] = [
      ...mockSeasonEpisodes.slice(0, 3),
      {
        ...mockSeasonEpisodes[3],
        air_date: '2999-01-22',
      },
      {
        ...mockSeasonEpisodes[4],
        air_date: '2999-01-29',
      },
    ];
    const { result } = renderHook(() => useMarkEpisodeWatched());

    await act(async () => {
      result.current.mutate({
        tvShowId: 123,
        seasonNumber: 1,
        episodeNumber: 5,
        episodeData: {
          episodeId: 5,
          episodeName: 'Episode 5',
          episodeAirDate: '2999-01-29',
        },
        showMetadata: mockShowMetadata,
        previousEpisodesOptions: {
          seasonEpisodes: seasonEpisodesWithFuture,
          shouldMarkPrevious: true,
        },
      });
    });

    const callArgs = (episodeTrackingService.markAllEpisodesWatched as jest.Mock).mock.calls[0];
    expect(callArgs[2]).toHaveLength(4);
    expect(callArgs[2]).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ episode_number: 4, air_date: '2999-01-22' }),
      ])
    );
  });

  it('should not mark previous episodes for episode 1', async () => {
    const { result } = renderHook(() => useMarkEpisodeWatched());

    await act(async () => {
      result.current.mutate({
        tvShowId: 123,
        seasonNumber: 1,
        episodeNumber: 1,
        episodeData: {
          episodeId: 1,
          episodeName: 'Episode 1',
          episodeAirDate: '2024-01-01',
        },
        showMetadata: mockShowMetadata,
        previousEpisodesOptions: {
          seasonEpisodes: mockSeasonEpisodes,
          shouldMarkPrevious: true,
        },
      });
    });

    // Should mark current episode
    expect(episodeTrackingService.markEpisodeWatched).toHaveBeenCalled();

    // Should NOT mark previous episodes (there are none for episode 1)
    expect(episodeTrackingService.markAllEpisodesWatched).not.toHaveBeenCalled();
  });

  it('should work without previousEpisodesOptions', async () => {
    const { result } = renderHook(() => useMarkEpisodeWatched());

    await act(async () => {
      result.current.mutate({
        tvShowId: 123,
        seasonNumber: 1,
        episodeNumber: 5,
        episodeData: {
          episodeId: 5,
          episodeName: 'Episode 5',
          episodeAirDate: '2024-01-29',
        },
        showMetadata: mockShowMetadata,
        // No previousEpisodesOptions
      });
    });

    // Should mark current episode
    expect(episodeTrackingService.markEpisodeWatched).toHaveBeenCalled();

    // Should NOT mark previous episodes
    expect(episodeTrackingService.markAllEpisodesWatched).not.toHaveBeenCalled();
  });

  it('auto-adds the show to Watching after marking all season episodes watched', async () => {
    const { result } = renderHook(() => useMarkAllEpisodesWatched());

    await act(async () => {
      await result.current.mutateAsync({
        tvShowId: 123,
        seasonNumber: 1,
        episodes: mockSeasonEpisodes,
        showMetadata: mockShowMetadata,
        autoAddOptions: mockWatchingAutoAddOptions,
      });
    });

    expect(listService.addToList).toHaveBeenCalledWith(
      'currently-watching',
      {
        id: 123,
        title: 'Test Show',
        name: 'Test Show',
        poster_path: '/test.jpg',
        media_type: 'tv',
        vote_average: 8.7,
        release_date: '2024-01-01',
        first_air_date: '2024-01-01',
        genre_ids: [18, 35],
      },
      'Watching'
    );
  });

  it('does not auto-add the show to Watching if it is already in the list', async () => {
    const { result } = renderHook(() => useMarkAllEpisodesWatched());

    await act(async () => {
      await result.current.mutateAsync({
        tvShowId: 123,
        seasonNumber: 1,
        episodes: mockSeasonEpisodes,
        showMetadata: mockShowMetadata,
        autoAddOptions: {
          ...mockWatchingAutoAddOptions,
          listMembership: { 'currently-watching': true },
        },
      });
    });

    expect(listService.addToList).not.toHaveBeenCalled();
  });

  it('should still mark current episode if markAllEpisodesWatched fails', async () => {
    // Make markAllEpisodesWatched throw an error
    (episodeTrackingService.markAllEpisodesWatched as jest.Mock).mockRejectedValueOnce(
      new Error('Network error')
    );

    const consoleSpy = jest.spyOn(console, 'error').mockImplementation();
    const { result } = renderHook(() => useMarkEpisodeWatched());

    await act(async () => {
      await result.current.mutateAsync({
        tvShowId: 123,
        seasonNumber: 1,
        episodeNumber: 5,
        episodeData: {
          episodeId: 5,
          episodeName: 'Episode 5',
          episodeAirDate: '2024-01-29',
        },
        showMetadata: mockShowMetadata,
        previousEpisodesOptions: {
          seasonEpisodes: mockSeasonEpisodes,
          shouldMarkPrevious: true,
        },
      });
    });

    // Current episode should still be marked
    expect(episodeTrackingService.markEpisodeWatched).toHaveBeenCalledWith(
      123,
      1,
      5,
      expect.any(Object),
      mockShowMetadata,
      undefined
    );

    // markAllEpisodesWatched was called (and failed)
    expect(episodeTrackingService.markAllEpisodesWatched).toHaveBeenCalled();

    // Error was logged but not thrown
    expect(consoleSpy).toHaveBeenCalledWith(
      '[useMarkEpisodeWatched] Mark previous episodes failed:',
      expect.any(Error)
    );

    consoleSpy.mockRestore();
  });

  it('invalidates show and all-shows queries after marking episode watched', async () => {
    const { result } = renderHook(() => useMarkEpisodeWatched());

    await act(async () => {
      await result.current.mutateAsync({
        tvShowId: 123,
        seasonNumber: 1,
        episodeNumber: 5,
        episodeData: {
          episodeId: 5,
          episodeName: 'Episode 5',
          episodeAirDate: '2024-01-29',
        },
        showMetadata: mockShowMetadata,
      });
    });

    expect(mockInvalidateQueries).toHaveBeenCalledWith({
      queryKey: ['episodeTracking', 'test-user-123', 123],
    });
    expect(mockInvalidateQueries).toHaveBeenCalledWith({
      queryKey: ['episodeTracking', 'allShows', 'test-user-123'],
    });
    expect(mockInvalidateQueries).toHaveBeenCalledWith({
      queryKey: ['lists', 'test-user-123'],
    });
    expect(mockInvalidateQueries).toHaveBeenCalledWith({
      queryKey: ['list-membership-index', 'test-user-123'],
      refetchType: 'active',
    });
  });

  it('invalidates tracking and list queries after marking episode unwatched', async () => {
    const { result } = renderHook(() => useMarkEpisodeUnwatched());

    await act(async () => {
      await result.current.mutateAsync({
        tvShowId: 123,
        seasonNumber: 1,
        episodeNumber: 5,
      });
    });

    expect(episodeTrackingService.markEpisodeUnwatched).toHaveBeenCalledWith(123, 1, 5);
    expect(mockInvalidateQueries).toHaveBeenCalledWith({
      queryKey: ['episodeTracking', 'test-user-123', 123],
    });
    expect(mockInvalidateQueries).toHaveBeenCalledWith({
      queryKey: ['episodeTracking', 'allShows', 'test-user-123'],
    });
    expect(mockInvalidateQueries).toHaveBeenCalledWith({
      queryKey: ['lists', 'test-user-123'],
    });
    expect(mockInvalidateQueries).toHaveBeenCalledWith({
      queryKey: ['list-membership-index', 'test-user-123'],
      refetchType: 'active',
    });
  });

  it('invalidates tracking and list queries after marking all season episodes watched', async () => {
    const { result } = renderHook(() => useMarkAllEpisodesWatched());

    await act(async () => {
      await result.current.mutateAsync({
        tvShowId: 123,
        seasonNumber: 1,
        episodes: mockSeasonEpisodes,
        showMetadata: mockShowMetadata,
      });
    });

    expect(episodeTrackingService.markAllEpisodesWatched).toHaveBeenCalledWith(
      123,
      1,
      mockSeasonEpisodes,
      mockShowMetadata
    );
    expect(mockInvalidateQueries).toHaveBeenCalledWith({
      queryKey: ['episodeTracking', 'test-user-123', 123],
    });
    expect(mockInvalidateQueries).toHaveBeenCalledWith({
      queryKey: ['episodeTracking', 'allShows', 'test-user-123'],
    });
    expect(mockInvalidateQueries).toHaveBeenCalledWith({
      queryKey: ['lists', 'test-user-123'],
    });
    expect(mockInvalidateQueries).toHaveBeenCalledWith({
      queryKey: ['list-membership-index', 'test-user-123'],
      refetchType: 'active',
    });
  });

  it('invalidates tracking and list queries after marking all season episodes unwatched', async () => {
    const { result } = renderHook(() => useMarkAllEpisodesUnwatched());

    await act(async () => {
      await result.current.mutateAsync({
        tvShowId: 123,
        seasonNumber: 1,
        episodes: mockSeasonEpisodes,
      });
    });

    expect(episodeTrackingService.markAllEpisodesUnwatched).toHaveBeenCalledWith(
      123,
      1,
      mockSeasonEpisodes
    );
    expect(mockInvalidateQueries).toHaveBeenCalledWith({
      queryKey: ['episodeTracking', 'test-user-123', 123],
    });
    expect(mockInvalidateQueries).toHaveBeenCalledWith({
      queryKey: ['episodeTracking', 'allShows', 'test-user-123'],
    });
    expect(mockInvalidateQueries).toHaveBeenCalledWith({
      queryKey: ['lists', 'test-user-123'],
    });
    expect(mockInvalidateQueries).toHaveBeenCalledWith({
      queryKey: ['list-membership-index', 'test-user-123'],
      refetchType: 'active',
    });
  });

  it('uses shared cache windows for show episode tracking query', () => {
    renderHook(() => useShowEpisodeTracking(123));

    expect(useQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        queryKey: ['episodeTracking', 'test-user-123', 123],
        enabled: true,
        staleTime: READ_QUERY_CACHE_WINDOWS.statusStaleTimeMs,
        gcTime: READ_QUERY_CACHE_WINDOWS.statusGcTimeMs,
      })
    );
  });

  it('marks show all episodes watched and auto-adds to watching', async () => {
    const { result } = renderHook(() => useMarkShowAllEpisodesWatched());
    const episodesToMark = mockSeasonEpisodes.map((ep) => ({
      seasonNumber: 1,
      episode: ep,
    }));

    await act(async () => {
      await result.current.mutateAsync({
        tvShowId: 123,
        episodesToMark,
        showMetadata: mockShowMetadata,
        autoAddOptions: mockWatchingAutoAddOptions,
      });
    });

    expect(episodeTrackingService.markMultipleEpisodesWatched).toHaveBeenCalledWith(
      123,
      episodesToMark,
      mockShowMetadata,
      undefined
    );
    expect(listService.addToList).toHaveBeenCalledWith(
      'currently-watching',
      expect.objectContaining({
        id: 123,
        title: 'Test Show',
      }),
      'Watching'
    );
    expect(mockInvalidateQueries).toHaveBeenCalledWith({
      queryKey: ['episodeTracking', 'test-user-123', 123],
    });
    expect(mockInvalidateQueries).toHaveBeenCalledWith({
      queryKey: ['episodeTracking', 'allShows', 'test-user-123'],
    });
  });
});

describe('auto-remove from Should Watch', () => {
  const showMetadata = { tvShowName: 'Test Show', posterPath: '/test.jpg' };
  const episode = (episodeNumber: number): Episode => ({
    id: episodeNumber,
    name: `Episode ${episodeNumber}`,
    episode_number: episodeNumber,
    season_number: 1,
    air_date: '2024-01-01',
    overview: '',
    still_path: null,
    runtime: null,
    vote_average: 8,
  });
  const listed = (seasonNumber: number, episodeNumber: number) => ({
    [`episode-123-${seasonNumber}-${episodeNumber}`]: {
      id: 123,
      media_type: 'episode',
      season_number: seasonNumber,
      episode_number: episodeNumber,
    },
  });
  const ref = (seasonNumber: number, episodeNumber: number) => ({
    id: 123,
    media_type: 'episode',
    season_number: seasonNumber,
    episode_number: episodeNumber,
  });
  let cache: Record<string, unknown>;

  beforeEach(() => {
    jest.clearAllMocks();
    cache = {
      'lists/test-user-123': [
        { id: 'watchlist', items: { ...listed(1, 2), ...listed(1, 4), 'tv-123': { id: 123 } } },
        { id: 'my-list', items: listed(1, 3) },
      ],
    };
    mockGetQueryData.mockImplementation((key: unknown[]) => cache[key.join('/')]);
  });

  it('removes the watched episode and the earlier ones it marked, in one write', async () => {
    const { result } = renderHook(() => useMarkEpisodeWatched());

    await act(async () => {
      await result.current.mutateAsync({
        tvShowId: 123,
        seasonNumber: 1,
        episodeNumber: 4,
        episodeData: { episodeId: 4, episodeName: 'Episode 4', episodeAirDate: '2024-01-01' },
        showMetadata,
        previousEpisodesOptions: {
          seasonEpisodes: [1, 2, 3, 4, 5].map(episode),
          shouldMarkPrevious: true,
        },
      });
    });

    expect(listService.removeManyFromList).toHaveBeenCalledTimes(1);
    expect(listService.removeManyFromList).toHaveBeenCalledWith('watchlist', [
      ref(1, 4),
      ref(1, 2),
    ]);
  });

  it('removes the episodes of a season marked watched that are in Should Watch', async () => {
    const { result } = renderHook(() => useMarkAllEpisodesWatched());

    await act(async () => {
      await result.current.mutateAsync({
        tvShowId: 123,
        seasonNumber: 1,
        episodes: [1, 2, 3, 4].map(episode),
        showMetadata,
      });
    });

    expect(listService.removeManyFromList).toHaveBeenCalledWith('watchlist', [
      ref(1, 2),
      ref(1, 4),
    ]);
  });

  it('removes only the episodes a cancelled show-wide run marked', async () => {
    (episodeTrackingService.markMultipleEpisodesWatched as jest.Mock).mockResolvedValueOnce({
      markedCount: 2,
      wasCancelled: true,
    });
    const { result } = renderHook(() => useMarkShowAllEpisodesWatched());

    await act(async () => {
      await result.current.mutateAsync({
        tvShowId: 123,
        episodesToMark: [1, 2, 3, 4].map((n) => ({ seasonNumber: 1, episode: episode(n) })),
        showMetadata,
      });
    });

    expect(listService.removeManyFromList).toHaveBeenCalledWith('watchlist', [ref(1, 2)]);
  });

  it('writes nothing when the setting is off or no watched episode is in Should Watch', async () => {
    const { result } = renderHook(() => useMarkEpisodeWatched());
    const markEpisode = (episodeNumber: number) =>
      result.current.mutateAsync({
        tvShowId: 123,
        seasonNumber: 1,
        episodeNumber,
        episodeData: { episodeId: 1, episodeName: 'Episode', episodeAirDate: '2024-01-01' },
        showMetadata,
      });

    await act(async () => {
      // Episode 3 is only in a custom list.
      await markEpisode(3);
    });
    cache['preferences/test-user-123'] = { autoRemoveFromShouldWatch: false };
    await act(async () => {
      await markEpisode(2);
    });

    expect(listService.removeManyFromList).not.toHaveBeenCalled();
  });

  it('never fails marking an episode watched when removing it fails', async () => {
    (listService.removeManyFromList as jest.Mock).mockRejectedValueOnce(new Error('offline'));
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const { result } = renderHook(() => useMarkEpisodeWatched());

    await act(async () => {
      await result.current.mutateAsync({
        tvShowId: 123,
        seasonNumber: 1,
        episodeNumber: 2,
        episodeData: { episodeId: 2, episodeName: 'Episode 2', episodeAirDate: '2024-01-01' },
        showMetadata,
      });
    });

    expect(episodeTrackingService.markEpisodeWatched).toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });
});

describe('useMarkShowAllEpisodesUnwatched', () => {
  const seasonOneEpisodes: Episode[] = [
    {
      id: 1,
      name: 'Episode 1',
      episode_number: 1,
      season_number: 1,
      air_date: '2024-01-01',
      overview: '',
      still_path: null,
      runtime: null,
      vote_average: 8,
    },
    {
      id: 2,
      name: 'Episode 2',
      episode_number: 2,
      season_number: 1,
      air_date: '2024-01-08',
      overview: '',
      still_path: null,
      runtime: null,
      vote_average: 8,
    },
  ];

  const seasonTwoEpisodes: Episode[] = [
    {
      id: 11,
      name: 'Episode 1',
      episode_number: 1,
      season_number: 2,
      air_date: '2024-02-01',
      overview: '',
      still_path: null,
      runtime: null,
      vote_average: 8,
    },
  ];

  beforeEach(() => {
    jest.clearAllMocks();
    mockInvalidateQueries.mockClear();
  });

  it('forwards a flat cross-season list and options to the chunked service call', async () => {
    const { result } = renderHook(() => useMarkShowAllEpisodesUnwatched());
    const episodesToUnmark = [
      ...seasonOneEpisodes.map((ep) => ({ seasonNumber: 1, episode: ep })),
      ...seasonTwoEpisodes.map((ep) => ({ seasonNumber: 2, episode: ep })),
    ];
    const options = {
      batchSize: 10,
      delayMs: 300,
      isCancelled: () => false,
      onProgress: jest.fn(),
    };

    await act(async () => {
      await result.current.mutateAsync({ tvShowId: 123, episodesToUnmark, options });
    });

    expect(episodeTrackingService.markMultipleEpisodesUnwatched).toHaveBeenCalledTimes(1);
    expect(episodeTrackingService.markMultipleEpisodesUnwatched).toHaveBeenCalledWith(
      123,
      episodesToUnmark,
      options
    );
    expect(mockInvalidateQueries).toHaveBeenCalledWith({
      queryKey: ['episodeTracking', 'test-user-123', 123],
    });
    expect(mockInvalidateQueries).toHaveBeenCalledWith({
      queryKey: ['episodeTracking', 'allShows', 'test-user-123'],
    });
  });

  it('propagates service failures without additional service calls', async () => {
    (episodeTrackingService.markMultipleEpisodesUnwatched as jest.Mock).mockRejectedValueOnce(
      new Error('unwatch failed')
    );
    const { result } = renderHook(() => useMarkShowAllEpisodesUnwatched());

    await act(async () => {
      await expect(
        result.current.mutateAsync({
          tvShowId: 123,
          episodesToUnmark: seasonOneEpisodes.map((ep) => ({ seasonNumber: 1, episode: ep })),
        })
      ).rejects.toThrow('unwatch failed');
    });

    expect(episodeTrackingService.markMultipleEpisodesUnwatched).toHaveBeenCalledTimes(1);
    expect(episodeTrackingService.markAllEpisodesUnwatched).not.toHaveBeenCalled();
  });
});

describe('bulk marks keep watched episodes as they are', () => {
  const showMetadata = { tvShowName: 'Test Show', posterPath: null };
  const episodeOf = (episodeNumber: number): Episode =>
    ({
      id: episodeNumber,
      name: `Episode ${episodeNumber}`,
      episode_number: episodeNumber,
      season_number: 1,
      air_date: '2024-01-01',
      overview: '',
      still_path: null,
      runtime: null,
      vote_average: 8,
    }) as Episode;
  const seasonEpisodes = [1, 2, 3, 4, 5].map(episodeOf);
  const trackingWith = (keys: string[]) => ({
    episodes: Object.fromEntries(keys.map((key) => [key, { watchedAt: 1 }])),
    metadata: { tvShowName: 'Test Show', posterPath: null, lastUpdated: 1 },
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('marks only the earlier episodes not watched yet', async () => {
    mockFetchQuery.mockResolvedValueOnce(trackingWith(['1_1', '1_3']));
    const { result } = renderHook(() => useMarkEpisodeWatched());

    await act(async () => {
      await result.current.mutateAsync({
        tvShowId: 123,
        seasonNumber: 1,
        episodeNumber: 5,
        episodeData: { episodeId: 5, episodeName: 'Episode 5', episodeAirDate: '2024-01-01' },
        showMetadata,
        previousEpisodesOptions: { seasonEpisodes, shouldMarkPrevious: true },
      });
    });

    const [, , marked] = (episodeTrackingService.markAllEpisodesWatched as jest.Mock).mock.calls[0];
    expect(marked.map((episode: Episode) => episode.episode_number)).toEqual([2, 4]);
  });

  it('marks only the season episodes not watched yet', async () => {
    mockFetchQuery.mockResolvedValueOnce(trackingWith(['1_2']));
    const { result } = renderHook(() => useMarkAllEpisodesWatched());

    await act(async () => {
      await result.current.mutateAsync({
        tvShowId: 123,
        seasonNumber: 1,
        episodes: seasonEpisodes,
        showMetadata,
      });
    });

    const [, , marked] = (episodeTrackingService.markAllEpisodesWatched as jest.Mock).mock.calls[0];
    expect(marked.map((episode: Episode) => episode.episode_number)).toEqual([1, 3, 4, 5]);
  });

  it('writes nothing when every season episode is already watched', async () => {
    mockFetchQuery.mockResolvedValueOnce(trackingWith(['1_1', '1_2', '1_3', '1_4', '1_5']));
    const { result } = renderHook(() => useMarkAllEpisodesWatched());

    await act(async () => {
      await result.current.mutateAsync({
        tvShowId: 123,
        seasonNumber: 1,
        episodes: seasonEpisodes,
        showMetadata,
      });
    });

    expect(episodeTrackingService.markAllEpisodesWatched).not.toHaveBeenCalled();
  });
});

describe('undo records', () => {
  const showMetadata = { tvShowName: 'Test Show', posterPath: null };
  const metadata = { tvShowName: 'Test Show', posterPath: null, lastUpdated: 5 };
  const episodeOf = (episodeNumber: number): Episode =>
    ({
      id: episodeNumber,
      name: `Episode ${episodeNumber}`,
      episode_number: episodeNumber,
      season_number: 1,
      air_date: '2024-01-01',
      overview: '',
      still_path: null,
      runtime: null,
      vote_average: 8,
    }) as Episode;
  const entry = (key: string) => {
    const [seasonNumber, episodeNumber] = key.split('_').map(Number);
    return {
      episodeId: episodeNumber,
      tvShowId: 123,
      seasonNumber,
      episodeNumber,
      watchedAt: 100 + episodeNumber,
      episodeName: `Episode ${episodeNumber}`,
      episodeAirDate: '2024-01-01',
    };
  };
  const trackingWith = (keys: string[], extra: Record<string, unknown> = {}) => ({
    episodes: Object.fromEntries(keys.map((key) => [key, entry(key)])),
    metadata: { ...metadata, ...extra },
  });
  const answer = (tracking: unknown, rewatches: unknown = {}) =>
    mockFetchQuery.mockImplementation(async (options) =>
      options?.queryKey[0] === 'episodeRewatches' ? rewatches : tracking
    );

  beforeEach(() => {
    jest.clearAllMocks();
    mockGetQueryData.mockImplementation(() => undefined);
  });

  afterAll(() => {
    mockFetchQuery.mockImplementation(async () => null);
  });

  it('records the episode and the earlier ones a mark added', async () => {
    answer(trackingWith(['1_1']));
    const { result } = renderHook(() => useMarkEpisodeWatched());

    let record: unknown;
    await act(async () => {
      record = await result.current.mutateAsync({
        tvShowId: 123,
        seasonNumber: 1,
        episodeNumber: 3,
        episodeData: { episodeId: 3, episodeName: 'Episode 3', episodeAirDate: '2024-01-01' },
        showMetadata,
        previousEpisodesOptions: {
          seasonEpisodes: [1, 2, 3].map(episodeOf),
          shouldMarkPrevious: true,
        },
      });
    });

    expect(record).toEqual({
      tvShowId: 123,
      restore: {},
      remove: ['1_3', '1_2'],
      rewatches: {},
      previousMetadata: metadata,
      addedToWatching: false,
      removedFromShouldWatch: [],
    });
  });

  it('records the show being added to Watching and Should Watch entries removed', async () => {
    answer(null);
    const shouldWatchEntry = {
      id: 123,
      media_type: 'episode',
      season_number: 1,
      episode_number: 1,
      addedAt: 9,
    };
    mockGetQueryData.mockImplementation((key: unknown[]) =>
      key[0] === 'lists'
        ? [{ id: 'watchlist', items: { 'episode-123-1-1': shouldWatchEntry } }]
        : undefined
    );
    const { result } = renderHook(() => useMarkEpisodeWatched());

    let record: any;
    await act(async () => {
      record = await result.current.mutateAsync({
        tvShowId: 123,
        seasonNumber: 1,
        episodeNumber: 1,
        episodeData: { episodeId: 1, episodeName: 'Episode 1', episodeAirDate: '2024-01-01' },
        showMetadata,
        autoAddOptions: { shouldAutoAdd: true, listMembership: {}, isPremium: true },
      });
    });

    expect(record.previousMetadata).toBeNull();
    expect(record.remove).toEqual(['1_1']);
    expect(record.addedToWatching).toBe(true);
    expect(record.removedFromShouldWatch).toEqual([shouldWatchEntry]);
  });

  it("records an unwatched episode's entry and rewatches", async () => {
    answer(trackingWith(['1_2'], { hasRewatches: true }), { '1_2': { w1: 300 }, '1_3': { w2: 1 } });
    const { result } = renderHook(() => useMarkEpisodeUnwatched());

    let record: any;
    await act(async () => {
      record = await result.current.mutateAsync({
        tvShowId: 123,
        seasonNumber: 1,
        episodeNumber: 2,
      });
    });

    expect(record.restore).toEqual({ '1_2': entry('1_2') });
    expect(record.rewatches).toEqual({ '1_2': { w1: 300 } });
    expect(record.remove).toEqual([]);
  });

  it('records the season episodes a mark added and the ones an unmark removed', async () => {
    answer(trackingWith(['1_1']));
    const marked = renderHook(() => useMarkAllEpisodesWatched());
    let record: any;
    await act(async () => {
      record = await marked.result.current.mutateAsync({
        tvShowId: 123,
        seasonNumber: 1,
        episodes: [1, 2, 3].map(episodeOf),
        showMetadata,
      });
    });
    expect(record.remove).toEqual(['1_2', '1_3']);

    answer(trackingWith(['1_1', '1_3']));
    const unmarked = renderHook(() => useMarkAllEpisodesUnwatched());
    await act(async () => {
      record = await unmarked.result.current.mutateAsync({
        tvShowId: 123,
        seasonNumber: 1,
        episodes: [1, 2, 3].map(episodeOf),
      });
    });
    expect(record.restore).toEqual({ '1_1': entry('1_1'), '1_3': entry('1_3') });
  });

  it('offers no undo when the show could not be read first', async () => {
    mockFetchQuery.mockRejectedValueOnce(new Error('offline'));
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    const { result } = renderHook(() => useMarkEpisodeUnwatched());

    let record: unknown = 'unset';
    await act(async () => {
      record = await result.current.mutateAsync({
        tvShowId: 123,
        seasonNumber: 1,
        episodeNumber: 2,
      });
    });

    expect(record).toBeNull();
    expect(episodeTrackingService.markEpisodeUnwatched).toHaveBeenCalled();
  });
});
