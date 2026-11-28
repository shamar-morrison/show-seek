import { notifyManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import React from 'react';
import { LIST_MEMBERSHIP_INDEX_QUERY_KEY } from '@/src/constants/queryKeys';

const mockAddToList = jest.fn();
const mockCreateList = jest.fn();
const mockDeleteList = jest.fn();
const mockGetUserLists = jest.fn();
const mockFetchPreferences = jest.fn();
const mockRemoveFromList = jest.fn();
const mockUpdatePreference = jest.fn();

const mockAuthState: { user: { uid: string } | null } = {
  user: { uid: 'test-user-id' },
};

const mockPremiumState = {
  isPremium: false,
  isLoading: false,
};

jest.mock('@/src/context/PremiumContext', () => ({
  usePremium: () => mockPremiumState,
}));

jest.mock('@/src/context/auth', () => ({
  useAuth: () => mockAuthState,
}));

jest.mock('@/src/firebase/config', () => ({
  auth: {
    currentUser: { uid: 'test-user-id' },
  },
  db: {},
}));

jest.mock('@/src/services/ListService', () => ({
  listService: {
    addToList: (...args: any[]) => mockAddToList(...args),
    createList: (...args: any[]) => mockCreateList(...args),
    deleteList: (...args: any[]) => mockDeleteList(...args),
    getUserLists: (...args: any[]) => mockGetUserLists(...args),
    removeFromList: (...args: any[]) => mockRemoveFromList(...args),
    rememberListLayouts: jest.fn(),
  },
  DEFAULT_LISTS: [],
}));

jest.mock('@/src/services/PreferencesService', () => ({
  preferencesService: {
    fetchPreferences: (...args: any[]) => mockFetchPreferences(...args),
    updatePreference: (...args: any[]) => mockUpdatePreference(...args),
  },
}));

import {
  PremiumLimitError,
  useAddToList,
  useBulkDeleteLists,
  useCreateList,
  useDeleteList,
  useLists,
  useMediaLists,
  useRemoveFromList,
  useRestoreListItems,
} from '@/src/hooks/useLists';

type Deferred<T> = {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (error: Error) => void;
};

const createDeferred = <T,>(): Deferred<T> => {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;

  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });

  return { promise, resolve, reject };
};

const createQueryClient = () =>
  new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

