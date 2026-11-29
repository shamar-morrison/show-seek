import AddToListModal from '@/src/components/AddToListModal';
import { getListItemKey, getListItemUiKey, type ListItemRef } from '@/src/utils/listItemKeys';
import { BulkRemoveProgressModal } from '@/src/components/library/BulkRemoveProgressModal';
import { EmptyState } from '@/src/components/library/EmptyState';
import { LibrarySortModal } from '@/src/components/library/LibrarySortModal';
import { MediaGrid, MediaGridRef } from '@/src/components/library/MediaGrid';
import { MediaListCard } from '@/src/components/library/MediaListCard';
import { MultiSelectActionBar } from '@/src/components/library/MultiSelectActionBar';
import { QueryErrorState } from '@/src/components/library/QueryErrorState';
import { SearchEmptyState } from '@/src/components/library/SearchEmptyState';
import ListActionsModal, {
  ListActionsIcon,
  ListActionsModalRef,
} from '@/src/components/ListActionsModal';
import { ORDERABLE_LIST_SORT_OPTIONS, SortState } from '@/src/components/MediaSortModal';
import { useRememberedListSort } from '@/src/hooks/useRememberedListSort';
import { setReorderBaseline } from '@/src/screens/reorderBaseline';
import { compareCustomOrder, hasManualOrder } from '@/src/utils/listOrder';
import { FullScreenLoading } from '@/src/components/ui/FullScreenLoading';
import Toast from '@/src/components/ui/Toast';
import WatchStatusFiltersModal from '@/src/components/WatchStatusFiltersModal';
import { DEFAULT_LIST_IDS } from '@/src/constants/lists';
import { SPACING } from '@/src/constants/theme';
import { useListShareCardAction } from '@/src/hooks/useListShareCard';
import { useAllGenres } from '@/src/hooks/useGenres';
import { useHeaderSearch } from '@/src/hooks/useHeaderSearch';
import { useListDetailMultiSelectActions } from '@/src/hooks/useListDetailMultiSelectActions';
import { InlineUpdatingIndicator } from '@/src/components/ui/InlineUpdatingIndicator';
import { ActiveFiltersBar } from '@/src/components/library/ActiveFiltersBar';
import { useLists, useRemoveFromList, useRestoreListItems } from '@/src/hooks/useLists';
import {
  compareMissingLast,
  compareListItemTitles,
  getItemRuntime,
  getItemUserRating,
} from '@/src/utils/listSort';
import { useListItemRuntimes } from '@/src/hooks/useListItemRuntimes';
import { useRefreshListRatings } from '@/src/hooks/useRefreshListRatings';
import { useUserRatingMap } from '@/src/hooks/useRatings';
import { useMediaGridHandlers } from '@/src/hooks/useMediaGridHandlers';
import { useViewModeToggle } from '@/src/hooks/useViewModeToggle';
import { compareAddedAt } from '@/src/utils/timestamps';
import { ListMediaItem } from '@/src/services/ListService';
import { libraryListStyles } from '@/src/styles/libraryListStyles';
import { screenStyles } from '@/src/styles/screenStyles';
import {
  DEFAULT_WATCH_STATUS_FILTERS,
  filterMediaItems,
  hasActiveFilters,
  WatchStatusFilterState,
} from '@/src/utils/listFilters';
import { createSortAction } from '@/src/utils/listActions';
import { FlashList } from '@shopify/flash-list';
import { useRouter } from 'expo-router';
import {
  DragDropVerticalIcon,
  FavouriteIcon,
  Search01Icon,
  SlidersHorizontalIcon,
} from '@hugeicons/core-free-icons';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

const VIEW_MODE_STORAGE_KEY = 'favoritesViewMode';

