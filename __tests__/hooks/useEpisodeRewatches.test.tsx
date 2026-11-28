import { useEpisodeWatchActions, useEpisodeWatches } from '@/src/hooks/useEpisodeRewatches';
import {
  getShowEpisodeTrackingQueryKey,
  getShowRewatchesQueryKey,
} from '@/src/hooks/useEpisodeTracking';
import { FIRST_WATCH_ID } from '@/src/types/episodeRewatches';
import type { TVShowEpisodeTracking } from '@/src/types/episodeTracking';
import { notifyManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import React from 'react';

const mockGetShowTracking = jest.fn();
const mockGetShowRewatches = jest.fn();
const mockApplyEpisodeWatches = jest.fn();

jest.mock('@/src/services/EpisodeTrackingService', () => ({
  episodeTrackingService: {
    getShowTracking: (...args: unknown[]) => mockGetShowTracking(...args),
  },
}));

jest.mock('@/src/services/EpisodeRewatchService', () => {
  class EpisodeRewatchLimitError extends Error {}
  return {
    EpisodeRewatchLimitError,
    episodeRewatchService: {
      getShowRewatches: (...args: unknown[]) => mockGetShowRewatches(...args),
      applyEpisodeWatches: (...args: unknown[]) => mockApplyEpisodeWatches(...args),
    },
  };
});

jest.mock('@/src/services/reviewPromptService', () => ({
  recordEngagement: jest.fn(),
}));

const USER = 'test-user-id';

const tracking = (hasRewatches: boolean): TVShowEpisodeTracking => ({
  episodes: {
    '1_2': {
      episodeId: 7,
      tvShowId: 42,
      seasonNumber: 1,
      episodeNumber: 2,
      watchedAt: 100,
      episodeName: 'Pilot',
      episodeAirDate: null,
    },
  },
  metadata: {
    tvShowName: 'Soap',
    posterPath: null,
    lastUpdated: 1,
    ...(hasRewatches ? { hasRewatches: true } : {}),
  },
});

const createQueryClient = () =>
  new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

const createWrapper = (client: QueryClient) =>
  function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };

const renderEpisode = (client: QueryClient) =>
  renderHook(
    () => ({
      watches: useEpisodeWatches(42, 1, 2),
      actions: useEpisodeWatchActions(42, 1, 2),
    }),
    { wrapper: createWrapper(client) }
  );

