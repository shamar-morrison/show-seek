import {
  getNotInterestedQueryKey,
  NotInterestedLimitError,
  useHideTitle,
  useNotInterested,
  useUnhideTitle,
} from '@/src/hooks/useNotInterested';
import { NOT_INTERESTED_MAX_ENTRIES, type NotInterestedItems } from '@/src/types/notInterested';
import { notifyManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import React from 'react';

const mockGetNotInterested = jest.fn();
const mockHide = jest.fn();
const mockUnhide = jest.fn();
const mockAuthState = {
  user: { uid: 'user-1', isAnonymous: false } as { uid: string; isAnonymous: boolean } | null,
};

jest.mock('@/src/context/auth', () => ({
  useAuth: () => mockAuthState,
}));

jest.mock('@/src/services/NotInterestedService', () => ({
  notInterestedService: {
    getNotInterested: (...args: unknown[]) => mockGetNotInterested(...args),
    hide: (...args: unknown[]) => mockHide(...args),
    unhide: (...args: unknown[]) => mockUnhide(...args),
  },
}));

const matrix = {
  id: 603,
  media_type: 'movie' as const,
  title: 'The Matrix',
  poster_path: '/matrix.jpg',
  release_date: '1999-03-30',
};

const createQueryClient = () =>
  new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

const createWrapper = (client: QueryClient) =>
  function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };

const queryKey = getNotInterestedQueryKey('user-1');

describe('useNotInterested', () => {
  beforeAll(() => {
    notifyManager.setNotifyFunction((fn: () => void) => act(fn));
  });

  afterAll(() => {
    notifyManager.setNotifyFunction((fn: () => void) => fn());
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockAuthState.user = { uid: 'user-1', isAnonymous: false };
    mockGetNotInterested.mockResolvedValue({});
    mockHide.mockResolvedValue(undefined);
    mockUnhide.mockResolvedValue(undefined);
  });

  it('loads hidden titles and answers isHidden by type and id', async () => {
    mockGetNotInterested.mockResolvedValue({ 'movie-603': { ...matrix, hiddenAt: 1 } });
    const client = createQueryClient();

    const { result } = renderHook(() => useNotInterested(), { wrapper: createWrapper(client) });

    await waitFor(() => expect(result.current.hiddenKeys.size).toBe(1));
    expect(result.current.isHidden('movie', 603)).toBe(true);
    expect(result.current.isHidden('tv', 603)).toBe(false);
  });

  it('loads nothing for a guest', () => {
    mockAuthState.user = { uid: 'guest', isAnonymous: true };
    const client = createQueryClient();

    const { result } = renderHook(() => useNotInterested(), { wrapper: createWrapper(client) });

    expect(mockGetNotInterested).not.toHaveBeenCalled();
    expect(result.current.hiddenKeys.size).toBe(0);
  });

  it('hides straight away and keeps the cache after a successful save', async () => {
    const client = createQueryClient();
    client.setQueryData<NotInterestedItems>(queryKey, {});

    const { result } = renderHook(() => useHideTitle(), { wrapper: createWrapper(client) });

    await act(async () => {
      await result.current.mutateAsync(matrix);
    });

    expect(mockHide).toHaveBeenCalledWith(expect.objectContaining({ ...matrix }));
    expect(client.getQueryData<NotInterestedItems>(queryKey)).toEqual({
      'movie-603': expect.objectContaining({ ...matrix, hiddenAt: expect.any(Number) }),
    });
    expect(mockGetNotInterested).not.toHaveBeenCalled();
  });

  it('rolls back when the save fails', async () => {
    mockHide.mockRejectedValue(new Error('offline'));
    const client = createQueryClient();
    client.setQueryData<NotInterestedItems>(queryKey, {});

    const { result } = renderHook(() => useHideTitle(), { wrapper: createWrapper(client) });

    await act(async () => {
      await expect(result.current.mutateAsync(matrix)).rejects.toThrow('offline');
    });

    expect(client.getQueryData(queryKey)).toEqual({});
  });

  it('refuses a new title at the cap without saving', async () => {
    const full: NotInterestedItems = {};
    for (let id = 1; id <= NOT_INTERESTED_MAX_ENTRIES; id += 1) {
      full[`tv-${id}`] = {
        id,
        media_type: 'tv',
        title: '',
        poster_path: null,
        release_date: '',
        hiddenAt: 0,
      };
    }
    const client = createQueryClient();
    client.setQueryData(queryKey, full);

    const { result } = renderHook(() => useHideTitle(), { wrapper: createWrapper(client) });

    await act(async () => {
      await expect(result.current.mutateAsync(matrix)).rejects.toBeInstanceOf(
        NotInterestedLimitError
      );
    });

    expect(mockHide).not.toHaveBeenCalled();
    expect(Object.keys(client.getQueryData<NotInterestedItems>(queryKey)!)).toHaveLength(
      NOT_INTERESTED_MAX_ENTRIES
    );
  });

  it('reloads the whole list when a title was hidden while the list was still loading', async () => {
    const breakingBad = { ...matrix, id: 1396, media_type: 'tv' as const, hiddenAt: 1 };
    // The first load never finishes (hiding cancels it); the reload returns the stored list.
    mockGetNotInterested
      .mockReturnValueOnce(new Promise(() => {}))
      .mockResolvedValue({ 'tv-1396': breakingBad });
    const client = createQueryClient();

    const { result } = renderHook(() => ({ list: useNotInterested(), hide: useHideTitle() }), {
      wrapper: createWrapper(client),
    });

    await act(async () => {
      await result.current.hide.mutateAsync(matrix);
    });

    await waitFor(() => expect(result.current.list.isHidden('tv', 1396)).toBe(true));
    expect(mockGetNotInterested).toHaveBeenCalledTimes(2);
  });

  it('unhides straight away and restores the title when the save fails', async () => {
    mockUnhide.mockRejectedValue(new Error('offline'));
    const client = createQueryClient();
    const stored = { 'movie-603': { ...matrix, hiddenAt: 1 } };
    client.setQueryData<NotInterestedItems>(queryKey, stored);

    const { result } = renderHook(() => useUnhideTitle(), { wrapper: createWrapper(client) });

    await act(async () => {
      await expect(
        result.current.mutateAsync({ mediaType: 'movie', mediaId: 603 })
      ).rejects.toThrow('offline');
    });

    expect(mockUnhide).toHaveBeenCalledWith('movie', 603);
    expect(client.getQueryData(queryKey)).toEqual(stored);
  });
});