export default function FavoritesScreen() {
  const router = useRouter();
  const { data: lists, isLoading, isError, error, refetch } = useLists();
  const removeMutation = useRemoveFromList();
  const restoreListItems = useRestoreListItems();
  const { t } = useTranslation();
  const movieLabel = t('media.movie');
  const tvShowLabel = t('media.tvShow');
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [sortModalVisible, setSortModalVisible] = useState(false);
  // Remembered per list; a list ordered by hand opens in Custom order.
  const listHasManualOrder = useMemo(
    () =>
      hasManualOrder(Object.values(lists?.find((l) => l.id === DEFAULT_LIST_IDS[3])?.items ?? {})),
    [lists]
  );
  const { sortState, setSortState, defaultSortState } = useRememberedListSort(
    DEFAULT_LIST_IDS[3],
    ORDERABLE_LIST_SORT_OPTIONS,
    listHasManualOrder
  );
  const [filterModalVisible, setFilterModalVisible] = useState(false);
  const openFilterModal = useCallback(() => setFilterModalVisible(true), []);
  const [filterState, setFilterState] = useState<WatchStatusFilterState>(
    DEFAULT_WATCH_STATUS_FILTERS
  );
  const mediaGridRef = useRef<MediaGridRef>(null);
  const listRef = useRef<any>(null);
  const listActionsModalRef = useRef<ListActionsModalRef>(null);

  // Fetch genre data for filter modal
  const { data: genreMap = {} } = useAllGenres();

  const {
    handleItemPress,
    handleLongPress,
    handleShowToast,
    addToListModalRef,
    selectedMediaItems,
    selectedListEntries,
    selectedCount,
    isSelectionMode,
    isItemSelected,
    clearSelection,
    toastRef,
  } = useMediaGridHandlers(isLoading);

  const hasActiveSort =
    sortState.option !== defaultSortState.option ||
    sortState.direction !== defaultSortState.direction;

  const hasActiveFilterState = hasActiveFilters(filterState);

  const actionButton = useMemo(
    () => ({
      icon: ListActionsIcon,
      onPress: () => listActionsModalRef.current?.present(),
      showBadge: hasActiveSort || hasActiveFilterState,
    }),
    [hasActiveSort, hasActiveFilterState]
  );

  const favoritesList = useMemo(() => {
    return lists?.find((l) => l.id === DEFAULT_LIST_IDS[3]);
  }, [lists]);

  const { ratings: userRatings, isReady: userRatingsReady } = useUserRatingMap(
    filterState.userRating !== 'any' || sortState.option === 'userRating'
  );
  const {
    runtimes,
    isResolving: isResolvingRuntimes,
    isComplete: runtimesComplete,
    done: runtimesDone,
    total: runtimesTotal,
  } = useListItemRuntimes(
    favoritesList,
    filterState.runtime !== 'any' || sortState.option === 'runtime'
  );
  // Brings recent titles' saved TMDB ratings up to date, at most once a day.
  useRefreshListRatings(favoritesList);

  // Live count for the filter modal; hidden while it would be a guess.
  const getMatchCount = useCallback(
    (draft: WatchStatusFilterState) => {
      const items = favoritesList?.items ? Object.values(favoritesList.items) : [];
      if (draft.userRating !== 'any' && !userRatingsReady) return null;
      if (draft.runtime !== 'any' && !runtimesComplete) return null;
      return filterMediaItems(items, draft, { userRatings, runtimes }).length;
    },
    [favoritesList, userRatingsReady, runtimesComplete, userRatings, runtimes]
  );

  const listItems = useMemo(() => {
    if (!favoritesList?.items) return [];
    const items = Object.values(favoritesList.items);

    // Apply filters first
    const filteredItems = filterMediaItems(items, filterState, { userRatings, runtimes });

    // Then apply sorting
    return [...filteredItems].sort((a, b) => {
      const direction = sortState.direction === 'asc' ? 1 : -1;

      switch (sortState.option) {
        case 'recentlyAdded':
          return compareAddedAt(a, b, direction);
        case 'releaseDate': {
          const dateA = a.release_date || a.first_air_date || '';
          const dateB = b.release_date || b.first_air_date || '';
          return dateA.localeCompare(dateB) * direction;
        }
        case 'rating':
          return ((a.vote_average ?? 0) - (b.vote_average ?? 0)) * direction;
        case 'userRating':
          return compareMissingLast(
            getItemUserRating(a, userRatings),
            getItemUserRating(b, userRatings),
            direction
          );
        case 'runtime':
          return compareMissingLast(
            getItemRuntime(a, runtimes),
            getItemRuntime(b, runtimes),
            direction
          );
        case 'alphabetical':
          return compareListItemTitles(a, b, direction);
        case 'customOrder':
          return compareCustomOrder(a, b) * direction;
        default:
          return 0;
      }
    });
  }, [favoritesList, sortState, filterState, userRatings, runtimes]);

  // Search01Icon functionality
  const {
    searchQuery,
    isSearchActive,
    filteredItems: searchFilteredItems,
    deactivateSearch,
    setSearchQuery,
    searchButton,
  } = useHeaderSearch({
    items: listItems,
    getSearchableText: (item) => item.title || item.name || '',
  });

  // The final items to display (with search applied)
  const displayItems = searchFilteredItems;

  const dismissListActionsModal = useCallback(() => {
    listActionsModalRef.current?.dismiss();
  }, []);

  const removeSelectedItemFromList = useCallback(
    (item: ListItemRef) => removeMutation.mutateAsync({ listId: DEFAULT_LIST_IDS[3], item }),
    [removeMutation]
  );

  const {
    bulkAddMode,
    bulkPrimaryLabel,
    selectionContentBottomPadding,
    handleActionBarHeightChange,
    handleRemoveSelectedItems,
    bulkRemoveProgress,
    isBulkRemoving,
  } = useListDetailMultiSelectActions({
    sourceListId: DEFAULT_LIST_IDS[3],
    sourceListName: favoritesList?.name ?? t('library.favoritesSection'),
    selectedMediaItems,
    selectedCount,
    isSelectionMode,
    isRemoving: removeMutation.isPending,
    clearSelection,
    showToast: handleShowToast,
    removeItemFromSource: removeSelectedItemFromList,
    selectedListEntries,
    restoreItemsToSource: (entries) =>
      restoreListItems(DEFAULT_LIST_IDS[3], entries, favoritesList?.name),
    isSearchActive,
    deactivateSearch,
    dismissListActionsModal,
    insetsBottom: insets.bottom,
  });

  const { viewMode, isLoadingPreference } = useViewModeToggle({
    storageKey: VIEW_MODE_STORAGE_KEY,
    showSortButton: false,
    actionButton: isSelectionMode ? undefined : actionButton,
    searchButton: isSelectionMode ? undefined : searchButton,
    searchState: {
      isActive: isSearchActive,
      query: searchQuery,
      onQueryChange: setSearchQuery,
      onClose: deactivateSearch,
      placeholder: t('library.searchFavoritesPlaceholder'),
    },
  });

  const handleApplySort = (newSortState: SortState) => {
    setSortState(newSortState);
  };

  const shareCardAction = useListShareCardAction(t('library.favoritesSection'), displayItems);

  const listActions = useMemo(
    () => [
      {
        id: 'filter',
        icon: SlidersHorizontalIcon,
        label: t('library.filterItems'),
        onPress: () => setFilterModalVisible(true),
        opensSheet: true,
        showBadge: hasActiveFilterState,
      },
      createSortAction({
        onPress: () => setSortModalVisible(true),
        showBadge: hasActiveSort,
      }),
      {
        id: 'reorder',
        icon: DragDropVerticalIcon,
        label: t('library.reorderList'),
        onPress: () => {
          // Reorder starts from what's on screen if the list was never ordered by hand.
          setReorderBaseline(
            DEFAULT_LIST_IDS[3],
            listItems.map((item) => getListItemKey(item) ?? String(item.id))
          );
          router.push(`/(tabs)/library/reorder-list/${DEFAULT_LIST_IDS[3]}` as any);
        },
        disabled: Object.keys(favoritesList?.items ?? {}).length < 2,
      },
      shareCardAction,
    ],
    [favoritesList, hasActiveFilterState, hasActiveSort, listItems, router, shareCardAction, t]
  );

  // Track if initial mount to avoid scrolling on first render
  const isInitialMount = useRef(true);

  useEffect(() => {
    if (isInitialMount.current) {
      isInitialMount.current = false;
      return;
    }
    // Use setTimeout to allow FlashList to finish re-rendering
    // 200ms delay provides more reliable timing across devices with varying performance
    const timeoutId = setTimeout(() => {
      if (viewMode === 'grid') {
        mediaGridRef.current?.scrollToTop();
      } else {
        listRef.current?.scrollToOffset?.({ offset: 0, animated: true });
      }
    }, 200);
    return () => clearTimeout(timeoutId);
  }, [sortState, filterState]);

  const renderListItem = useCallback(
    ({ item }: { item: ListMediaItem }) => (
      <MediaListCard
        item={item}
        onPress={handleItemPress}
        onLongPress={handleLongPress}
        selectionMode={isSelectionMode}
        isSelected={isItemSelected(item)}
        movieLabel={movieLabel}
        tvShowLabel={tvShowLabel}
      />
    ),
    [handleItemPress, handleLongPress, isItemSelected, isSelectionMode, movieLabel, tvShowLabel]
  );

  const keyExtractor = useCallback((item: ListMediaItem) => getListItemUiKey(item), []);

  if (isLoading || isLoadingPreference) {
    return <FullScreenLoading />;
  }

  if (isError) {
    return (
      <SafeAreaView style={screenStyles.container} edges={['bottom']}>
        <View style={libraryListStyles.divider} />
        <QueryErrorState
          title={t('library.favoritesSection')}
          error={error}
          onRetry={() => {
            void refetch();
          }}
        />
      </SafeAreaView>
    );
  }

  if (listItems.length === 0 && !hasActiveFilterState) {
    return (
      <SafeAreaView style={screenStyles.container} edges={['bottom']}>
        <View style={libraryListStyles.divider} />
        <EmptyState
          icon={FavouriteIcon}
          title={t('library.emptyFavorites')}
          description={t('library.emptyFavoritesHint')}
          actionLabel={t('library.browseContent')}
          onAction={() => router.push('/(tabs)/discover' as any)}
        />
      </SafeAreaView>
    );
  }

  return (
    <>
      <SafeAreaView style={screenStyles.container} edges={['bottom']}>
        <View style={libraryListStyles.divider} />
        {isResolvingRuntimes && (
          <InlineUpdatingIndicator
            message={t('filters.lookingUpRuntimes', { done: runtimesDone, total: runtimesTotal })}
            testID="runtime-lookup-indicator"
          />
        )}
        <ActiveFiltersBar
          filters={filterState}
          onFiltersChange={setFilterState}
          sortState={sortState}
          defaultSortState={defaultSortState}
          onSortChange={setSortState}
          genreMap={genreMap}
          onEditSort={() => setSortModalVisible(true)}
          onOpenFilters={openFilterModal}
        />
        <View style={styles.content}>
          {viewMode === 'grid' ? (
            <MediaGrid
              key="grid"
              ref={mediaGridRef}
              items={displayItems}
              isLoading={isLoading}
              emptyState={
                searchQuery
                  ? {
                      icon: Search01Icon,
                      title: t('common.noResults'),
                      description: t('search.adjustSearch'),
                    }
                  : hasActiveFilterState
                    ? {
                        icon: SlidersHorizontalIcon,
                        title: t('discover.noResultsWithFilters'),
                        description: t('discover.adjustFilters'),
                        actionLabel: t('common.reset'),
                        onAction: () => setFilterState(DEFAULT_WATCH_STATUS_FILTERS),
                      }
                    : {
                        icon: FavouriteIcon,
                        title: t('library.emptyFavorites'),
                        description: t('library.emptyFavoritesHint'),
                        actionLabel: t('library.browseContent'),
                        onAction: () => router.push('/(tabs)/discover' as any),
                      }
              }
              onItemPress={handleItemPress}
              onItemLongPress={handleLongPress}
              selectionMode={isSelectionMode}
              isItemSelected={isItemSelected}
              contentBottomPadding={selectionContentBottomPadding}
            />
          ) : (
            <FlashList
              key="list"
              ref={listRef}
              data={displayItems}
              renderItem={renderListItem}
              keyExtractor={keyExtractor}
              contentContainerStyle={[
                libraryListStyles.listContent,
                selectionContentBottomPadding > 0 && {
                  paddingBottom: selectionContentBottomPadding,
                },
              ]}
              showsVerticalScrollIndicator={false}
              extraData={selectedMediaItems}
              ListEmptyComponent={
                searchQuery ? (
                  <SearchEmptyState height={windowHeight - insets.top - insets.bottom - 150} />
                ) : hasActiveFilterState ? (
                  <View style={{ height: windowHeight - insets.top - insets.bottom - 150 }}>
                    <EmptyState
                      icon={SlidersHorizontalIcon}
                      title={t('discover.noResultsWithFilters')}
                      description={t('discover.adjustFilters')}
                      actionLabel={t('common.reset')}
                      onAction={() => setFilterState(DEFAULT_WATCH_STATUS_FILTERS)}
                    />
                  </View>
                ) : null
              }
            />
          )}
        </View>
      </SafeAreaView>

      {selectedCount > 0 && (
        <AddToListModal
          ref={addToListModalRef}
          mediaItems={selectedMediaItems}
          sourceListId={DEFAULT_LIST_IDS[3]}
          bulkAddMode={bulkAddMode}
          onShowToast={handleShowToast}
          onComplete={clearSelection}
        />
      )}

      <LibrarySortModal
        visible={sortModalVisible}
        setVisible={setSortModalVisible}
        sortState={sortState}
        onApplySort={handleApplySort}
        allowedOptions={ORDERABLE_LIST_SORT_OPTIONS}
        showUserRatingOption
      />

      <WatchStatusFiltersModal
        visible={filterModalVisible}
        onClose={() => setFilterModalVisible(false)}
        filters={filterState}
        onApplyFilters={(newFilters) => {
          setFilterState(newFilters);
          setFilterModalVisible(false);
        }}
        genreMap={genreMap}
        showListFilters
        getMatchCount={getMatchCount}
      />

      <Toast ref={toastRef} />
      <ListActionsModal ref={listActionsModalRef} actions={listActions} />

      <BulkRemoveProgressModal
        visible={isBulkRemoving}
        current={bulkRemoveProgress?.processed ?? 0}
        total={bulkRemoveProgress?.total ?? 0}
      />

      {isSelectionMode && (
        <MultiSelectActionBar
          selectedCount={selectedCount}
          onCancel={clearSelection}
          onRemoveItems={handleRemoveSelectedItems}
          bulkPrimaryLabel={bulkPrimaryLabel}
          onHeightChange={handleActionBarHeightChange}
          onAddToList={() => addToListModalRef.current?.present()}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  content: {
    flex: 1,
    paddingTop: SPACING.m,
  },
});
