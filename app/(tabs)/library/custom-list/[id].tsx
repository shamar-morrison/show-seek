import AddToListModal from '@/src/components/AddToListModal';
import { getListItemKey, getListItemUiKey, type ListItemRef } from '@/src/utils/listItemKeys';
import { getListItemRoute } from '@/src/utils/listItemRoutes';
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
import RenameListModal, { RenameListModalRef } from '@/src/components/RenameListModal';
import ShuffleModal from '@/src/components/ShuffleModal';
import { FullScreenLoading } from '@/src/components/ui/FullScreenLoading';
import Toast from '@/src/components/ui/Toast';
import WatchStatusFiltersModal from '@/src/components/WatchStatusFiltersModal';
import { COLORS, SPACING } from '@/src/constants/theme';
import { useListShareCardAction } from '@/src/hooks/useListShareCard';
import { useAllGenres } from '@/src/hooks/useGenres';
import { useHeaderSearch } from '@/src/hooks/useHeaderSearch';
import { useListDetailMultiSelectActions } from '@/src/hooks/useListDetailMultiSelectActions';
import { InlineUpdatingIndicator } from '@/src/components/ui/InlineUpdatingIndicator';
import { ActiveFiltersBar } from '@/src/components/library/ActiveFiltersBar';
import {
  useDeleteList,
  useLists,
  useRemoveFromList,
  useRestoreListItems,
} from '@/src/hooks/useLists';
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
import * as Haptics from 'expo-haptics';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import {
  Bookmark02Icon,
  Delete02Icon,
  DragDropVerticalIcon,
  PencilEdit01Icon,
  Search01Icon,
  ShuffleIcon,
  SlidersHorizontalIcon,
} from '@hugeicons/core-free-icons';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** Height reserved for header/footer chrome in empty state calculations */
const HEADER_FOOTER_CHROME_HEIGHT = 150;

