import { useMemo } from 'react';
import { useAuth } from '../context/auth';
import { isReleased } from '../utils/dateUtils';
import { buildListItemKey, hasListItemInMap, type ListItemMediaType } from '../utils/listItemKeys';
import { filterNonScriptedTV } from '../utils/nonScriptedFilter';
import { useLists } from './useLists';
import { useNotInterested } from './useNotInterested';
import { usePreferences } from './usePreferences';
import { usePremiumSettingsActive } from './usePremiumSettingsActive';

interface MediaItem {
  id: number;
  media_type?: ListItemMediaType;
  title?: string;
  name?: string;
  release_date?: string;
  first_air_date?: string;
  [key: string]: any;
}

export interface ContentFilterDiagnostics {
  allItemsRemovedByPreferences: boolean;
  removedByPreferences: boolean;
  removedByUnreleasedContent: boolean;
  removedByWatchedContent: boolean;
  removedByTalkShowsAndAwards: boolean;
  removedByNotInterested: boolean;
}

export interface ContentFilterResult<T> {
  diagnostics: ContentFilterDiagnostics;
  filteredItems: T[];
}

export interface ContentFilterOptions {
  /**
   * Force-hide watched content even when the user's hideWatchedContent
   * preference is off (e.g., recommendation surfaces like mood results).
   */
  alwaysHideWatched?: boolean;
  /**
   * Keep titles the user marked Not interested. Search sets this: hiding a title only keeps it
   * out of recommendations, and someone searching for it still wants to find it.
   */
  includeNotInterested?: boolean;
}

const EMPTY_KEYS: ReadonlySet<string> = new Set();

const EMPTY_FILTER_DIAGNOSTICS: ContentFilterDiagnostics = {
  allItemsRemovedByPreferences: false,
  removedByPreferences: false,
  removedByUnreleasedContent: false,
  removedByWatchedContent: false,
  removedByTalkShowsAndAwards: false,
  removedByNotInterested: false,
};

const resolveMediaType = (item: MediaItem): ListItemMediaType | null => {
  if (item.media_type === 'movie' || item.media_type === 'tv') {
    return item.media_type;
  }

  if (typeof item.title === 'string' || typeof item.release_date === 'string') {
    return 'movie';
  }

  if (typeof item.name === 'string' || typeof item.first_air_date === 'string') {
    return 'tv';
  }

  return null;
};

const applyContentFilters = <T extends MediaItem>(
  items: T[] | undefined,
  isAuthenticated: boolean,
  hideWatchedContent: boolean,
  hideUnreleasedContent: boolean,
  lists: Array<{ id: string; items?: Record<string, unknown> }> | undefined,
  hideTalkShowsAndAwards: boolean,
  notInterestedKeys: ReadonlySet<string>
): ContentFilterResult<T> => {
  if (!items?.length) {
    return {
      diagnostics: EMPTY_FILTER_DIAGNOSTICS,
      filteredItems: [],
    };
  }

  // Talk/awards filtering needs no auth and no lists — it applies to
  // logged-out users too (the preference defaults to ON) and runs before the
  // auth gate so browse surfaces stay clean for everyone.
  let preFilteredItems = items;
  let removedByTalkShowsAndAwards = false;
  if (hideTalkShowsAndAwards) {
    const nextItems = filterNonScriptedTV(preFilteredItems, true);
    removedByTalkShowsAndAwards = nextItems.length < preFilteredItems.length;
    preFilteredItems = nextItems;
  }

  if (!isAuthenticated) {
    const removedByPreferences = removedByTalkShowsAndAwards;
    return {
      diagnostics: {
        allItemsRemovedByPreferences: removedByPreferences && preFilteredItems.length === 0,
        removedByPreferences,
        removedByUnreleasedContent: false,
        removedByWatchedContent: false,
        removedByTalkShowsAndAwards,
        removedByNotInterested: false,
      },
      filteredItems: preFilteredItems,
    };
  }

  let filteredItems = preFilteredItems;
  let removedByWatchedContent = false;
  let removedByUnreleasedContent = false;
  let removedByNotInterested = false;

  if (notInterestedKeys.size > 0) {
    const nextItems = filteredItems.filter((item) => {
      const mediaType = resolveMediaType(item);
      return !mediaType || !notInterestedKeys.has(buildListItemKey(mediaType, item.id));
    });
    removedByNotInterested = nextItems.length < filteredItems.length;
    filteredItems = nextItems;
  }

  if (hideWatchedContent) {
    const alreadyWatchedList = lists?.find((list) => list.id === 'already-watched');
    if (alreadyWatchedList?.items) {
      const nextItems = filteredItems.filter((item) => {
        const mediaType = resolveMediaType(item);
        if (!mediaType) {
          return true;
        }

        return !hasListItemInMap(alreadyWatchedList.items, mediaType, item.id);
      });
      removedByWatchedContent = nextItems.length < filteredItems.length;
      filteredItems = nextItems;
    }
  }

  if (hideUnreleasedContent) {
    const nextItems = filteredItems.filter((item) => {
      const releaseDate = item.release_date || item.first_air_date;
      return isReleased(releaseDate);
    });
    removedByUnreleasedContent = nextItems.length < filteredItems.length;
    filteredItems = nextItems;
  }

  const removedByPreferences =
    removedByWatchedContent ||
    removedByUnreleasedContent ||
    removedByTalkShowsAndAwards ||
    removedByNotInterested;

  return {
    diagnostics: {
      allItemsRemovedByPreferences: removedByPreferences && filteredItems.length === 0,
      removedByPreferences,
      removedByUnreleasedContent,
      removedByWatchedContent,
      removedByTalkShowsAndAwards,
      removedByNotInterested,
    },
    filteredItems,
  };
};