function createWrapper(client: QueryClient) {
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

beforeAll(() => {
  notifyManager.setNotifyFunction((fn: () => void) => act(fn));
});

afterAll(() => {
  notifyManager.setNotifyFunction((fn: () => void) => fn());
});

describe('useAddToList', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAuthState.user = { uid: 'test-user-id' };
    mockAddToList.mockResolvedValue(undefined);
    mockCreateList.mockResolvedValue('created-list');
    mockDeleteList.mockResolvedValue(undefined);
    mockGetUserLists.mockResolvedValue([]);
    mockFetchPreferences.mockResolvedValue({});
    mockRemoveFromList.mockResolvedValue(undefined);
    mockUpdatePreference.mockResolvedValue(undefined);
    mockPremiumState.isPremium = false;
    mockPremiumState.isLoading = false;
  });

  it('enforces free tier item limits before optimistic updates', async () => {
    const client = createQueryClient();

    const items: Record<string, any> = {};
    for (let i = 0; i < 50; i += 1) {
      items[i] = { id: i, media_type: 'movie', addedAt: Date.now() };
    }

    client.setQueryData(
      ['lists', 'test-user-id'],
      [
        {
          id: 'watchlist',
          name: 'Watchlist',
          items,
        },
      ]
    );

    const { result } = renderHook(() => useAddToList(), {
      wrapper: createWrapper(client),
    });

    await act(async () => {
      await expect(
        result.current.mutateAsync({
          listId: 'watchlist',
          mediaItem: {
            id: 999,
            title: 'New Movie',
            media_type: 'movie',
            poster_path: null,
            vote_average: 0,
            release_date: '2024-01-01',
          },
        })
      ).rejects.toBeInstanceOf(PremiumLimitError);
    });

    expect(mockAddToList).not.toHaveBeenCalled();
  });

  it('rolls back optimistic updates when mutation fails', async () => {
    const client = createQueryClient();
    const invalidateSpy = jest.spyOn(client, 'invalidateQueries');

    const initialLists = [
      {
        id: 'watchlist',
        name: 'Watchlist',
        items: {
          1: { id: 1, media_type: 'movie', addedAt: Date.now() },
        },
      },
    ];

    client.setQueryData(['lists', 'test-user-id'], initialLists);
    mockAddToList.mockRejectedValueOnce(new Error('Network error'));

    const { result } = renderHook(() => useAddToList(), {
      wrapper: createWrapper(client),
    });

    await act(async () => {
      await expect(
        result.current.mutateAsync({
          listId: 'watchlist',
          mediaItem: {
            id: 2,
            title: 'Another Movie',
            media_type: 'movie',
            poster_path: null,
            vote_average: 0,
            release_date: '2024-01-01',
          },
        })
      ).rejects.toThrow('Network error');
    });

    expect(client.getQueryData(['lists', 'test-user-id'])).toEqual(initialLists);
    await waitFor(() => {
      expect(invalidateSpy).toHaveBeenCalledWith({
        queryKey: ['lists', 'test-user-id'],
        refetchType: 'active',
      });
      expect(invalidateSpy).toHaveBeenCalledWith({
        queryKey: [LIST_MEMBERSHIP_INDEX_QUERY_KEY, 'test-user-id'],
        refetchType: 'active',
      });
    });
  });
});

describe('useCreateList', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAuthState.user = { uid: 'test-user-id' };
    mockCreateList.mockResolvedValue('created-list');
    mockPremiumState.isPremium = false;
    mockPremiumState.isLoading = false;
  });

  it('seeds the hydrated lists cache and still invalidates the lists query', async () => {
    const client = createQueryClient();
    const invalidateSpy = jest.spyOn(client, 'invalidateQueries');

    client.setQueryData(['lists', 'test-user-id'], [
      {
        id: 'watchlist',
        name: 'Watchlist',
        items: {},
        createdAt: 1,
      },
      {
        id: 'existing-custom-list',
        name: 'Existing Custom List',
        items: {},
        createdAt: 2,
      },
    ]);

    const { result } = renderHook(() => useCreateList(), {
      wrapper: createWrapper(client),
    });

    await act(async () => {
      await expect(
        result.current.mutateAsync({
          name: 'Fresh Picks',
          description: 'Weekend queue',
        })
      ).resolves.toBe('created-list');
    });

    expect(mockCreateList).toHaveBeenCalledWith('Fresh Picks', 'Weekend queue');
    expect(client.getQueryData(['lists', 'test-user-id'])).toEqual([
      {
        id: 'watchlist',
        name: 'Watchlist',
        items: {},
        createdAt: 1,
      },
      {
        id: 'existing-custom-list',
        name: 'Existing Custom List',
        items: {},
        createdAt: 2,
      },
      {
        id: 'created-list',
        name: 'Fresh Picks',
        description: 'Weekend queue',
        items: {},
        createdAt: expect.any(Number),
      },
    ]);

    await waitFor(() => {
      expect(invalidateSpy).toHaveBeenCalledWith({
        queryKey: ['lists', 'test-user-id'],
      });
    });
  });
});

describe('useLists', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAuthState.user = { uid: 'test-user-id' };
    mockGetUserLists.mockResolvedValue([]);
  });

  it('does not fetch lists for anonymous users', () => {
    mockAuthState.user = { uid: 'anon-1', isAnonymous: true } as any;

    const client = createQueryClient();
    const { result } = renderHook(() => useLists(), {
      wrapper: createWrapper(client),
    });

    expect(mockGetUserLists).not.toHaveBeenCalled();
    expect(result.current.data).toEqual([]);
    expect(result.current.isLoading).toBe(false);
  });
});

