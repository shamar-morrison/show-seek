import CustomListDetailScreen from '@/app/(tabs)/library/custom-list/[id]';
import { act, render } from '@testing-library/react-native';
import React from 'react';

const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockRefetch = jest.fn();
const mockRemoveMutateAsync = jest.fn();
const mockDeleteMutateAsync = jest.fn();
const mockUseHeaderSearch = jest.fn();
const mockUseLists = jest.fn();
const mockFilterMediaItems = jest.fn();
const mockHasActiveFilters = jest.fn();

let mockViewMode: 'grid' | 'list' = 'grid';
let capturedMediaGridProps: any = null;
let capturedFlashListProps: any = null;

const baseItem = {
  id: 101,
  title: 'Movie One',
  media_type: 'movie' as const,
  vote_average: 8.2,
  release_date: '2024-01-01',
  poster_path: '/poster.jpg',
  addedAt: 1,
};

const baseList = {
  id: 'list-1',
  name: 'Sci-Fi Queue',
  description: 'Future worlds',
  items: { 101: baseItem },
  createdAt: 1,
  updatedAt: 2,
};

jest.mock('expo-router', () => ({
  Stack: {
    Screen: () => null,
  },
  useLocalSearchParams: () => ({ id: 'list-1' }),
  useRouter: () => ({
    push: (...args: unknown[]) => mockPush(...args),
    replace: (...args: unknown[]) => mockReplace(...args),
  }),
}));

jest.mock('expo-haptics', () => ({
  ImpactFeedbackStyle: {
    Light: 'light',
    Medium: 'medium',
  },
  NotificationFeedbackType: {
    Success: 'success',
    Error: 'error',
  },
  impactAsync: jest.fn(),
  notificationAsync: jest.fn(),
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0 }),
}));

jest.mock('@/src/hooks/useLists', () => ({
  useLists: () => mockUseLists(),
  useRestoreListItems: () => jest.fn(),
  useRemoveFromList: () => ({
    isPending: false,
    mutateAsync: (...args: unknown[]) => mockRemoveMutateAsync(...args),
  }),
  useDeleteList: () => ({
    isPending: false,
    mutateAsync: (...args: unknown[]) => mockDeleteMutateAsync(...args),
  }),
}));

jest.mock('@/src/components/library/ActiveFiltersBar', () => ({
  ActiveFiltersBar: () => null,
}));

jest.mock('@/src/hooks/useListItemRuntimes', () => ({
  useListItemRuntimes: () => ({ runtimes: new Map(), isResolving: false, done: 0, total: 0 }),
}));

jest.mock('@/src/hooks/useRefreshListRatings', () => ({
  useRefreshListRatings: () => undefined,
}));

jest.mock('@/src/hooks/useRatings', () => ({
  useUserRatingMap: () => ({ ratings: new Map(), isLoading: false }),
}));

jest.mock('@/src/hooks/useHeaderSearch', () => ({
  useHeaderSearch: (...args: unknown[]) => mockUseHeaderSearch(...args),
}));

jest.mock('@/src/hooks/useGenres', () => ({
  useAllGenres: () => ({ data: {} }),
}));

jest.mock('@/src/hooks/useMediaGridHandlers', () => ({
  useMediaGridHandlers: () => ({
    handleItemPress: jest.fn(),
    handleLongPress: jest.fn(),
    handleShowToast: jest.fn(),
    addToListModalRef: { current: null },
    selectedMediaItems: [],
    selectedCount: 0,
    isSelectionMode: false,
    isItemSelected: jest.fn(() => false),
    clearSelection: jest.fn(),
    toastRef: { current: null },
  }),
}));

jest.mock('@/src/hooks/useListDetailMultiSelectActions', () => ({
  useListDetailMultiSelectActions: () => ({
    bulkAddMode: 'copy',
    bulkPrimaryLabel: 'Add',
    selectionContentBottomPadding: 0,
    handleActionBarHeightChange: jest.fn(),
    handleRemoveSelectedItems: jest.fn(),
    bulkRemoveProgress: null,
    isBulkRemoving: false,
  }),
}));

jest.mock('@/src/hooks/useViewModeToggle', () => ({
  useViewModeToggle: () => ({
    viewMode: mockViewMode,
    isLoadingPreference: false,
  }),
}));

jest.mock('@/src/utils/listActions', () => ({
  createSortAction: ({ onPress, showBadge }: { onPress: () => void; showBadge: boolean }) => ({
    id: 'sort',
    label: 'Sort',
    onPress,
    showBadge,
  }),
}));

