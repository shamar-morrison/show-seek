import {
  getShowEpisodeTrackingQueryKey,
  getShowRewatchesQueryKey,
} from '@/src/hooks/useEpisodeTracking';
import { useRewatchSession, useRewatchSessionActions } from '@/src/hooks/useRewatchSession';
import { FIRST_WATCH_ID, MAX_REWATCHES_PER_EPISODE } from '@/src/types/episodeRewatches';
import type { TVShowEpisodeTracking, WatchedEpisode } from '@/src/types/episodeTracking';
import type { RewatchSession } from '@/src/utils/rewatchSession';
import { notifyManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import React from 'react';

const mockGetShowTracking = jest.fn();
const mockGetShowRewatches = jest.fn();
const mockApplyEpisodeWatches = jest.fn();
const mockStartSession = jest.fn();
const mockUpdateSession = jest.fn();
const mockEndSession = jest.fn();
const mockAddRewatches = jest.fn();
const mockRemoveRewatches = jest.fn();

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

jest.mock('@/src/services/RewatchSessionService', () => ({
  rewatchSessionService: {
    startSession: (...args: unknown[]) => mockStartSession(...args),
    updateSession: (...args: unknown[]) => mockUpdateSession(...args),
    endSession: (...args: unknown[]) => mockEndSession(...args),
    addRewatches: (...args: unknown[]) => mockAddRewatches(...args),
    removeRewatches: (...args: unknown[]) => mockRemoveRewatches(...args),
  },
}));

jest.mock('@/src/services/reviewPromptService', () => ({
  recordEngagement: jest.fn(),
}));

const USER = 'test-user-id';
const START = 1_000;

const episode = (
  seasonNumber: number,
  episodeNumber: number,
  watchedAt: number
): WatchedEpisode => ({
  episodeId: seasonNumber * 100 + episodeNumber,
  tvShowId: 42,
  seasonNumber,
  episodeNumber,
  watchedAt,
  episodeName: `Episode ${episodeNumber}`,
  episodeAirDate: null,
});

const tracking = (
  session?: RewatchSession,
  extra: Partial<TVShowEpisodeTracking['metadata']> = {}
): TVShowEpisodeTracking => ({
  episodes: {
    '1_1': episode(1, 1, 100),
    '1_2': episode(1, 2, 100),
    '2_1': episode(2, 1, 100),
  },
  metadata: {
    tvShowName: 'Soap',
    posterPath: null,
    lastUpdated: 1,
    ...(session ? { rewatchSession: session } : {}),
    ...extra,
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

const renderSession = (client: QueryClient) =>
  renderHook(() => ({ state: useRewatchSession(42), actions: useRewatchSessionActions(42) }), {
    wrapper: createWrapper(client),
  });

const cachedMetadata = (client: QueryClient) =>
  client.getQueryData<TVShowEpisodeTracking>(getShowEpisodeTrackingQueryKey(USER, 42))?.metadata;

describe('useRewatchSession', () => {
  beforeAll(() => {
    notifyManager.setNotifyFunction((fn: () => void) => act(fn));
  });

  afterAll(() => {
    notifyManager.setNotifyFunction((fn: () => void) => fn());
  });

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Date, 'now').mockReturnValue(5_000);
    mockGetShowTracking.mockResolvedValue(tracking());
    mockGetShowRewatches.mockResolvedValue({});
    mockStartSession.mockResolvedValue(undefined);
    mockUpdateSession.mockResolvedValue(undefined);
    mockEndSession.mockResolvedValue(undefined);
    mockAddRewatches.mockResolvedValue(undefined);
    mockRemoveRewatches.mockResolvedValue(undefined);
    mockApplyEpisodeWatches.mockResolvedValue('updated');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('state', () => {
    it('has no session for a show that is not being rewatched', async () => {
      const { result } = renderSession(createQueryClient());

      await waitFor(() => expect(result.current.state.tracking).toBeDefined());
      expect(result.current.state.session).toBeUndefined();
      expect(result.current.state.isStale).toBe(false);
      expect(result.current.state.countedKeys.size).toBe(0);
    });

    it('lists the episodes rewatched since the start', async () => {
      mockGetShowTracking.mockResolvedValue(tracking({ startedAt: START }, { hasRewatches: true }));
      mockGetShowRewatches.mockResolvedValue({ '1_1': { a: 2_000 }, '1_2': { b: 500 } });
      const { result } = renderSession(createQueryClient());

      await waitFor(() => expect(result.current.state.countedKeys.size).toBe(1));
      expect(result.current.state.session).toEqual({ startedAt: START });
      expect([...result.current.state.countedKeys]).toEqual(['1_1']);
    });

    it('treats a session with nothing watched in its season as ended', async () => {
      mockGetShowTracking.mockResolvedValue(tracking({ startedAt: START, season: 3 }));
      const { result } = renderSession(createQueryClient());

      await waitFor(() => expect(result.current.state.isStale).toBe(true));
      expect(result.current.state.session).toBeUndefined();
    });
  });

  describe('start, update and stop', () => {
    it('starts a session at once, bringing the show back from Hidden', async () => {
      const client = createQueryClient();
      const { result } = renderSession(client);
      await waitFor(() => expect(result.current.state.tracking).toBeDefined());

      let finishSave: () => void = () => {};
      mockStartSession.mockImplementation(
        () => new Promise<void>((resolve) => (finishSave = resolve))
      );
      let pending: Promise<void> = Promise.resolve();
      act(() => {
        pending = result.current.actions.start({ startedAt: START, season: 1 }, true);
      });

      await waitFor(() =>
        expect(result.current.state.session).toEqual({ startedAt: START, season: 1 })
      );
      expect(mockStartSession).toHaveBeenCalledWith(42, { startedAt: START, season: 1 }, true);
      expect(cachedMetadata(client)).toMatchObject({
        hiddenFromProgress: false,
        lastUpdated: 5_000,
      });

      await act(async () => {
        finishSave();
        await pending;
      });
    });

    it('puts the cache back when starting fails', async () => {
      mockStartSession.mockRejectedValue(new Error('offline'));
      const client = createQueryClient();
      const { result } = renderSession(client);
      await waitFor(() => expect(result.current.state.tracking).toBeDefined());

      await act(async () => {
        await expect(result.current.actions.start({ startedAt: START }, false)).rejects.toThrow(
          'offline'
        );
      });

      expect(cachedMetadata(client)).not.toHaveProperty('rewatchSession');
    });

    it('updates and stops a session', async () => {
      mockGetShowTracking.mockResolvedValue(tracking({ startedAt: START }));
      const client = createQueryClient();
      const { result } = renderSession(client);
      await waitFor(() => expect(result.current.state.session).toBeDefined());

      await act(async () => {
        await result.current.actions.update({ startedAt: 800 });
      });
      expect(mockUpdateSession).toHaveBeenCalledWith(42, { startedAt: 800 });

      mockGetShowTracking.mockResolvedValue(tracking());
      await act(async () => {
        await result.current.actions.stop();
      });
      expect(mockEndSession).toHaveBeenCalledWith(42, {});
      // The refetch after saving can still be landing under load.
      await waitFor(() => expect(result.current.state.session).toBeUndefined());
    });
  });

  it('clears only the session it was asked to, keeping a newer one', async () => {
    mockGetShowTracking.mockResolvedValue(tracking({ startedAt: START }));
    let finishSave: () => void = () => {};
    mockEndSession.mockImplementation(() => new Promise<void>((resolve) => (finishSave = resolve)));
    const client = createQueryClient();
    const { result } = renderSession(client);
    await waitFor(() => expect(result.current.state.session).toBeDefined());

    let pending: Promise<void> = Promise.resolve();
    act(() => {
      pending = result.current.actions.stop({ onlyIfStartedAt: START - 1 });
    });

    await waitFor(() =>
      expect(mockEndSession).toHaveBeenCalledWith(42, { onlyIfStartedAt: START - 1 })
    );
    expect(cachedMetadata(client)?.rewatchSession).toEqual({ startedAt: START });
    await act(async () => {
      finishSave();
      await pending;
    });
  });

  describe('logRewatches', () => {
    it('logs a rewatch of each watched episode, dated now, in one write', async () => {
      mockGetShowTracking.mockResolvedValue(tracking({ startedAt: START }));
      const client = createQueryClient();
      const { result } = renderSession(client);
      await waitFor(() => expect(result.current.state.session).toBeDefined());

      let finishSave: () => void = () => {};
      mockAddRewatches.mockImplementation(
        () => new Promise<void>((resolve) => (finishSave = resolve))
      );
      let pending: Promise<Awaited<ReturnType<typeof result.current.actions.logRewatches>>> =
        Promise.resolve({ tvShowId: 42, added: {} });
      act(() => {
        pending = result.current.actions.logRewatches(['1_1', '1_2', '9_9']);
      });
      await waitFor(() => expect(mockAddRewatches).toHaveBeenCalled());
      const added = mockAddRewatches.mock.calls[0][1] as Record<string, Record<string, number>>;

      // Shown at once, before the save finishes.
      expect(client.getQueryData(getShowRewatchesQueryKey(USER, 42))).toEqual(added);
      expect(cachedMetadata(client)).toMatchObject({ hasRewatches: true, lastUpdated: 5_000 });

      let record: Awaited<ReturnType<typeof result.current.actions.logRewatches>> | undefined;
      await act(async () => {
        finishSave();
        record = await pending;
      });

      expect(mockAddRewatches).toHaveBeenCalledWith(
        42,
        {
          '1_1': { [record!.added['1_1'][0]]: 5_000 },
          '1_2': { [record!.added['1_2'][0]]: 5_000 },
        },
        { endSession: false }
      );
      expect(record).toEqual({
        tvShowId: 42,
        added: { '1_1': [expect.any(String)], '1_2': [expect.any(String)] },
      });
    });

    it('skips an episode already at the rewatch limit', async () => {
      mockGetShowTracking.mockResolvedValue(tracking({ startedAt: START }, { hasRewatches: true }));
      mockGetShowRewatches.mockResolvedValue({
        '1_1': Object.fromEntries(
          Array.from({ length: MAX_REWATCHES_PER_EPISODE }, (_, index) => [`r${index}`, 200])
        ),
      });
      const { result } = renderSession(createQueryClient());
      await waitFor(() => expect(result.current.state.session).toBeDefined());

      await act(async () => {
        await result.current.actions.logRewatches(['1_1', '1_2']);
      });

      expect(Object.keys(mockAddRewatches.mock.calls[0][1])).toEqual(['1_2']);
    });

    it('ends a finished session in the same write, and Undo brings it back', async () => {
      const session = { startedAt: START, season: 2 };
      mockGetShowTracking.mockResolvedValue(tracking(session));
      const client = createQueryClient();
      const { result } = renderSession(client);
      await waitFor(() => expect(result.current.state.session).toBeDefined());

      let record: Awaited<ReturnType<typeof result.current.actions.logRewatches>> | undefined;
      await act(async () => {
        record = await result.current.actions.logRewatches(['2_1'], { endSession: true });
      });

      expect(mockAddRewatches).toHaveBeenCalledWith(42, expect.any(Object), { endSession: true });
      expect(record?.endedSession).toEqual(session);

      await act(async () => {
        await result.current.actions.undoLogRewatches(record!);
      });
      expect(mockRemoveRewatches).toHaveBeenCalledWith(42, record!.added);
      expect(mockUpdateSession).toHaveBeenCalledWith(42, session);
    });

    it('puts the cache back when saving fails', async () => {
      mockGetShowTracking.mockResolvedValue(tracking({ startedAt: START }));
      mockAddRewatches.mockRejectedValue(new Error('offline'));
      const client = createQueryClient();
      const { result } = renderSession(client);
      await waitFor(() => expect(result.current.state.session).toBeDefined());

      await act(async () => {
        await expect(result.current.actions.logRewatches(['1_1'])).rejects.toThrow('offline');
      });

      expect(client.getQueryData(getShowRewatchesQueryKey(USER, 42))).toBeUndefined();
      expect(cachedMetadata(client)).not.toHaveProperty('hasRewatches');
    });
  });

  describe('untick', () => {
    it("deletes the episode's latest watch in the session", async () => {
      mockGetShowTracking.mockResolvedValue(tracking({ startedAt: START }, { hasRewatches: true }));
      mockGetShowRewatches.mockResolvedValue({ '1_1': { old: 500, mine: 2_000 } });
      const { result } = renderSession(createQueryClient());
      await waitFor(() => expect(result.current.state.countedKeys.size).toBe(1));

      let removed = false;
      await act(async () => {
        removed = await result.current.actions.untick('1_1');
      });

      expect(removed).toBe(true);
      expect(mockApplyEpisodeWatches).toHaveBeenCalledWith(
        expect.objectContaining({
          tvShowId: 42,
          currentRewatches: { old: 500, mine: 2_000 },
          nextWatches: [
            { id: 'old', watchedAt: 500 },
            { id: FIRST_WATCH_ID, watchedAt: 100 },
          ],
        })
      );
    });

    it('does nothing for an episode not rewatched in the session', async () => {
      mockGetShowTracking.mockResolvedValue(tracking({ startedAt: START }));
      const { result } = renderSession(createQueryClient());
      await waitFor(() => expect(result.current.state.session).toBeDefined());

      let removed = true;
      await act(async () => {
        removed = await result.current.actions.untick('1_1');
      });

      expect(removed).toBe(false);
      expect(mockApplyEpisodeWatches).not.toHaveBeenCalled();
    });
  });
});