describe('useRemoveFromList', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAuthState.user = { uid: 'test-user-id' };
    mockRemoveFromList.mockResolvedValue(undefined);
  });

  it('invalidates list and membership queries when removal fails', async () => {
    const client = createQueryClient();
    const invalidateSpy = jest.spyOn(client, 'invalidateQueries');

    const initialLists = [
      {
        id: 'watchlist',
        name: 'Watchlist',
        items: {
          1: { id: 1, media_type: 'movie', addedAt: Date.now() },
        },
      },
    ];

    client.setQueryData(['lists', 'test-user-id'], initialLists);
    mockRemoveFromList.mockRejectedValueOnce(new Error('Network error'));

    const { result } = renderHook(() => useRemoveFromList(), {
      wrapper: createWrapper(client),
    });

    await act(async () => {
      await expect(
        result.current.mutateAsync({
          listId: 'watchlist',
          item: { id: 1, media_type: 'movie' },
        })
      ).rejects.toThrow('Network error');
    });

    expect(client.getQueryData(['lists', 'test-user-id'])).toEqual(initialLists);
    await waitFor(() => {
      expect(invalidateSpy).toHaveBeenCalledWith({
        queryKey: ['lists', 'test-user-id'],
        refetchType: 'active',
      });
      expect(invalidateSpy).toHaveBeenCalledWith({
        queryKey: [LIST_MEMBERSHIP_INDEX_QUERY_KEY, 'test-user-id'],
        refetchType: 'active',
      });
    });
  });
});

describe('useRemoveFromList with seasons', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAuthState.user = { uid: 'test-user-id' };
    mockRemoveFromList.mockResolvedValue(undefined);
  });

  it('removes only that season from the cache and membership index', async () => {
    const client = createQueryClient();
    const addedAt = Date.now();
    client.setQueryData(
      ['lists', 'test-user-id'],
      [
        {
          id: 'watchlist',
          name: 'Watchlist',
          items: {
            '1396': { id: 1396, media_type: 'tv', addedAt },
            'season-1396-3': { id: 1396, media_type: 'season', season_number: 3, addedAt },
            'season-1396-0': { id: 1396, media_type: 'season', season_number: 0, addedAt },
          },
        },
      ]
    );
    client.setQueryData(['list-membership-index', 'test-user-id'], {
      '1396-tv': ['watchlist'],
      '1396-season-3': ['watchlist'],
      '1396-season-0': ['watchlist'],
    });
    // Keep the optimistic result in place instead of refetching.
    jest.spyOn(client, 'invalidateQueries').mockResolvedValue(undefined);

    const { result } = renderHook(() => useRemoveFromList(), {
      wrapper: createWrapper(client),
    });

    await act(async () => {
      await result.current.mutateAsync({
        listId: 'watchlist',
        item: { id: 1396, media_type: 'season', season_number: 3 },
      });
    });

    expect(mockRemoveFromList).toHaveBeenCalledWith('watchlist', {
      id: 1396,
      media_type: 'season',
      season_number: 3,
    });
    const lists = client.getQueryData<{ items: Record<string, unknown> }[]>([
      'lists',
      'test-user-id',
    ]);
    expect(Object.keys(lists![0].items).sort()).toEqual(['1396', 'season-1396-0']);
    expect(client.getQueryData(['list-membership-index', 'test-user-id'])).toEqual({
      '1396-tv': ['watchlist'],
      '1396-season-0': ['watchlist'],
    });
  });
});

