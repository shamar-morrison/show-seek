const mockGetUserLists = jest.fn();
const mockUpdatePreference = jest.fn();
const mockSeedCache = jest.fn();
const mockAuth: { currentUser: { uid: string } | null } = { currentUser: null };

jest.mock('@/src/firebase/config', () => ({
  auth: {
    get currentUser() {
      return mockAuth.currentUser;
    },
  },
}));
jest.mock('@/src/services/ListService', () => ({
  listService: { getUserLists: (...args: unknown[]) => mockGetUserLists(...args) },
}));
jest.mock('@/src/services/PreferencesService', () => ({
  preferencesService: { updatePreference: (...args: unknown[]) => mockUpdatePreference(...args) },
}));
jest.mock('@/src/utils/preferencesCache', () => ({
  seedHomeScreenListsCache: (...args: unknown[]) => mockSeedCache(...args),
}));

import { MAX_HOME_LISTS } from '@/src/constants/homeScreenLists';
import { getHomeListsAfterImport, showImportedListsOnHome } from '@/src/services/importedHomeLists';
import type { UserList } from '@/src/services/ListService';
import type { QueryClient } from '@tanstack/react-query';

const queryClient = {
  fetchQuery: ({ queryFn }: { queryFn: () => unknown }) => queryFn(),
} as unknown as QueryClient;
const list = (id: string, count: number) =>
  ({
    id,
    items: Object.fromEntries(Array.from({ length: count }, (_, index) => [index, { id: index }])),
  }) as unknown as UserList;
const savedIds = () => mockUpdatePreference.mock.calls[0][1].map(({ id }: { id: string }) => id);

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth.currentUser = { uid: 'user-1' };
  mockUpdatePreference.mockResolvedValue(undefined);
});

describe('Home after an import', () => {
  it('starts with the imported lists that have something in them', async () => {
    mockGetUserLists.mockResolvedValue([list('watchlist', 2), list('currently-watching', 0)]);
    await showImportedListsOnHome('user-1', queryClient);

    expect(mockUpdatePreference).toHaveBeenCalledWith('homeScreenLists', expect.any(Array));
    expect(savedIds()[0]).toBe('watchlist');
    expect(savedIds()).not.toContain('currently-watching');
    expect(savedIds()).toHaveLength(MAX_HOME_LISTS);
    expect(mockSeedCache).toHaveBeenCalledTimes(1);
  });

  it('shows both lists while a sync is still filling them', async () => {
    await showImportedListsOnHome('user-1', queryClient, { isStillSyncing: true });
    expect(savedIds().slice(0, 2)).toEqual(['currently-watching', 'watchlist']);
    expect(mockGetUserLists).not.toHaveBeenCalled();
  });

  it('keeps the usual rows when both lists are empty', () => {
    expect(getHomeListsAfterImport([list('watchlist', 0)])).toBeNull();
  });

  it('never writes to another account, and never stops the user on a failure', async () => {
    mockGetUserLists.mockImplementation(async () => {
      mockAuth.currentUser = { uid: 'user-2' };
      return [list('watchlist', 1)];
    });
    await showImportedListsOnHome('user-1', queryClient);
    expect(mockUpdatePreference).not.toHaveBeenCalled();

    jest.spyOn(console, 'warn').mockImplementation(() => {});
    mockAuth.currentUser = { uid: 'user-1' };
    mockUpdatePreference.mockRejectedValue(new Error('offline'));
    await expect(
      showImportedListsOnHome('user-1', queryClient, { isStillSyncing: true })
    ).resolves.toBeUndefined();
  });
});
