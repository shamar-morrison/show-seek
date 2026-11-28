import { getImageUrl, TMDB_IMAGE_SIZES, tmdbApi } from '@/src/api/tmdb';
import AddToListModal, { AddToListModalRef } from '@/src/components/AddToListModal';
import ListActionsModal from '@/src/components/ListActionsModal';
import { FavoritePersonBadge } from '@/src/components/ui/FavoritePersonBadge';
import { HeaderIconButton } from '@/src/components/ui/HeaderIconButton';
import { InlineListIndicators, ListMembershipBadge } from '@/src/components/ui/ListMembershipBadge';
import { MediaImage } from '@/src/components/ui/MediaImage';
import { SegmentedControl } from '@/src/components/ui/SegmentedControl';
import Toast, { ToastAction, ToastRef } from '@/src/components/ui/Toast';
import {
  ACTIVE_OPACITY,
  BORDER_RADIUS,
  COLORS,
  FONT_FAMILY,
  FONT_SIZE,
  HIT_SLOP,
  SPACING,
} from '@/src/constants/theme';
import { useAccentColor } from '@/src/context/AccentColorProvider';
import { useAccountRequired } from '@/src/hooks/useAccountRequired';
import { useContentFilter } from '@/src/hooks/useContentFilter';
import { useFavoritePersons } from '@/src/hooks/useFavoritePersons';
import { useAllGenres } from '@/src/hooks/useGenres';
import { useListMembership } from '@/src/hooks/useListMembership';
import {
  toPersonFavoriteTarget,
  usePersonFavoriteSheet,
} from '@/src/hooks/usePersonFavoriteSheet';
import { usePosterOverrides } from '@/src/hooks/usePosterOverrides';
import { usePreferences } from '@/src/hooks/usePreferences';
import { ListMediaItem } from '@/src/services/ListService';
import { metaTextStyles } from '@/src/styles/metaTextStyles';
import { screenStyles } from '@/src/styles/screenStyles';
import { getThreeColumnGridMetrics, GRID_COLUMN_COUNT } from '@/src/utils/gridLayout';
import { getDisplayMediaTitle } from '@/src/utils/mediaTitle';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { FlashList } from '@shopify/flash-list';
import { useQuery } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router, useSegments } from 'expo-router';
import { AppIcon } from '@/src/components/ui/AppIcon';
import {
  Cancel01Icon,
  GridIcon,
  Menu01Icon,
  Search01Icon,
  StarIcon,
} from '@hugeicons/core-free-icons';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

type MediaType = 'all' | 'movie' | 'tv' | 'person';
type ViewMode = 'list' | 'grid';
const SEARCH_VIEW_MODE_STORAGE_KEY = 'searchViewMode';

function resolveSearchResultMediaType(
  item: any,
  selectedMediaType: MediaType
): 'person' | 'movie' | 'tv' | null {
  if (item.media_type === 'person') return 'person';
  if (item.media_type === 'movie') return 'movie';
  if (item.media_type === 'tv') return 'tv';

  if (selectedMediaType === 'movie') return 'movie';
  if (selectedMediaType === 'tv') return 'tv';
  if (selectedMediaType === 'person') return 'person';

  if ('first_air_date' in item && !('release_date' in item)) return 'tv';
  if ('release_date' in item && !('first_air_date' in item)) return 'movie';
  if ('name' in item && !('title' in item)) return 'tv';
  if ('title' in item) return 'movie';

  return null;
}

const SEARCH_FILTER_OPTIONS = { includeNotInterested: true } as const;