describe('useDeleteList', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAuthState.user = { uid: 'test-user-id' };
    mockDeleteList.mockResolvedValue(undefined);
    mockGetUserLists.mockResolvedValue([
      {
        id: 'remaining-list',
        name: 'Remaining List',
        items: {},
        createdAt: 2,
      },
    ]);
    mockFetchPreferences.mockResolvedValue({
      homeScreenLists: [
        { id: 'deleted-list', type: 'custom', label: 'Deleted List' },
        { id: 'remaining-list', type: 'custom', label: 'Old Remaining Name' },
      ],
    });
    mockUpdatePreference.mockResolvedValue(undefined);
  });

  it('repairs home screen selections even when preferences are not cached', async () => {
    const client = createQueryClient();

    const { result } = renderHook(() => useDeleteList(), {
      wrapper: createWrapper(client),
    });

    await act(async () => {
      await result.current.mutateAsync('deleted-list');
    });

    await waitFor(() => {
      expect(mockDeleteList).toHaveBeenCalledWith('deleted-list');
      expect(mockFetchPreferences).toHaveBeenCalledWith('test-user-id');
      expect(mockGetUserLists).toHaveBeenCalledWith('test-user-id');
      expect(mockUpdatePreference).toHaveBeenCalledWith('homeScreenLists', [
        { id: 'remaining-list', type: 'custom', label: 'Remaining List' },
      ]);
      expect(client.getQueryData(['preferences', 'test-user-id'])).toEqual({
        homeScreenLists: [{ id: 'remaining-list', type: 'custom', label: 'Remaining List' }],
      });
    });
  });
});

