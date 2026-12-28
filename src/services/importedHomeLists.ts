import { DEFAULT_HOME_LISTS, MAX_HOME_LISTS } from '@/src/constants/homeScreenLists';
import { auth } from '@/src/firebase/config';
import { listService, type UserList } from '@/src/services/ListService';
import { preferencesService } from '@/src/services/PreferencesService';
import type { HomeScreenListItem } from '@/src/types/preferences';
import { seedHomeScreenListsCache } from '@/src/utils/preferencesCache';
import type { QueryClient } from '@tanstack/react-query';

/** Shown first on Home after an import. Home translates the labels by id. */
const IMPORTED_LISTS: HomeScreenListItem[] = [
  { id: 'currently-watching', type: 'default', label: 'Currently Watching' },
  { id: 'watchlist', type: 'default', label: 'Should Watch' },
];

/**
 * The Home rows for a new account that imported its library: what it is watching and wants to
 * watch, then the usual ones. A list the import left empty is not shown. Pass null when what
 * was imported isn't known yet. Returns null when the usual rows are fine.
 */
export function getHomeListsAfterImport(
  lists: Pick<UserList, 'id' | 'items'>[] | null
): HomeScreenListItem[] | null {
  const filled = IMPORTED_LISTS.filter(
    ({ id }) => !lists || Object.keys(lists.find((list) => list.id === id)?.items ?? {}).length > 0
  );
  return filled.length > 0 ? [...filled, ...DEFAULT_HOME_LISTS].slice(0, MAX_HOME_LISTS) : null;
}

/**
 * Put the imported lists first on Home. The import skips the question that normally sets the
 * Home rows. Never rejects: Home then keeps its usual rows.
 */
export async function showImportedListsOnHome(
  userId: string,
  queryClient: QueryClient,
  { isStillSyncing = false }: { isStillSyncing?: boolean } = {}
): Promise<void> {
  try {
    const lists = isStillSyncing
      ? null
      : await queryClient
          // Home shows the same lists next, so it reads them from here (src/hooks/useLists.ts).
          .fetchQuery({
            queryKey: ['lists', userId],
            queryFn: () => listService.getUserLists(userId),
          })
          .catch((error) => {
            console.warn('[importedHomeLists] Could not read the imported lists:', error);
            return null;
          });
    const homeLists = getHomeListsAfterImport(lists);
    // The preference is written to whoever is signed in.
    if (!homeLists || auth.currentUser?.uid !== userId) return;

    await preferencesService.updatePreference('homeScreenLists', homeLists);
    if (auth.currentUser?.uid === userId) {
      seedHomeScreenListsCache(queryClient, userId, homeLists);
    }
  } catch (error) {
    console.warn('[importedHomeLists] Could not put the imported lists on Home:', error);
  }
}