describe('useEpisodeRewatches', () => {
  beforeAll(() => {
    notifyManager.setNotifyFunction((fn: () => void) => act(fn));
  });

  afterAll(() => {
    notifyManager.setNotifyFunction((fn: () => void) => fn());
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockGetShowTracking.mockResolvedValue(tracking(false));
    mockGetShowRewatches.mockResolvedValue({});
    mockApplyEpisodeWatches.mockResolvedValue('updated');
  });

  it("doesn't read rewatches for a show that has none", async () => {
    const client = createQueryClient();
    const { result } = renderEpisode(client);

    await waitFor(() => expect(result.current.watches.count).toBe(1));
    expect(result.current.watches.watches).toEqual([{ id: FIRST_WATCH_ID, watchedAt: 100 }]);
    expect(mockGetShowRewatches).not.toHaveBeenCalled();
  });

  it('lists every watch, newest first, for a show with rewatches', async () => {
    mockGetShowTracking.mockResolvedValue(tracking(true));
    mockGetShowRewatches.mockResolvedValue({ '1_2': { w1: 300 } });
    const client = createQueryClient();
    const { result } = renderEpisode(client);

    await waitFor(() => expect(result.current.watches.count).toBe(2));
    expect(result.current.watches.watches.map((watch) => watch.id)).toEqual(['w1', FIRST_WATCH_ID]);
  });

  it('shows an added watch at once and saves it with the show bumped', async () => {
    let finishSave: (value: string) => void = () => {};
    mockApplyEpisodeWatches.mockImplementation(
      () => new Promise((resolve) => (finishSave = resolve))
    );
    const client = createQueryClient();
    const { result } = renderEpisode(client);
    await waitFor(() => expect(result.current.watches.count).toBe(1));

    let pending: Promise<unknown> = Promise.resolve();
    act(() => {
      pending = result.current.actions.addWatch(new Date(500));
    });

    await waitFor(() => expect(result.current.watches.count).toBe(2));
    expect(client.getQueryData(getShowEpisodeTrackingQueryKey(USER, 42))).toMatchObject({
      metadata: { hasRewatches: true },
    });
    expect(mockApplyEpisodeWatches).toHaveBeenCalledWith(
      expect.objectContaining({
        tvShowId: 42,
        touchLastUpdated: true,
        currentRewatches: undefined,
        nextWatches: [
          { id: FIRST_WATCH_ID, watchedAt: 100 },
          { id: expect.any(String), watchedAt: 500 },
        ],
      })
    );

    await act(async () => {
      finishSave('updated');
      await pending;
    });
  });

  it('puts everything back when saving fails', async () => {
    mockApplyEpisodeWatches.mockRejectedValue(new Error('offline'));
    const client = createQueryClient();
    const { result } = renderEpisode(client);
    await waitFor(() => expect(result.current.watches.count).toBe(1));

    await act(async () => {
      await expect(result.current.actions.addWatch(new Date(500))).rejects.toThrow('offline');
    });

    expect(result.current.watches.count).toBe(1);
    expect(client.getQueryData(getShowEpisodeTrackingQueryKey(USER, 42))).toEqual(tracking(false));
    expect(client.getQueryData(getShowRewatchesQueryKey(USER, 42))).toBeUndefined();
  });

  it('loads rewatches before changing a show that has them, so none are lost', async () => {
    mockGetShowTracking.mockResolvedValue(tracking(true));
    mockGetShowRewatches.mockResolvedValue({ '1_2': { w1: 300 } });
    const client = createQueryClient();
    client.setQueryData(getShowEpisodeTrackingQueryKey(USER, 42), tracking(true));
    const { result } = renderHook(() => useEpisodeWatchActions(42, 1, 2), {
      wrapper: createWrapper(client),
    });

    await act(async () => {
      await result.current.deleteWatch(FIRST_WATCH_ID);
    });

    expect(mockGetShowRewatches).toHaveBeenCalledWith(42);
    expect(mockApplyEpisodeWatches).toHaveBeenCalledWith(
      expect.objectContaining({
        currentRewatches: { w1: 300 },
        nextWatches: [{ id: 'w1', watchedAt: 300 }],
        touchLastUpdated: false,
      })
    );
  });

  it('removes the episode at once when its only watch is deleted', async () => {
    let finishSave: (value: string) => void = () => {};
    mockApplyEpisodeWatches.mockImplementation(
      () => new Promise((resolve) => (finishSave = resolve))
    );
    const client = createQueryClient();
    const { result } = renderEpisode(client);
    await waitFor(() => expect(result.current.watches.count).toBe(1));

    let pending: Promise<void> = Promise.resolve();
    act(() => {
      pending = result.current.actions.deleteWatch(FIRST_WATCH_ID);
    });

    await waitFor(() => expect(result.current.watches.count).toBe(0));
    expect(mockApplyEpisodeWatches).toHaveBeenCalledWith(
      expect.objectContaining({ nextWatches: [] })
    );

    await act(async () => {
      finishSave('unwatched');
      await pending;
    });
  });

  it("refuses to change an episode that isn't watched", async () => {
    mockGetShowTracking.mockResolvedValue({ ...tracking(false), episodes: {} });
    const client = createQueryClient();
    const { result } = renderEpisode(client);
    await waitFor(() => expect(mockGetShowTracking).toHaveBeenCalled());

    await act(async () => {
      await expect(result.current.actions.addWatch(new Date(500))).rejects.toThrow(
        'This episode is not marked as watched'
      );
    });
    expect(mockApplyEpisodeWatches).not.toHaveBeenCalled();
  });
});