export const useContentFilterWithDiagnostics = <T extends MediaItem>(
  items: T[] | undefined,
  options?: ContentFilterOptions
): ContentFilterResult<T> => {
  const { user } = useAuth();
  const { preferences } = usePreferences();
  const isAuthenticated = !!user;
  const alwaysHideWatched = !!options?.alwaysHideWatched;
  // A Premium setting: applies only while the user has Premium (see usePremiumSettingsActive).
  const isPremiumSettingsActive = usePremiumSettingsActive();
  const hideWatchedContent =
    (!!preferences?.hideWatchedContent && isPremiumSettingsActive) || alwaysHideWatched;
  const hideUnreleasedContent = !!preferences?.hideUnreleasedContent;
  const hideTalkShowsAndAwards = !!preferences?.hideTalkShowsAndAwards;
  const shouldSubscribeToLists = isAuthenticated && hideWatchedContent;
  const { data: lists } = useLists({ enabled: shouldSubscribeToLists });
  const { hiddenKeys } = useNotInterested();
  const notInterestedKeys = options?.includeNotInterested ? EMPTY_KEYS : hiddenKeys;

  return useMemo(
    () =>
      applyContentFilters(
        items,
        isAuthenticated,
        hideWatchedContent,
        hideUnreleasedContent,
        lists,
        hideTalkShowsAndAwards,
        notInterestedKeys
      ),
    [
      hideTalkShowsAndAwards,
      notInterestedKeys,
      hideUnreleasedContent,
      hideWatchedContent,
      isAuthenticated,
      items,
      lists,
    ]
  );
};

/**
 * Hook to filter media items based on user preferences.
 * Supports filtering watched content (hideWatchedContent),
 * unreleased content (hideUnreleasedContent), talk shows, late-night,
 * news talk and award ceremonies (hideTalkShowsAndAwards), and titles the
 * user marked Not interested (always, unless includeNotInterested is set).
 *
 * Talk/awards filtering applies to browse surfaces only — callers rendering
 * explicitly saved user content (library lists, calendar, reminders) must
 * not pass their items through this hook.
 *
 * @param items - Array of media items to filter
 * @returns Filtered array with watched/unreleased/talk items removed based on preferences
 */
export const useContentFilter = <T extends MediaItem>(
  items: T[] | undefined,
  options?: ContentFilterOptions
): T[] => {
  return useContentFilterWithDiagnostics(items, options).filteredItems;
};