export default function CustomListDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: lists, isLoading, isFetching, isError, error, refetch } = useLists();
  const deleteMutation = useDeleteList();
  const removeMutation = useRemoveFromList();
  const restoreListItems = useRestoreListItems();
  const { t } = useTranslation();
  const movieLabel = t('media.movie');
  const tvShowLabel = t('media.tvShow');
  const [sortModalVisible, setSortModalVisible] = useState(false);
  // Remembered per list; a list ordered by hand opens in Custom order.
  const listHasManualOrder = useMemo(
    () => hasManualOrder(Object.values(lists?.find((l) => l.id === id)?.items ?? {})),
    [lists, id]
  );
  const { sortState, setSortState, defaultSortState } = useRememberedListSort(
    id,
    ORDERABLE_LIST_SORT_OPTIONS,
    listHasManualOrder
  );
  const [filterModalVisible, setFilterModalVisible] = useState(false);
  const openFilterModal = useCallback(() => setFilterModalVisible(true), []);
  const [filterState, setFilterState] = useState<WatchStatusFilterState>(
    DEFAULT_WATCH_STATUS_FILTERS
  );
  const [shuffleModalVisible, setShuffleModalVisible] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const renameModalRef = useRef<RenameListModalRef>(null);
  const mediaGridRef = useRef<MediaGridRef>(null);
  const listRef = useRef<React.ComponentRef<typeof FlashList<ListMediaItem>>>(null);
  const listActionsModalRef = useRef<ListActionsModalRef>(null);
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();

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
  const list = useMemo(() => {
    return lists?.find((l) => l.id === id);
  }, [lists, id]);

  const { ratings: userRatings, isReady: userRatingsReady } = useUserRatingMap(
    filterState.userRating !== 'any' || sortState.option === 'userRating'
  );
  const {
    runtimes,
    isResolving: isResolvingRuntimes,
    isComplete: runtimesComplete,
    done: runtimesDone,
    total: runtimesTotal,
  } = useListItemRuntimes(list, filterState.runtime !== 'any' || sortState.option === 'runtime');
  // Brings recent titles' saved TMDB ratings up to date, at most once a day.
  useRefreshListRatings(list);

  // Live count for the filter modal; hidden while it would be a guess.
  const getMatchCount = useCallback(
    (draft: WatchStatusFilterState) => {
      const items = list?.items ? Object.values(list.items) : [];
      if (draft.userRating !== 'any' && !userRatingsReady) return null;
      if (draft.runtime !== 'any' && !runtimesComplete) return null;
      return filterMediaItems(items, draft, { userRatings, runtimes }).length;
    },
    [list, userRatingsReady, runtimesComplete, userRatings, runtimes]
  );

  const handleRenameList = useCallback(() => {
    if (!list) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    renameModalRef.current?.present({
      listId: id!,
      currentName: list.name,
      currentDescription: list.description ?? '',
    });
  }, [list, id]);

  const listItems = useMemo(() => {
    if (!list?.items) return [];
    const items = Object.values(list.items);

    // Apply filters first
    const filteredItems = filterMediaItems(items, filterState, { userRatings, runtimes });

    // Then apply sorting
    const sortedItems = [...filteredItems].sort((a, b) => {
      const direction = sortState.direction === 'asc' ? 1 : -1;

      switch (sortState.option) {
        case 'recentlyAdded':
          // Ascending: oldest first
          return compareAddedAt(a, b, direction);
        case 'releaseDate': {
          // Movies use release_date, TV shows use first_air_date
          const dateA = a.release_date || a.first_air_date || '';
          const dateB = b.release_date || b.first_air_date || '';
          // Ascending: earliest date first
          return dateA.localeCompare(dateB) * direction;
        }
        case 'rating':
          // Ascending: lowest rating first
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

    return sortedItems;
  }, [list, sortState, filterState, userRatings, runtimes]);

  const handleApplySort = (newSortState: SortState) => {
    setSortState(newSortState);
  };

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refetch();
    } finally {
      setRefreshing(false);
    }
  }, [refetch]);

  const handleDeleteList = useCallback(() => {
    if (!list || !id || deleteMutation.isPending) return;

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    Alert.alert(
      t('library.deleteList'),
      `${t('library.confirmDeleteList', { name: list.name })}\n${t('library.deleteListWarning')}`,
      [
        {
          text: t('common.cancel'),
          style: 'cancel',
        },
        {
          text: t('common.delete'),
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteMutation.mutateAsync(id);
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              // Navigation is handled by useEffect when list is no longer found
            } catch (error) {
              console.error('Failed to delete list:', error);
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
              Alert.alert(
                t('common.error'),
                error instanceof Error ? error.message : t('errors.deleteFailed')
              );
            }
          },
        },
      ]
    );
  }, [list, id, deleteMutation, t]);

  const hasActiveSort =
    sortState.option !== defaultSortState.option ||
    sortState.direction !== defaultSortState.direction;

  const hasActiveFilterState = hasActiveFilters(filterState);

  // Search01Icon functionality
  const {
    searchQuery,
    isSearchActive,
    filteredItems: displayItems,
    deactivateSearch,
    setSearchQuery,
    searchButton,
  } = useHeaderSearch({
    items: listItems,
    getSearchableText: (item) => item.title || item.name || '',
  });

  const actionButton = useMemo(
    () => ({
      icon: ListActionsIcon,
      onPress: () => {
        listActionsModalRef.current?.present();
      },
      showBadge: hasActiveSort || hasActiveFilterState,
    }),
    [hasActiveSort, hasActiveFilterState]
  );

  const dismissListActionsModal = useCallback(() => {
    listActionsModalRef.current?.dismiss();
  }, []);

  const removeSelectedItemFromList = useCallback(
    (item: ListItemRef) => removeMutation.mutateAsync({ listId: id, item }),
    [id, removeMutation]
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
    sourceListId: id,
    sourceListName: list?.name ?? id ?? '',
    selectedMediaItems,
    selectedCount,
    isSelectionMode,
    isRemoving: removeMutation.isPending,
    clearSelection,
    showToast: handleShowToast,
    removeItemFromSource: removeSelectedItemFromList,
    selectedListEntries,
    restoreItemsToSource: (entries) => restoreListItems(id!, entries, list?.name),
    isSearchActive,
    deactivateSearch,
    dismissListActionsModal,
    insetsBottom: insets.bottom,
  });

  const { viewMode, isLoadingPreference } = useViewModeToggle({
    storageKey: `@custom_list_view_mode_${id}`,
    showSortButton: false,
    actionButton: isSelectionMode ? undefined : actionButton,
    searchButton: isSelectionMode ? undefined : searchButton,
    searchState: {
      isActive: isSearchActive,
      query: searchQuery,
      onQueryChange: setSearchQuery,
      onClose: deactivateSearch,
      placeholder: t('library.searchListPlaceholder'),
    },
  });

  const canShuffle = displayItems.length >= 2;

  const handleShuffleSelect = useCallback(
    (item: import('@/src/services/ListService').ListMediaItem) => {
      setShuffleModalVisible(false);
      // Small delay to let modal close, then navigate
      setTimeout(() => {
        router.push(getListItemRoute('/(tabs)/library', item) as any);
      }, 300);
    },
    [router]
  );

  const shareCardAction = useListShareCardAction(list?.name ?? '', displayItems);

  const listActions = useMemo(
    () => [
      {
        id: 'shuffle',
        icon: ShuffleIcon,
        label: t('library.shufflePick'),
        onPress: () => setShuffleModalVisible(true),
        disabled: !canShuffle,
      },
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
            id,
            listItems.map((item) => getListItemKey(item) ?? String(item.id))
          );
          router.push(`/(tabs)/library/reorder-list/${id}` as any);
        },
        disabled: Object.keys(list?.items ?? {}).length < 2,
      },
      shareCardAction,
      {
        id: 'rename',
        icon: PencilEdit01Icon,
        label: t('library.renameList'),
        onPress: handleRenameList,
      },
      {
        id: 'delete',
        icon: Delete02Icon,
        label: t('library.deleteList'),
        onPress: handleDeleteList,
        color: COLORS.error,
      },
    ],
    [
      canShuffle,
      hasActiveFilterState,
      hasActiveSort,
      handleRenameList,
      handleDeleteList,
      id,
      list,
      listItems,
      router,
      shareCardAction,
      t,
    ]
  );

  const filterEmptyState = useMemo(
    () => ({
      icon: SlidersHorizontalIcon,
      title: t('discover.noResultsWithFilters'),
      description: t('discover.adjustFilters'),
      actionLabel: t('common.reset'),
      onAction: () => setFilterState(DEFAULT_WATCH_STATUS_FILTERS),
    }),
    [t]
  );

  const defaultEmptyState = useMemo(
    () => ({
      icon: Bookmark02Icon,
      title: t('library.emptyList'),
      description: t('library.emptyListHint'),
      actionLabel: t('library.browseContent'),
      onAction: () => router.push('/(tabs)/discover' as any),
    }),
    [router, t]
  );

  // Navigate back if list is deleted
  useEffect(() => {
    if (!isLoading && !isFetching && !isError && !list) {
      router.replace('/(tabs)/library/custom-lists');
    }
  }, [isError, isFetching, isLoading, list, router]);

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
    [handleItemPress, handleLongPress, isItemSelected, isSelectionMode]
  );

  const keyExtractor = useCallback((item: ListMediaItem) => getListItemUiKey(item), []);

  if (isLoading || isLoadingPreference) {
    return <FullScreenLoading />;
  }

  if (isError) {
    return (
      <View style={screenStyles.container}>
        <Stack.Screen options={{ title: list?.name ?? '' }} />
        <View style={libraryListStyles.divider} />
        <QueryErrorState
          title={t('library.customLists')}
          error={error}
          onRetry={() => {
            void refetch();
          }}
        />
      </View>
    );
  }

  if (!list) {
    return null;
  }

  return (
    <>
      <Stack.Screen
        options={{
          title: list.name,
        }}
      />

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

      <View style={[screenStyles.container, styles.container]}>
        {!!list.description?.trim() && (
          <View style={styles.detailHeader}>
            <Text style={styles.detailDescription}>{list.description.trim()}</Text>
          </View>
        )}
        {viewMode === 'grid' ? (
          <MediaGrid
            key="grid"
            ref={mediaGridRef}
            items={displayItems}
            isLoading={isLoading}
            refreshing={refreshing}
            onRefresh={handleRefresh}
            emptyState={
              searchQuery
                ? {
                    icon: Search01Icon,
                    title: t('common.noResults'),
                    description: t('search.adjustSearch'),
                  }
                : hasActiveFilterState
                  ? filterEmptyState
                  : defaultEmptyState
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
              styles.listContent,
              selectionContentBottomPadding > 0 && { paddingBottom: selectionContentBottomPadding },
            ]}
            showsVerticalScrollIndicator={false}
            extraData={selectedMediaItems}
            refreshing={refreshing}
            onRefresh={handleRefresh}
            ListEmptyComponent={
              <View
                style={{
                  height: windowHeight - insets.top - insets.bottom - HEADER_FOOTER_CHROME_HEIGHT,
                }}
              >
                {searchQuery ? (
                  <SearchEmptyState />
                ) : (
                  <EmptyState {...(hasActiveFilterState ? filterEmptyState : defaultEmptyState)} />
                )}
              </View>
            }
          />
        )}
      </View>

      {selectedCount > 0 && (
        <AddToListModal
          ref={addToListModalRef}
          mediaItems={selectedMediaItems}
          sourceListId={id}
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
      <RenameListModal ref={renameModalRef} />
      <ListActionsModal ref={listActionsModalRef} actions={listActions} />

      <ShuffleModal
        visible={shuffleModalVisible}
        items={displayItems}
        onClose={() => setShuffleModalVisible(false)}
        onViewDetails={handleShuffleSelect}
      />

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
  container: {
    paddingTop: SPACING.m,
  },
  detailHeader: {
    paddingHorizontal: SPACING.l,
    paddingBottom: SPACING.m,
  },
  detailDescription: {
    fontSize: 14,
    color: COLORS.textSecondary,
  },
  listContent: {
    paddingTop: 0,
  },
});