export default function SearchScreen() {
  const segments = useSegments();
  const { width: windowWidth } = useWindowDimensions();
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [mediaType, setMediaType] = useState<MediaType>('all');
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const { t } = useTranslation();
  const { accentColor } = useAccentColor();
  const isAccountRequired = useAccountRequired();
  const { preferences } = usePreferences();
  const { resolvePosterPath } = usePosterOverrides();

  const genresQuery = useAllGenres();
  const genreMap = genresQuery.data || {};
  const { getListsForMedia, showIndicators } = useListMembership();
  const { data: favoritePersons } = useFavoritePersons();

  // Long-press to add to list
  const addToListModalRef = useRef<AddToListModalRef>(null);
  const toastRef = useRef<ToastRef>(null);
  const {
    sheetRef: personFavoriteSheetRef,
    actions: personFavoriteActions,
    handlePersonLongPress,
  } = usePersonFavoriteSheet();
  const [selectedMediaItem, setSelectedMediaItem] = useState<Omit<ListMediaItem, 'addedAt'> | null>(
    null
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchQuery);
    }, 500);

    return () => clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    const loadViewMode = async () => {
      try {
        const savedViewMode = await AsyncStorage.getItem(SEARCH_VIEW_MODE_STORAGE_KEY);
        if (savedViewMode === 'list' || savedViewMode === 'grid') {
          setViewMode(savedViewMode);
        }
      } catch (error) {
        console.error('Failed to load search view mode preference:', error);
      }
    };

    void loadViewMode();
  }, []);

  const toggleViewMode = useCallback(async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const nextViewMode: ViewMode = viewMode === 'list' ? 'grid' : 'list';
    setViewMode(nextViewMode);

    try {
      await AsyncStorage.setItem(SEARCH_VIEW_MODE_STORAGE_KEY, nextViewMode);
    } catch (error) {
      console.error('Failed to save search view mode preference:', error);
    }
  }, [viewMode]);

  const searchResultsQuery = useQuery({
    queryKey: ['search', debouncedQuery, mediaType],
    queryFn: async () => {
      if (!debouncedQuery.trim()) return { results: [] };

      switch (mediaType) {
        case 'movie':
          return await tmdbApi.searchMovies(debouncedQuery);
        case 'tv':
          return await tmdbApi.searchTV(debouncedQuery);
        case 'person':
          return await tmdbApi.searchPerson(debouncedQuery);
        default:
          return await tmdbApi.searchMulti(debouncedQuery);
      }
    },
    enabled: debouncedQuery.length > 0,
  });

  // Filter out watched content (but keep person results)
  const allResults = searchResultsQuery.data?.results || [];
  // /search/person results have no media_type, so resolve against the active segment
  const isPersonResult = (item: any) =>
    resolveSearchResultMediaType(item, mediaType) === 'person';
  const mediaResults = allResults.filter((item: any) => !isPersonResult(item));
  const personResults = allResults.filter(isPersonResult);
  // Not interested only keeps a title out of recommendations; searching still finds it.
  const filteredMediaResults = useContentFilter(mediaResults, SEARCH_FILTER_OPTIONS);
  const filteredResults = [...personResults, ...filteredMediaResults];
  const { itemWidth, itemHorizontalMargin, listPaddingHorizontal } =
    getThreeColumnGridMetrics(windowWidth);

  const handleItemPress = (item: any) => {
    const currentTab = segments[1];
    const basePath = currentTab ? `/(tabs)/${currentTab}` : '';
    const resolvedMediaType = resolveSearchResultMediaType(item, mediaType);

    if (resolvedMediaType === 'person') {
      router.push(`${basePath}/person/${item.id}` as any);
    } else if (resolvedMediaType === 'movie') {
      router.push(`${basePath}/movie/${item.id}` as any);
    } else if (resolvedMediaType === 'tv') {
      router.push(`${basePath}/tv/${item.id}` as any);
    }
  };

  const handleLongPress = (item: any) => {
    // Person results get the favorite toggle sheet
    if (item.media_type === 'person' || resolveSearchResultMediaType(item, mediaType) === 'person') {
      handlePersonLongPress(
        toPersonFavoriteTarget({
          id: item.id,
          name: item.name ?? '',
          profile_path: item.profile_path,
          known_for_department: item.known_for_department,
        })
      );
      return;
    }
    if (isAccountRequired()) return;

    const itemMediaType = resolveSearchResultMediaType(item, mediaType);
    if (itemMediaType !== 'movie' && itemMediaType !== 'tv') return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    const title = item.title || item.name || '';
    const releaseDate = item.release_date || item.first_air_date || '';
    setSelectedMediaItem({
      id: item.id,
      media_type: itemMediaType,
      title: title,
      name: item.name,
      poster_path: item.poster_path,
      vote_average: item.vote_average || 0,
      release_date: releaseDate,
      first_air_date: item.first_air_date,
    });
    // Note: Modal is presented via useEffect below to ensure it's mounted first
  };

  // Present the modal when an item is selected
  // This uses useEffect to ensure the modal is mounted (if conditionally rendered)
  // before we try to present it
  useEffect(() => {
    if (selectedMediaItem) {
      addToListModalRef.current?.present();
    }
  }, [selectedMediaItem]);

  const handleShowToast = (message: string, action?: ToastAction) => {
    toastRef.current?.show(message, { action });
  };

  const renderMediaItem = ({ item }: { item: any }) => {
    const resolvedMediaType = resolveSearchResultMediaType(item, mediaType);
    const isPerson = resolvedMediaType === 'person';
    const displayTitle = isPerson
      ? item.name || item.title || ''
      : getDisplayMediaTitle(item, !!preferences?.showOriginalTitles);
    const releaseDate = item.release_date || item.first_air_date;
    const resolvedPosterPath =
      resolvedMediaType === 'movie' || resolvedMediaType === 'tv'
        ? resolvePosterPath(resolvedMediaType, item.id, item.poster_path)
        : item.profile_path;
    const posterUrl = getImageUrl(resolvedPosterPath, TMDB_IMAGE_SIZES.poster.small);

    // Get genre names from genre_ids
    const genres = item.genre_ids
      ? item.genre_ids
          .slice(0, 3)
          .map((id: number) => genreMap[id])
          .filter(Boolean)
      : [];

    // Determine media type for list check (default to filter type if not multi-search)
    const itemMediaType = item.media_type || (mediaType !== 'all' ? mediaType : 'movie');
    const listIds = !isPerson && showIndicators ? getListsForMedia(item.id, itemMediaType) : [];

    // Check if person is favorited
    const isPersonFavorited = isPerson && favoritePersons?.some((p) => p.id === item.id);

    return (
      <TouchableOpacity
        style={styles.resultItem}
        onPress={() => handleItemPress(item)}
        onLongPress={() => handleLongPress(item)}
        activeOpacity={ACTIVE_OPACITY}
      >
        <View style={styles.posterContainer}>
          <MediaImage source={{ uri: posterUrl }} style={styles.resultPoster} contentFit="cover" />
          {isPersonFavorited && <FavoritePersonBadge />}
        </View>
        <View style={styles.resultInfo}>
          <Text style={styles.resultTitle} numberOfLines={2}>
            {displayTitle}
          </Text>
          {isPerson && item.known_for_department && (
            <Text style={[styles.department, { color: accentColor }]}>
              {item.known_for_department}
            </Text>
          )}
          {!isPerson && (
            <>
              <View style={styles.metaRow}>
                {releaseDate && (
                  <Text style={metaTextStyles.secondary}>
                    {new Date(releaseDate).getFullYear()}
                  </Text>
                )}
                {item.vote_average > 0 && releaseDate && (
                  <Text style={metaTextStyles.secondary}> • </Text>
                )}
                {item.vote_average > 0 && (
                  <View style={styles.ratingContainer}>
                    <AppIcon
                      icon={StarIcon}
                      size={14}
                      fill={COLORS.warning}
                      color={COLORS.warning}
                    />
                    <Text style={styles.rating}>{item.vote_average.toFixed(1)}</Text>
                  </View>
                )}
              </View>
              {genres.length > 0 && (
                <Text style={styles.genres} numberOfLines={1}>
                  {genres.join(' • ')}
                </Text>
              )}
            </>
          )}
          {isPerson && item.known_for && item.known_for.length > 0 && (
            <Text style={styles.knownFor} numberOfLines={2}>
              {t('person.knownForLabel')}{' '}
              {item.known_for
                .slice(0, 3)
                .map((work: any) => work.title || work.name)
                .join(', ')}
            </Text>
          )}
          {!isPerson && item.overview && (
            <Text style={styles.resultOverview} numberOfLines={3}>
              {item.overview}
            </Text>
          )}
          {listIds.length > 0 && <InlineListIndicators listIds={listIds} size="medium" />}
        </View>
      </TouchableOpacity>
    );
  };

  const renderGridItem = ({ item }: { item: any }) => {
    const resolvedMediaType = resolveSearchResultMediaType(item, mediaType);
    const isPerson = resolvedMediaType === 'person';
    const displayTitle = isPerson
      ? item.name || item.title || ''
      : getDisplayMediaTitle(item, !!preferences?.showOriginalTitles);
    const releaseDate = item.release_date || item.first_air_date;
    const year = releaseDate ? new Date(releaseDate).getFullYear() : null;
    const resolvedPosterPath =
      resolvedMediaType === 'movie' || resolvedMediaType === 'tv'
        ? resolvePosterPath(resolvedMediaType, item.id, item.poster_path)
        : item.profile_path;
    const posterUrl = getImageUrl(
      resolvedPosterPath,
      isPerson ? TMDB_IMAGE_SIZES.profile.medium : TMDB_IMAGE_SIZES.poster.medium
    );
    const itemMediaType = item.media_type || (mediaType !== 'all' ? mediaType : 'movie');
    const listIds = !isPerson && showIndicators ? getListsForMedia(item.id, itemMediaType) : [];
    const isPersonFavorited = isPerson && favoritePersons?.some((p) => p.id === item.id);

    return (
      <TouchableOpacity
        style={[styles.gridItem, { width: itemWidth, marginHorizontal: itemHorizontalMargin }]}
        onPress={() => handleItemPress(item)}
        onLongPress={() => handleLongPress(item)}
        activeOpacity={ACTIVE_OPACITY}
      >
        <View style={styles.gridPosterContainer}>
          <MediaImage
            source={{ uri: posterUrl }}
            style={[styles.gridPoster, { width: itemWidth, height: itemWidth * 1.5 }]}
            contentFit="cover"
            placeholderType={isPerson ? 'person' : undefined}
          />
          {isPersonFavorited && <FavoritePersonBadge />}
          {!isPerson && listIds.length > 0 && <ListMembershipBadge listIds={listIds} />}
        </View>
        <View style={styles.gridInfo}>
          <Text style={styles.gridTitle} numberOfLines={1}>
            {displayTitle}
          </Text>
          {isPerson ? (
            item.known_for_department ? (
              <Text style={styles.gridDepartment} numberOfLines={1}>
                {item.known_for_department}
              </Text>
            ) : null
          ) : (
            (year || item.vote_average > 0) && (
              <View style={styles.gridMetaRow}>
                {year && <Text style={styles.gridMetaText}>{year}</Text>}
                {year && item.vote_average > 0 && <Text style={styles.gridMetaText}> • </Text>}
                {item.vote_average > 0 && (
                  <View style={styles.gridRatingContainer}>
                    <AppIcon
                      icon={StarIcon}
                      size={10}
                      fill={COLORS.warning}
                      color={COLORS.warning}
                    />
                    <Text style={styles.gridRating}>{item.vote_average.toFixed(1)}</Text>
                  </View>
                )}
              </View>
            )
          )}
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <>
      <SafeAreaView style={screenStyles.container} edges={['top', 'left', 'right']}>
        <View style={styles.header}>
          <Text style={styles.headerTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{t('tabs.search')}</Text>
          <View style={styles.headerActions}>
            <HeaderIconButton onPress={toggleViewMode}>
              {viewMode === 'list' ? (
                <AppIcon icon={GridIcon} size={24} color={COLORS.text} />
              ) : (
                <AppIcon icon={Menu01Icon} size={24} color={COLORS.text} />
              )}
            </HeaderIconButton>
          </View>
        </View>

        <View style={styles.searchContainer}>
          <View style={styles.searchInputContainer}>
            <AppIcon icon={Search01Icon} size={20} color={COLORS.textSecondary} />
            <TextInput
              style={styles.searchInput}
              placeholder={t('search.placeholder')}
              placeholderTextColor={COLORS.textSecondary}
              value={searchQuery}
              onChangeText={setSearchQuery}
              autoCapitalize="none"
              autoCorrect={false}
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity
                onPress={() => setSearchQuery('')}
                hitSlop={HIT_SLOP.l}
                activeOpacity={ACTIVE_OPACITY}
              >
                <AppIcon icon={Cancel01Icon} size={20} color={COLORS.textSecondary} />
              </TouchableOpacity>
            )}
          </View>
        </View>

        <View style={styles.segmentedControlContainer}>
          <SegmentedControl<MediaType>
            compact
            options={[
              { key: 'all', label: t('search.all') },
              { key: 'movie', label: t('media.movies') },
              { key: 'tv', label: t('search.tv') },
              { key: 'person', label: t('search.people') },
            ]}
            activeKey={mediaType}
            onChange={setMediaType}
          />
        </View>

        {searchResultsQuery.isLoading ? (
          <View style={styles.centerContainer}>
            <ActivityIndicator size="large" color={accentColor} />
          </View>
        ) : debouncedQuery.length === 0 ? (
          <View style={styles.centerContainer}>
            <AppIcon icon={Search01Icon} size={64} color={COLORS.textSecondary} />
            <Text style={styles.emptyText}>{t('search.prompt')}</Text>
          </View>
        ) : filteredResults.length === 0 ? (
          <View style={styles.centerContainer}>
            <Text style={styles.emptyText}>{t('common.noResults')}</Text>
            <Text style={styles.emptySubtext}>{t('search.adjustSearch')}</Text>
          </View>
        ) : (
          <FlashList
            key={`${viewMode}-${mediaType}`}
            data={filteredResults}
            renderItem={viewMode === 'list' ? renderMediaItem : renderGridItem}
            keyExtractor={(item: any) => `${item.media_type || mediaType}-${item.id}`}
            contentContainerStyle={[
              viewMode === 'list' && styles.listContainer,
              viewMode === 'grid' && { paddingHorizontal: listPaddingHorizontal },
            ]}
            numColumns={viewMode === 'grid' ? GRID_COLUMN_COUNT : 1}
            showsVerticalScrollIndicator={false}
            removeClippedSubviews={true}
            drawDistance={400}
          />
        )}
      </SafeAreaView>

      {selectedMediaItem && (
        <AddToListModal
          ref={addToListModalRef}
          mediaItem={selectedMediaItem}
          onShowToast={handleShowToast}
          showNotInterested
        />
      )}
      <ListActionsModal ref={personFavoriteSheetRef} actions={personFavoriteActions} />
      <Toast ref={toastRef} />
    </>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.l,
    paddingVertical: SPACING.s,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.surfaceLight,
  },
  headerTitle: {
    fontSize: FONT_SIZE.xxl,
    fontFamily: FONT_FAMILY.bold,
    color: COLORS.text,
    // One line that shrinks to fit (long words in some languages) instead of breaking.
    flexShrink: 1,
    marginRight: SPACING.s,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  searchContainer: {
    paddingHorizontal: SPACING.m,
    paddingVertical: SPACING.s,
  },
  searchInputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderRadius: BORDER_RADIUS.m,
    paddingHorizontal: SPACING.m,
    height: 48,
  },
  searchInput: {
    flex: 1,
    marginLeft: SPACING.m,
    fontSize: FONT_SIZE.m,
    color: COLORS.text,
  },
  segmentedControlContainer: {
    padding: SPACING.m,
    // searchContainer already adds SPACING.s below the input
    paddingTop: 0,
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyText: {
    fontSize: FONT_SIZE.l,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginTop: SPACING.m,
  },
  emptySubtext: {
    fontSize: FONT_SIZE.s,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginTop: SPACING.s,
  },
  listContainer: {
    paddingHorizontal: SPACING.l,
  },
  gridItem: {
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
    fontSize: FONT_SIZE.s,
    fontFamily: FONT_FAMILY.semiBold,
    color: COLORS.text,
  },
  gridDepartment: {
    fontSize: FONT_SIZE.xs,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  gridMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
  },
  gridMetaText: {
    color: COLORS.textSecondary,
    fontSize: FONT_SIZE.xs,
  },
  gridRatingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  gridRating: {
    color: COLORS.warning,
    fontSize: FONT_SIZE.xs,
    fontFamily: FONT_FAMILY.semiBold,
  },
  resultItem: {
    flexDirection: 'row',
    marginBottom: SPACING.m,
    backgroundColor: COLORS.surface,
    borderRadius: BORDER_RADIUS.m,
    padding: SPACING.m,
  },
  posterContainer: {
    position: 'relative',
  },
  resultPoster: {
    width: 92,
    height: 138,
    borderRadius: BORDER_RADIUS.m,
    backgroundColor: COLORS.surfaceLight,
  },
  resultInfo: {
    flex: 1,
    marginLeft: SPACING.m,
  },
  resultTitle: {
    fontSize: FONT_SIZE.m,
    fontFamily: FONT_FAMILY.semiBold,
    color: COLORS.text,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
  },
  ratingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  rating: {
    color: COLORS.text,
    fontSize: FONT_SIZE.s,
    fontFamily: FONT_FAMILY.semiBold,
  },
  department: {
    fontSize: FONT_SIZE.s,
    marginTop: 2,
  },
  knownFor: {
    fontSize: FONT_SIZE.s,
    color: COLORS.textSecondary,
    marginTop: SPACING.s,
    lineHeight: 18,
  },
  resultOverview: {
    fontSize: FONT_SIZE.s,
    color: COLORS.textSecondary,
    marginTop: SPACING.s,
    lineHeight: 18,
  },
  genres: {
    fontSize: FONT_SIZE.xs,
    color: COLORS.textSecondary,
    marginTop: 4,
  },
});