jest.mock('@/src/utils/listFilters', () => ({
  DEFAULT_WATCH_STATUS_FILTERS: {},
  filterMediaItems: (...args: unknown[]) => mockFilterMediaItems(...args),
  hasActiveFilters: (...args: unknown[]) => mockHasActiveFilters(...args),
}));

jest.mock('@/src/components/library/MediaGrid', () => ({
  MediaGrid: (props: any) => {
    const React = require('react');
    const { View } = require('react-native');

    capturedMediaGridProps = props;

    return React.createElement(View, { testID: 'media-grid' });
  },
}));

jest.mock('@shopify/flash-list', () => ({
  FlashList: (props: any) => {
    const React = require('react');
    const { View } = require('react-native');

    capturedFlashListProps = props;

    return React.createElement(
      View,
      { testID: 'flash-list' },
      (!props.data || props.data.length === 0) && props.ListEmptyComponent
        ? props.ListEmptyComponent
        : null
    );
  },
}));

jest.mock('@/src/components/library/EmptyState', () => ({
  EmptyState: ({ title }: { title: string }) => {
    const React = require('react');
    const { Text } = require('react-native');
    return React.createElement(Text, { testID: 'empty-state-title' }, title);
  },
}));

jest.mock('@/src/components/library/SearchEmptyState', () => ({
  SearchEmptyState: () => {
    const React = require('react');
    const { Text } = require('react-native');
    return React.createElement(Text, { testID: 'search-empty-state' }, 'search-empty');
  },
}));

jest.mock('@/src/components/AddToListModal', () => {
  const React = require('react');
  return {
    __esModule: true,
    default: React.forwardRef(() => null),
  };
});

jest.mock('@/src/hooks/useOpenShareCard', () => ({
  useOpenShareCard: () => jest.fn(),
}));

jest.mock('@/src/hooks/usePosterOverrides', () => ({
  usePosterOverrides: () => ({
    resolvePosterPath: (_type: string, _id: number, path: string | null) => path,
  }),
}));

let mockListActions: { id: string; onPress: () => void; disabled?: boolean }[] = [];
jest.mock('@/src/components/ListActionsModal', () => {
  const React = require('react');
  return {
    __esModule: true,
    default: React.forwardRef((props: { actions: typeof mockListActions }) => {
      mockListActions = props.actions;
      return null;
    }),
    ListActionsIcon: () => null,
  };
});

jest.mock('@/src/components/RenameListModal', () => {
  const React = require('react');
  return {
    __esModule: true,
    default: React.forwardRef(() => null),
  };
});

jest.mock('@/src/components/ShuffleModal', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@/src/components/library/BulkRemoveProgressModal', () => ({
  BulkRemoveProgressModal: () => null,
}));
jest.mock('@/src/components/MediaSortModal', () => ({
  DEFAULT_SORT_STATE: {
    option: 'recentlyAdded',
    direction: 'desc',
  },
  CUSTOM_ORDER_SORT_STATE: { option: 'customOrder', direction: 'asc' },
  LIST_SORT_OPTIONS: ['recentlyAdded', 'alphabetical'],
  ORDERABLE_LIST_SORT_OPTIONS: ['customOrder', 'recentlyAdded', 'alphabetical'],
}));
jest.mock('@/src/components/library/LibrarySortModal', () => ({
  LibrarySortModal: () => null,
}));
jest.mock('@/src/components/library/MediaListCard', () => ({
  MediaListCard: () => null,
}));
jest.mock('@/src/components/library/MultiSelectActionBar', () => ({
  MultiSelectActionBar: () => null,
}));
jest.mock('@/src/components/library/QueryErrorState', () => ({
  QueryErrorState: () => null,
}));
jest.mock('@/src/components/ui/FullScreenLoading', () => ({
  FullScreenLoading: () => null,
}));
jest.mock('@/src/components/ui/Toast', () => {
  const React = require('react');
  return {
    __esModule: true,
    default: React.forwardRef(() => null),
  };
});
jest.mock('@/src/components/WatchStatusFiltersModal', () => ({
  __esModule: true,
  default: () => null,
}));