describe('useBulkDeleteLists', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAuthState.user = { uid: 'test-user-id' };
    mockDeleteList.mockResolvedValue(undefined);
    mockUpdatePreference.mockResolvedValue(undefined);
    mockFetchPreferences.mockResolvedValue({});
  });

  it('tracks progress and repairs caches once after a successful batch', async () => {
    const client = createQueryClient();
    const invalidateSpy = jest.spyOn(client, 'invalidateQueries');

    client.setQueryData(['lists', 'test-user-id'], [
      {
        id: 'delete-a',
        name: 'Delete A',
        items: {},
        createdAt: 1,
      },
      {
        id: 'delete-b',
        name: 'Delete B',
        items: {},
        createdAt: 2,
      },
      {
        id: 'keep-list',
        name: 'Keep List',
        items: {},
        createdAt: 3,
      },
    ]);
    client.setQueryData([LIST_MEMBERSHIP_INDEX_QUERY_KEY, 'test-user-id'], {
      '1-movie': ['delete-a', 'delete-b', 'keep-list'],
    });
    client.setQueryData(['preferences', 'test-user-id'], {
      homeScreenLists: [
        { id: 'delete-a', type: 'custom', label: 'Delete A' },
        { id: 'delete-b', type: 'custom', label: 'Delete B' },
        { id: 'keep-list', type: 'custom', label: 'Old Keep Name' },
      ],
    });

    const onProgress = jest.fn();

    const { result } = renderHook(() => useBulkDeleteLists(), {
      wrapper: createWrapper(client),
    });

    let mutationResult: Awaited<ReturnType<typeof result.current.mutateAsync>>;

    await act(async () => {
      mutationResult = await result.current.mutateAsync({
        listIds: ['delete-a', 'delete-b'],
        onProgress,
      });
    });

    expect(mutationResult!).toEqual({
      deletedIds: ['delete-a', 'delete-b'],
      failedIds: [],
    });
    expect(onProgress).toHaveBeenNthCalledWith(1, 1, 2);
    expect(onProgress).toHaveBeenNthCalledWith(2, 2, 2);
    expect(mockDeleteList).toHaveBeenNthCalledWith(1, 'delete-a');
    expect(mockDeleteList).toHaveBeenNthCalledWith(2, 'delete-b');
    expect(mockGetUserLists).not.toHaveBeenCalled();
    expect(mockFetchPreferences).not.toHaveBeenCalled();
    expect(mockUpdatePreference).toHaveBeenCalledTimes(1);
    expect(mockUpdatePreference).toHaveBeenCalledWith('homeScreenLists', [
      { id: 'keep-list', type: 'custom', label: 'Keep List' },
    ]);
    expect(client.getQueryData(['lists', 'test-user-id'])).toEqual([
      {
        id: 'keep-list',
        name: 'Keep List',
        items: {},
        createdAt: 3,
      },
    ]);
    expect(client.getQueryData([LIST_MEMBERSHIP_INDEX_QUERY_KEY, 'test-user-id'])).toEqual({
      '1-movie': ['keep-list'],
    });

    await waitFor(() => {
      expect(invalidateSpy).toHaveBeenCalledTimes(2);
      expect(invalidateSpy).toHaveBeenCalledWith({
        queryKey: ['lists', 'test-user-id'],
        refetchType: 'active',
      });
      expect(invalidateSpy).toHaveBeenCalledWith({
        queryKey: [LIST_MEMBERSHIP_INDEX_QUERY_KEY, 'test-user-id'],
        refetchType: 'active',
      });
    });
  });

  it('continues on failures and returns failed ids while updating caches once', async () => {
    const client = createQueryClient();
    const invalidateSpy = jest.spyOn(client, 'invalidateQueries');

    client.setQueryData(['lists', 'test-user-id'], [
      {
        id: 'delete-a',
        name: 'Delete A',
        items: {},
        createdAt: 1,
      },
      {
        id: 'delete-b',
        name: 'Delete B',
        items: {},
        createdAt: 2,
      },
      {
        id: 'delete-c',
        name: 'Delete C',
        items: {},
        createdAt: 3,
      },
      {
        id: 'keep-list',
        name: 'Keep List',
        items: {},
        createdAt: 4,
      },
    ]);
    client.setQueryData([LIST_MEMBERSHIP_INDEX_QUERY_KEY, 'test-user-id'], {
      '1-movie': ['delete-a', 'delete-b', 'delete-c', 'keep-list'],
    });
    client.setQueryData(['preferences', 'test-user-id'], {
      homeScreenLists: [
        { id: 'delete-a', type: 'custom', label: 'Delete A' },
        { id: 'delete-b', type: 'custom', label: 'Delete B' },
        { id: 'delete-c', type: 'custom', label: 'Delete C' },
        { id: 'keep-list', type: 'custom', label: 'Keep List' },
      ],
    });

    mockDeleteList
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('timeout'))
      .mockResolvedValueOnce(undefined);

    const onProgress = jest.fn();

    const { result } = renderHook(() => useBulkDeleteLists(), {
      wrapper: createWrapper(client),
    });

    let mutationResult: Awaited<ReturnType<typeof result.current.mutateAsync>>;

    await act(async () => {
      mutationResult = await result.current.mutateAsync({
        listIds: ['delete-a', 'delete-b', 'delete-c'],
        onProgress,
      });
    });

    expect(mutationResult!).toEqual({
      deletedIds: ['delete-a', 'delete-c'],
      failedIds: ['delete-b'],
    });
    expect(onProgress).toHaveBeenNthCalledWith(1, 1, 3);
    expect(onProgress).toHaveBeenNthCalledWith(2, 2, 3);
    expect(onProgress).toHaveBeenNthCalledWith(3, 3, 3);
    expect(mockUpdatePreference).toHaveBeenCalledTimes(1);
    expect(mockUpdatePreference).toHaveBeenCalledWith('homeScreenLists', [
      { id: 'delete-b', type: 'custom', label: 'Delete B' },
      { id: 'keep-list', type: 'custom', label: 'Keep List' },
    ]);
    expect(client.getQueryData(['lists', 'test-user-id'])).toEqual([
      {
        id: 'delete-b',
        name: 'Delete B',
        items: {},
        createdAt: 2,
      },
      {
        id: 'keep-list',
        name: 'Keep List',
        items: {},
        createdAt: 4,
      },
    ]);
    expect(client.getQueryData([LIST_MEMBERSHIP_INDEX_QUERY_KEY, 'test-user-id'])).toEqual({
      '1-movie': ['delete-b', 'keep-list'],
    });

    await waitFor(() => {
      expect(invalidateSpy).toHaveBeenCalledTimes(2);
    });
  });
});

