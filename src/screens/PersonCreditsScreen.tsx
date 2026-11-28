import {
  getImageUrl,
  Movie,
  MovieCrewCredit,
  TMDB_IMAGE_SIZES,
  tmdbApi,
  TVCrewCredit,
  TVShow,
} from '@/src/api/tmdb';
import AddToListModal, { AddToListModalRef } from '@/src/components/AddToListModal';
import Toast, { ToastAction, ToastRef } from '@/src/components/ui/Toast';
import { LibrarySortModal } from '@/src/components/library/LibrarySortModal';
import { MediaListCard } from '@/src/components/library/MediaListCard';
import ListActionsModal, {
  ListActionsIcon,
  ListActionsModalRef,
} from '@/src/components/ListActionsModal';
import { SortState } from '@/src/components/MediaSortModal';
import AppErrorState from '@/src/components/ui/AppErrorState';
import { FullScreenLoading } from '@/src/components/ui/FullScreenLoading';
import { HeaderIconButton } from '@/src/components/ui/HeaderIconButton';
import { ListMembershipBadge } from '@/src/components/ui/ListMembershipBadge';
import { MediaImage } from '@/src/components/ui/MediaImage';
import WatchStatusFiltersModal from '@/src/components/WatchStatusFiltersModal';
import {
  ACTIVE_OPACITY,
  BORDER_RADIUS,
  COLORS,
  FONT_FAMILY,
  FONT_SIZE,
  SPACING,
} from '@/src/constants/theme';
import { useAccentColor } from '@/src/context/AccentColorProvider';
import { useAccountRequired } from '@/src/hooks/useAccountRequired';
import { useCurrentTab } from '@/src/context/TabContext';
import { useAllGenres } from '@/src/hooks/useGenres';
import { useListMembership } from '@/src/hooks/useListMembership';
import { useLongPressPressGuard } from '@/src/hooks/useLongPressPressGuard';
import { usePosterOverrides } from '@/src/hooks/usePosterOverrides';
import { usePreferences } from '@/src/hooks/usePreferences';
import { useViewModeToggle } from '@/src/hooks/useViewModeToggle';
import { ListMediaItem } from '@/src/services/ListService';
import { mediaMetaStyles } from '@/src/styles/mediaMetaStyles';
import { useIconBadgeStyles } from '@/src/styles/iconBadgeStyles';
import { screenStyles } from '@/src/styles/screenStyles';
import { getThreeColumnGridMetrics, GRID_COLUMN_COUNT } from '@/src/utils/gridLayout';
import { createSortAction } from '@/src/utils/listActions';
import {
  DEFAULT_WATCH_STATUS_FILTERS,
  filterMediaItems,
  hasActiveFilters,
  WatchStatusFilterState,
} from '@/src/utils/listFilters';
import { getDisplayMediaTitle } from '@/src/utils/mediaTitle';
import {
  partitionMoviePersonCredits,
  partitionTVPersonCredits,
  type PersonMovieCreditsResponse,
  type PersonTVCreditsResponse,
} from '@/src/utils/personCredits';
import { getSortableTitle } from '@/src/utils/sortUtils';
import { FlashList } from '@shopify/flash-list';
import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { AppIcon } from '@/src/components/ui/AppIcon';
import {
  ArrowLeft01Icon,
  Film01Icon,
  GridIcon,
  Menu01Icon,
  SlidersHorizontalIcon,
  StarIcon,
  Tv01Icon,
} from '@hugeicons/core-free-icons';
import React, { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';

const DEFAULT_CREDITS_SORT: SortState = {
  option: 'rating',
  direction: 'desc',
};

interface CreditItem extends ListMediaItem {
  character?: string;
  job?: string;
  popularity?: number;
}

interface GridCreditCardProps {
  item: CreditItem;
  itemWidth: number;
  itemHorizontalMargin: number;
  listIds: string[];
  onPress: (item: CreditItem) => void;
  onLongPress: (item: CreditItem) => void;
}

const GridCreditCard = React.memo<GridCreditCardProps>(
  ({ item, itemWidth, itemHorizontalMargin, listIds, onPress, onLongPress }) => {
    const handlePress = useCallback(() => {
      onPress(item);
    }, [item, onPress]);

    const handleLongPress = useCallback(() => {
      onLongPress(item);
    }, [item, onLongPress]);

    const {
      handlePress: handleCardPress,
      handleLongPress: handleCardLongPress,
      handlePressOut,
    } = useLongPressPressGuard({
      onPress: handlePress,
      onLongPress: handleLongPress,
    });

    const year = item.release_date ? new Date(item.release_date).getFullYear() : null;

    return (
      <Pressable
        style={({ pressed }) => [
          styles.gridCard,
          { width: itemWidth, marginHorizontal: itemHorizontalMargin },
          pressed && styles.cardPressed,
        ]}
        onPress={handleCardPress}
        onLongPress={handleCardLongPress}
        onPressOut={handlePressOut}
      >
        <View style={styles.gridPosterContainer}>
          <MediaImage
            source={{ uri: getImageUrl(item.poster_path, TMDB_IMAGE_SIZES.poster.medium) }}
            style={[styles.gridPoster, { width: itemWidth, height: itemWidth * 1.5 }]}
            contentFit="cover"
          />
          {listIds.length > 0 && <ListMembershipBadge listIds={listIds} />}
        </View>
        <View style={styles.gridInfo}>
          <Text style={styles.gridTitle} numberOfLines={1}>
            {item.title}
          </Text>
          {item.release_date && (
            <View style={mediaMetaStyles.yearRatingContainer}>
              <Text style={mediaMetaStyles.year}>{year}</Text>
              {item.vote_average > 0 && (
                <>
                  <Text style={mediaMetaStyles.separator}> • </Text>
                  <AppIcon icon={StarIcon} size={10} fill={COLORS.warning} color={COLORS.warning} />
                  <Text style={mediaMetaStyles.rating}>{item.vote_average.toFixed(1)}</Text>
                </>
              )}
            </View>
          )}
        </View>
      </Pressable>
    );
  }
);

GridCreditCard.displayName = 'GridCreditCard';

export default function PersonCreditsScreen() {
  const router = useRouter();
  const navigation = useNavigation();
  const { width: windowWidth } = useWindowDimensions();
  const currentTab = useCurrentTab();
  const { t } = useTranslation();
  const { accentColor } = useAccentColor();
  const { preferences } = usePreferences();
  const requireAccount = useAccountRequired();
  const { resolvePosterPath } = usePosterOverrides();
  const { getListsForMedia, showIndicators } = useListMembership();
  const movieLabel = t('media.movie');
  const tvShowLabel = t('media.tvShow');
  const { id, name, mediaType, creditType } = useLocalSearchParams<{
    id: string;
    name: string;
    mediaType: 'movie' | 'tv';
    creditType: 'cast' | 'crew';
  }>();

  const personId = Number(id);
  const isTVCredits = mediaType === 'tv';
  const isCrewCredits = creditType === 'crew';
  const sectionTitle = isCrewCredits
    ? isTVCredits
      ? t('person.directedWrittenTV')
      : t('person.directedWrittenMovies')
    : isTVCredits
      ? t('person.actingTV')
      : t('person.actingMovies');
  // The screen draws its own header (like Cast & Crew) so the person's name and the section
  // ("Acting (TV shows)" and so on) get a line each instead of being cut off on one line.
  // Hidden synchronously before first paint so the native header never flashes.
  useLayoutEffect(() => {
    navigation.setOptions({ headerShown: false });
  }, [navigation]);

  // Sort and filter state
  const [sortModalVisible, setSortModalVisible] = useState(false);
  const [sortState, setSortState] = useState<SortState>(DEFAULT_CREDITS_SORT);
  const [filterModalVisible, setFilterModalVisible] = useState(false);
  const [filterState, setFilterState] = useState<WatchStatusFilterState>(
    DEFAULT_WATCH_STATUS_FILTERS
  );
  const listActionsModalRef = useRef<ListActionsModalRef>(null);
  const addToListModalRef = useRef<AddToListModalRef>(null);
  const toastRef = useRef<ToastRef>(null);
  const handleShowToast = useCallback((message: string, action?: ToastAction) => {
    toastRef.current?.show(message, { action });
  }, []);
  const [selectedMediaItem, setSelectedMediaItem] = useState<Omit<ListMediaItem, 'addedAt'> | null>(
    null
  );

  const { data: genreMap = {} } = useAllGenres();
  const { itemWidth, itemHorizontalMargin, listPaddingHorizontal } =
    getThreeColumnGridMetrics(windowWidth);

  const hasActiveSort =
    sortState.option !== DEFAULT_CREDITS_SORT.option ||
    sortState.direction !== DEFAULT_CREDITS_SORT.direction;
  const hasActiveFilterState = hasActiveFilters(filterState);

  const { viewMode, isLoadingPreference, toggleViewMode } = useViewModeToggle({
    storageKey: `person-credits-view-${mediaType}`,
    showSortButton: false,
    manageHeader: false,
  });
  const iconBadgeStyles = useIconBadgeStyles();

  type MovieCastCredit = Movie & { character?: string };
  type TVCastCredit = TVShow & { character?: string };
  type CastCredit = MovieCastCredit | TVCastCredit;
  type CrewCredit = MovieCrewCredit | TVCrewCredit;
  type RawCredit = CastCredit | CrewCredit;

  type CreditsResponse = PersonMovieCreditsResponse | PersonTVCreditsResponse;

  const creditsQuery = useQuery<CreditsResponse>({
    queryKey: ['person', personId, `${mediaType}-credits`],
    queryFn: async () => {
      if (isTVCredits) {
        return tmdbApi.getPersonTVCredits(personId);
      }
      return tmdbApi.getPersonMovieCredits(personId);
    },
    enabled: !!personId,
  });

  const credits: CreditItem[] = useMemo(() => {
    if (!creditsQuery.data) return [];

    const partitionedCredits = isTVCredits
      ? partitionTVPersonCredits(creditsQuery.data as PersonTVCreditsResponse)
      : partitionMoviePersonCredits(creditsQuery.data as PersonMovieCreditsResponse);
    const rawCredits: RawCredit[] = isCrewCredits
      ? (partitionedCredits.directedWritten as CrewCredit[])
      : (partitionedCredits.acting as CastCredit[]);

    const items: CreditItem[] = rawCredits.map(
      (credit): CreditItem => ({
        id: credit.id,
        title: getDisplayMediaTitle(credit, !!preferences?.showOriginalTitles),
        name: 'name' in credit ? credit.name : undefined,
        poster_path: resolvePosterPath(mediaType, credit.id, credit.poster_path),
        media_type: mediaType as 'movie' | 'tv',
        vote_average: credit.vote_average || 0,
        release_date: 'first_air_date' in credit ? credit.first_air_date : credit.release_date,
        first_air_date: 'first_air_date' in credit ? credit.first_air_date : undefined,
        addedAt: 0,
        genre_ids: credit.genre_ids,
        character: 'character' in credit ? credit.character : undefined,
        job: 'job' in credit ? credit.job : undefined,
        popularity: credit.popularity,
      })
    );

    const filteredItems = filterMediaItems(items, filterState) as CreditItem[];

    return [...filteredItems].sort((a, b) => {
      const direction = sortState.direction === 'asc' ? 1 : -1;

      switch (sortState.option) {
        case 'releaseDate': {
          const dateA = a.release_date || '';
          const dateB = b.release_date || '';
          return dateA.localeCompare(dateB) * direction;
        }
        case 'rating':
          return ((a.vote_average ?? 0) - (b.vote_average ?? 0)) * direction;
        case 'alphabetical': {
          const titleA = getSortableTitle(a.title || '');
          const titleB = getSortableTitle(b.title || '');
          return titleA.localeCompare(titleB) * direction;
        }
        case 'popularity':
          return ((a.popularity ?? 0) - (b.popularity ?? 0)) * direction;
        default:
          return ((a.vote_average ?? 0) - (b.vote_average ?? 0)) * direction;
      }
    });
  }, [
    creditsQuery.data,
    isCrewCredits,
    isTVCredits,
    mediaType,
    filterState,
    sortState,
    resolvePosterPath,
    preferences?.showOriginalTitles,
  ]);

  const handleItemPress = useCallback(
    (item: CreditItem) => {
      const path = item.media_type === 'movie' ? `/movie/${item.id}` : `/tv/${item.id}`;
      if (currentTab) {
        router.push(`/(tabs)/${currentTab}${path}` as any);
      } else {
        router.push(path as any);
      }
    },
    [currentTab, router]
  );

  const handleItemLongPress = useCallback(
    (item: CreditItem) => {
      if (requireAccount()) {
        return;
      }

      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      setSelectedMediaItem({
        id: item.id,
        media_type: item.media_type,
        title: item.title,
        name: item.name,
        poster_path: item.poster_path,
        vote_average: item.vote_average,
        release_date: item.release_date,
        first_air_date: item.first_air_date,
        genre_ids: item.genre_ids,
      });
    },
    [requireAccount]
  );

  React.useEffect(() => {
    if (selectedMediaItem) {
      void addToListModalRef.current?.present();
    }
  }, [selectedMediaItem]);

  const listActions = useMemo(
    () => [
      {
        id: 'filter',
        icon: SlidersHorizontalIcon,
        label: 'Filter Items',
        onPress: () => setFilterModalVisible(true),
        opensSheet: true,
        showBadge: hasActiveFilterState,
      },
      createSortAction({
        onPress: () => setSortModalVisible(true),
        showBadge: hasActiveSort,
      }),
    ],
    [hasActiveFilterState, hasActiveSort]
  );

  const renderGridItem = useCallback(
    ({ item }: { item: CreditItem }) => {
      const listIds = showIndicators ? getListsForMedia(item.id, item.media_type) : [];

      return (
        <GridCreditCard
          item={item}
          itemWidth={itemWidth}
          itemHorizontalMargin={itemHorizontalMargin}
          listIds={listIds}
          onPress={handleItemPress}
          onLongPress={handleItemLongPress}
        />
      );
    },
    [
      getListsForMedia,
      handleItemLongPress,
      handleItemPress,
      itemHorizontalMargin,
      itemWidth,
      showIndicators,
    ]
  );

  const renderListItem = useCallback(
    ({ item }: { item: CreditItem }) => (
      <MediaListCard
        item={item}
        onPress={handleItemPress}
        onLongPress={handleItemLongPress}
        subtitle={item.character || item.job}
        hideMediaType
        listIds={showIndicators ? getListsForMedia(item.id, item.media_type) : []}
        movieLabel={movieLabel}
        tvShowLabel={tvShowLabel}
      />
    ),
    [
      getListsForMedia,
      handleItemLongPress,
      handleItemPress,
      movieLabel,
      showIndicators,
      tvShowLabel,
    ]
  );

  const header = (
    <View style={styles.header}>
      <TouchableOpacity
        style={styles.headerButton}
        onPress={() => router.back()}
        activeOpacity={ACTIVE_OPACITY}
        accessibilityRole="button"
        accessibilityLabel={t('common.goBack')}
        testID="person-credits-back"
      >
        <AppIcon icon={ArrowLeft01Icon} size={24} color={COLORS.text} />
      </TouchableOpacity>
      <View style={styles.headerTitleContainer}>
        <Text style={styles.headerTitle} numberOfLines={1} testID="person-credits-title">
          {name || sectionTitle}
        </Text>
        {name ? (
          <Text style={styles.headerSubtitle} numberOfLines={1} testID="person-credits-subtitle">
            {sectionTitle}
          </Text>
        ) : null}
      </View>
      <HeaderIconButton onPress={toggleViewMode} testID="person-credits-view-toggle">
        <AppIcon icon={viewMode === 'grid' ? Menu01Icon : GridIcon} size={24} color={COLORS.text} />
      </HeaderIconButton>
      <HeaderIconButton
        onPress={() => listActionsModalRef.current?.present()}
        testID="person-credits-actions"
      >
        <View style={iconBadgeStyles.wrapper}>
          <AppIcon icon={ListActionsIcon} size={22} color={COLORS.text} />
          {(hasActiveSort || hasActiveFilterState) && <View style={iconBadgeStyles.badge} />}
        </View>
      </HeaderIconButton>
    </View>
  );

  if (creditsQuery.isLoading || isLoadingPreference) {
    // Keep the header (and its back button) while loading, as the native header did.
    return (
      <SafeAreaView style={screenStyles.container} edges={['top', 'bottom']}>
        {header}
        <FullScreenLoading />
      </SafeAreaView>
    );
  }

  if (creditsQuery.isError) {
    return (
      <AppErrorState
        error={creditsQuery.error}
        message={t('credits.failedToLoad')}
        onRetry={() => {
          void creditsQuery.refetch();
        }}
        onSecondaryAction={() => router.back()}
        secondaryActionLabel={t('common.goBack')}
        accentColor={accentColor}
      />
    );
  }

  return (
    <>
      <SafeAreaView style={screenStyles.container} edges={['top', 'bottom']}>
        {header}

        {credits.length === 0 ? (
          <View style={styles.emptyContainer}>
            {isTVCredits ? (
              <AppIcon icon={Tv01Icon} size={48} color={COLORS.textSecondary} />
            ) : (
              <AppIcon icon={Film01Icon} size={48} color={COLORS.textSecondary} />
            )}
            <Text style={styles.emptyTitle}>
              {hasActiveFilterState
                ? t('discover.noResultsWithFilters')
                : t('personCredits.noCreditsTitle')}
            </Text>
            <Text style={styles.emptyDescription}>
              {hasActiveFilterState
                ? t('discover.adjustFilters')
                : isTVCredits
                  ? t('personCredits.noTVCreditsDescription')
                  : t('personCredits.noMovieCreditsDescription')}
            </Text>
            {hasActiveFilterState && (
              <TouchableOpacity
                style={[styles.clearFiltersButton, { backgroundColor: accentColor }]}
                onPress={() => setFilterState(DEFAULT_WATCH_STATUS_FILTERS)}
                activeOpacity={ACTIVE_OPACITY}
              >
                <Text style={styles.clearFiltersText}>{t('common.clearFilters')}</Text>
              </TouchableOpacity>
            )}
          </View>
        ) : (
          <FlashList
            data={credits}
            renderItem={viewMode === 'grid' ? renderGridItem : renderListItem}
            keyExtractor={(item) => `${item.id}-${item.media_type}`}
            numColumns={viewMode === 'grid' ? GRID_COLUMN_COUNT : 1}
            key={viewMode}
            drawDistance={400}
            contentContainerStyle={
              viewMode === 'grid'
                ? [styles.gridContent, { paddingHorizontal: listPaddingHorizontal }]
                : styles.listContent
            }
            showsVerticalScrollIndicator={false}
          />
        )}
      </SafeAreaView>

      <LibrarySortModal
        visible={sortModalVisible}
        setVisible={setSortModalVisible}
        sortState={sortState}
        onApplySort={setSortState}
        allowedOptions={['popularity', 'releaseDate', 'rating', 'alphabetical']}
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
        showMediaTypeFilter={false}
        screenMediaType={mediaType === 'tv' ? 'tv' : 'movie'}
      />

      <ListActionsModal ref={listActionsModalRef} actions={listActions} />

      {selectedMediaItem && (
        <AddToListModal
          ref={addToListModalRef}
          mediaItem={selectedMediaItem}
          onDismiss={() => setSelectedMediaItem(null)}
          onShowToast={handleShowToast}
          showNotInterested
        />
      )}
      <Toast ref={toastRef} />
    </>
  );
}

const styles = StyleSheet.create({
  // Header, matching Cast & Crew
  header: {
    alignItems: 'center',
    borderBottomColor: COLORS.surfaceLight,
    borderBottomWidth: 1,
    flexDirection: 'row',
    paddingHorizontal: SPACING.m,
    paddingVertical: SPACING.s,
  },
  headerButton: {
    marginRight: SPACING.s,
    padding: SPACING.s,
  },
  headerTitleContainer: {
    flex: 1,
  },
  headerTitle: {
    color: COLORS.text,
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.l,
  },
  headerSubtitle: {
    color: COLORS.textSecondary,
    fontSize: FONT_SIZE.s,
    marginTop: 2,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: SPACING.xl,
  },
  emptyTitle: {
    fontSize: FONT_SIZE.l,
    fontFamily: FONT_FAMILY.bold,
    color: COLORS.text,
    textAlign: 'center',
    marginTop: SPACING.m,
    marginBottom: SPACING.s,
  },
  emptyDescription: {
    fontSize: FONT_SIZE.m,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  clearFiltersButton: {
    marginTop: SPACING.l,
    paddingVertical: SPACING.m,
    paddingHorizontal: SPACING.xl,
    borderRadius: BORDER_RADIUS.m,
  },
  clearFiltersText: {
    fontSize: FONT_SIZE.m,
    fontFamily: FONT_FAMILY.semiBold,
    color: COLORS.white,
  },
  // Grid styles - aligned with MediaGrid
  gridContent: {
    paddingTop: SPACING.m,
  },
  gridCard: {
    marginBottom: SPACING.m,
  },
  gridPosterContainer: {
    position: 'relative',
  },
  gridPoster: {
    borderRadius: BORDER_RADIUS.m,
    backgroundColor: COLORS.surfaceLight,
  },
  gridInfo: {
    marginTop: SPACING.s,
  },
  gridTitle: {
    color: COLORS.text,
    fontSize: FONT_SIZE.s,
    fontFamily: FONT_FAMILY.semiBold,
  },
  // List styles
  listContent: {
    paddingHorizontal: SPACING.l,
    paddingTop: SPACING.m,
  },
  // Shared styles
  cardPressed: {
    opacity: ACTIVE_OPACITY,
  },
});