describe('CustomListDetailScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    capturedMediaGridProps = null;
    capturedFlashListProps = null;
    mockViewMode = 'grid';
    mockRefetch.mockReset().mockResolvedValue(undefined);
    mockRemoveMutateAsync.mockReset().mockResolvedValue(undefined);
    mockDeleteMutateAsync.mockReset().mockResolvedValue(undefined);
    mockFilterMediaItems.mockImplementation((items) => items);
    mockHasActiveFilters.mockReturnValue(false);
    mockUseLists.mockReturnValue({
      data: [baseList],
      isLoading: false,
      isFetching: false,
      isError: false,
      error: null,
      refetch: mockRefetch,
    });
    mockUseHeaderSearch.mockReturnValue({
      searchQuery: '',
      isSearchActive: false,
      filteredItems: [baseItem],
      deactivateSearch: jest.fn(),
      setSearchQuery: jest.fn(),
      searchButton: { onPress: jest.fn(), showBadge: false },
    });
  });

  it('forwards refresh props to MediaGrid in grid mode and preserves the default empty state', async () => {
    mockFilterMediaItems.mockReturnValue([]);
    mockUseHeaderSearch.mockReturnValue({
      searchQuery: '',
      isSearchActive: false,
      filteredItems: [],
      deactivateSearch: jest.fn(),
      setSearchQuery: jest.fn(),
      searchButton: { onPress: jest.fn(), showBadge: false },
    });

    render(<CustomListDetailScreen />);

    expect(capturedMediaGridProps).toBeTruthy();
    expect(capturedMediaGridProps.refreshing).toBe(false);
    expect(capturedMediaGridProps.emptyState.title).toBe('library.emptyList');

    await act(async () => {
      await capturedMediaGridProps.onRefresh();
    });

    expect(mockRefetch).toHaveBeenCalledTimes(1);
  });

  it('wires FlashList refresh in list mode and keeps the search empty state', async () => {
    mockViewMode = 'list';
    mockUseHeaderSearch.mockReturnValue({
      searchQuery: 'missing',
      isSearchActive: true,
      filteredItems: [],
      deactivateSearch: jest.fn(),
      setSearchQuery: jest.fn(),
      searchButton: { onPress: jest.fn(), showBadge: false },
    });

    const { getByTestId } = render(<CustomListDetailScreen />);

    expect(getByTestId('search-empty-state')).toBeTruthy();
    expect(capturedFlashListProps).toBeTruthy();
    expect(capturedFlashListProps.refreshing).toBe(false);

    await act(async () => {
      await capturedFlashListProps.onRefresh();
    });

    expect(mockRefetch).toHaveBeenCalledTimes(1);
  });

  it('shows a list ordered by hand in its custom order', () => {
    const item = (id: number, addedAt: number, position?: number) => ({
      ...baseItem,
      id,
      title: `Movie ${id}`,
      addedAt,
      ...(position === undefined ? {} : { position }),
    });
    mockUseLists.mockReturnValue({
      data: [
        {
          ...baseList,
          items: { 'movie-1': item(1, 10), 'movie-2': item(2, 20, 5), 'movie-3': item(3, 30, 15) },
        },
      ],
      isLoading: false,
      isFetching: false,
      isError: false,
      error: null,
      refetch: mockRefetch,
    });

    render(<CustomListDetailScreen />);

    const { items } = mockUseHeaderSearch.mock.calls.at(-1)[0];
    // Positions 5 and 15 come first; the unplaced item sits at its added date (10).
    expect(items.map((entry: { id: number }) => entry.id)).toEqual([2, 1, 3]);
  });

  it('offers Reorder in the menu once the list has two items', () => {
    render(<CustomListDetailScreen />);
    expect(mockListActions.find((action) => action.id === 'reorder')?.disabled).toBe(true);

    mockUseLists.mockReturnValue({
      data: [{ ...baseList, items: { 101: baseItem, 102: { ...baseItem, id: 102 } } }],
      isLoading: false,
      isFetching: false,
      isError: false,
      error: null,
      refetch: mockRefetch,
    });
    render(<CustomListDetailScreen />);
    const reorder = mockListActions.find((action) => action.id === 'reorder')!;
    expect(reorder.disabled).toBe(false);
    reorder.onPress();

    expect(mockPush).toHaveBeenCalledWith('/(tabs)/library/reorder-list/list-1');
  });

  it('does not redirect while the lists query is still refetching', () => {
    mockUseLists.mockReturnValue({
      data: [],
      isLoading: false,
      isFetching: true,
      isError: false,
      error: null,
      refetch: mockRefetch,
    });

    render(<CustomListDetailScreen />);

    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('redirects to custom lists once the query has settled and the list is still missing', () => {
    mockUseLists.mockReturnValue({
      data: [],
      isLoading: false,
      isFetching: false,
      isError: false,
      error: null,
      refetch: mockRefetch,
    });

    render(<CustomListDetailScreen />);

    expect(mockReplace).toHaveBeenCalledWith('/(tabs)/library/custom-lists');
  });
});