describe('useMediaLists', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAuthState.user = { uid: 'test-user-id' };
    mockGetUserLists.mockResolvedValue([]);
  });

  it('loads membership in lite mode defaults', async () => {
    mockGetUserLists.mockResolvedValueOnce([
      {
        id: 'watchlist',
        name: 'Watchlist',
        items: {
          123: {
            id: 123,
            title: 'Example',
            poster_path: null,
            media_type: 'movie',
            vote_average: 7.5,
            release_date: '2024-01-01',
            addedAt: Date.now(),
          },
        },
      },
      {
        id: 'favorites',
        name: 'Favorites',
        items: {},
      },
    ]);

    const client = createQueryClient();
    const { result } = renderHook(() => useMediaLists(123, 'movie'), {
      wrapper: createWrapper(client),
    });

    expect(mockGetUserLists).toHaveBeenCalledWith('test-user-id');

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
      expect(result.current.membership).toEqual({ watchlist: true });
    });
  });

  it('reports loading while query is pending, then resolves', async () => {
    const deferred = createDeferred<any[]>();
    mockGetUserLists.mockReturnValueOnce(deferred.promise);

    const client = createQueryClient();
    const { result } = renderHook(() => useMediaLists(456, 'tv'), {
      wrapper: createWrapper(client),
    });

    expect(result.current.isLoading).toBe(true);
    expect(result.current.membership).toEqual({});

    act(() => {
      deferred.resolve([
        {
          id: 'favorites',
          name: 'Favorites',
          items: {
            456: {
              id: 456,
              title: 'Example Show',
              poster_path: null,
              media_type: 'tv',
              vote_average: 8.1,
              release_date: '2023-04-01',
              addedAt: Date.now(),
            },
          },
        },
      ]);
    });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
      expect(result.current.membership).toEqual({ favorites: true });
    });
  });

  it('does not fetch when signed out', () => {
    mockAuthState.user = null;

    const client = createQueryClient();
    const { result } = renderHook(() => useMediaLists(999, 'movie'), {
      wrapper: createWrapper(client),
    });

    expect(mockGetUserLists).not.toHaveBeenCalled();
    expect(result.current.membership).toEqual({});
    expect(result.current.isLoading).toBe(false);
  });
});

describe('useRestoreListItems', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAuthState.user = { uid: 'test-user-id' };
  });

  it('puts entries back with their added dates, then refreshes the lists', async () => {
    mockAddToList.mockResolvedValue(undefined);
    const client = createQueryClient();
    const invalidate = jest.spyOn(client, 'invalidateQueries');
    const { result } = renderHook(() => useRestoreListItems(), { wrapper: createWrapper(client) });

    await act(async () => {
      await result.current(
        'watchlist',
        [{ id: 1, media_type: 'movie', title: 'Alien', addedAt: 10 } as never],
        'Should Watch'
      );
    });

    expect(mockAddToList).toHaveBeenCalledWith(
      'watchlist',
      { id: 1, media_type: 'movie', title: 'Alien' },
      'Should Watch',
      { addedAt: 10 }
    );
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['lists', 'test-user-id'] });
  });

  it('refreshes the lists even when a restore fails', async () => {
    mockAddToList.mockRejectedValue(new Error('offline'));
    const client = createQueryClient();
    const invalidate = jest.spyOn(client, 'invalidateQueries');
    const { result } = renderHook(() => useRestoreListItems(), { wrapper: createWrapper(client) });

    await act(async () => {
      await expect(
        result.current('watchlist', [{ id: 1, media_type: 'movie', addedAt: 10 } as never])
      ).rejects.toThrow('offline');
    });

    expect(invalidate).toHaveBeenCalled();
  });
});
