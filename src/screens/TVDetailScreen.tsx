import { useEpisodeSpoilers } from '@/src/hooks/useSpoilerProtection';
import {
  buildEpisodeCalendarEvent,
  buildSeasonPremiereCalendarEvent,
} from '@/src/utils/phoneCalendar';
import { getImageUrl, TMDB_IMAGE_SIZES, tmdbApi, type Season, type Video } from '@/src/api/tmdb';
import AddToListModal, { AddToListModalRef } from '@/src/components/AddToListModal';
import { CastSection } from '@/src/components/detail/CastSection';
import { CreatorsSection } from '@/src/components/detail/CreatorsSection';
import { DetailScreenSkeleton } from '@/src/components/detail/DetailScreenSkeleton';
import { useDetailStyles } from '@/src/components/detail/detailStyles';
import { ExternalRatingsSection } from '@/src/components/detail/ExternalRatingsSection';
import { MediaActionButtons } from '@/src/components/detail/MediaActionButtons';
import { MediaDetailsInfo } from '@/src/components/detail/MediaDetailsInfo';
import ListActionsModal from '@/src/components/ListActionsModal';
import { useOpenShareCard } from '@/src/hooks/useOpenShareCard';
import { usePersonFavoriteSheet } from '@/src/hooks/usePersonFavoriteSheet';
import OpenWithDrawer from '@/src/components/detail/OpenWithDrawer';
import { PhotosSection } from '@/src/components/detail/PhotosSection';
import { RecommendationsSection } from '@/src/components/detail/RecommendationsSection';
import { ReviewsSection } from '@/src/components/detail/ReviewsSection';
import { SeasonsSection } from '@/src/components/detail/SeasonsSection';
import { SimilarMediaSection } from '@/src/components/detail/SimilarMediaSection';
import { TraktReviewsSection } from '@/src/components/detail/TraktReviewsSection';
import { TVHeroSection } from '@/src/components/detail/TVHeroSection';
import { TVShowWatchButton } from '@/src/components/detail/TVShowWatchButton';
import { TVMetaSection } from '@/src/components/detail/TVMetaSection';
import { UpNextEpisodeSection } from '@/src/components/detail/UpNextEpisodeSection';
import { VideosSection } from '@/src/components/detail/VideosSection';
import { WatchProvidersSection } from '@/src/components/detail/WatchProvidersSection';
import type { Review } from '@/src/components/detail/types';
import ImageLightbox from '@/src/components/ImageLightbox';
import NoteModal, { NoteModalRef } from '@/src/components/NotesModal';
import RatingModal from '@/src/components/RatingModal';
import TVReminderModal from '@/src/components/TVReminderModal';
import { AnimatedScrollHeader } from '@/src/components/ui/AnimatedScrollHeader';
import { BlurredText } from '@/src/components/ui/BlurredText';
import { ExpandableText } from '@/src/components/ui/ExpandableText';
import { HeaderIconButton } from '@/src/components/ui/HeaderIconButton';
import { SectionSeparator } from '@/src/components/ui/SectionSeparator';
import AppErrorState from '@/src/components/ui/AppErrorState';
import Toast, { ToastAction, ToastRef } from '@/src/components/ui/Toast';
import UserRating from '@/src/components/UserRating';
import TrailerPlayer from '@/src/components/VideoPlayerModal';
import { COLORS } from '@/src/constants/theme';
import { useAccentColor } from '@/src/context/AccentColorProvider';
import { useCurrentTab } from '@/src/context/TabContext';
import { useAccountRequired } from '@/src/hooks/useAccountRequired';
import { useAnimatedScrollHeader } from '@/src/hooks/useAnimatedScrollHeader';
import { useContentFilter } from '@/src/hooks/useContentFilter';
import { useDetailLongPress } from '@/src/hooks/useDetailLongPress';
import { useExternalRatings } from '@/src/hooks/useExternalRatings';
import { useMoreTitles } from '@/src/hooks/useMoreTitles';
import { useLists, useMediaLists } from '@/src/hooks/useLists';
import { useCanCreateNote, useMediaNote } from '@/src/hooks/useNotes';
import { useNotePress } from '@/src/hooks/useNotePress';
import { useNotificationPermissions } from '@/src/hooks/useNotificationPermissions';
import { usePosterOverrides } from '@/src/hooks/usePosterOverrides';
import { usePreferences } from '@/src/hooks/usePreferences';
import { useProgressiveRender } from '@/src/hooks/useProgressiveRender';
import { useMediaRating } from '@/src/hooks/useRatings';
import { useRefreshListItemRating } from '@/src/hooks/useRefreshListItemRating';
import {
  useCanCreateReminder,
  useCancelReminder,
  useCreateReminder,
  useMediaReminder,
  useUpdateReminder,
} from '@/src/hooks/useReminders';
import { useTraktReviews } from '@/src/hooks/useTraktReviews';
import { useTVReminderLogic } from '@/src/hooks/useTVReminderLogic';
import { getListMembershipIcon } from '@/src/utils/listIcons';
import { getDisplayMediaTitle } from '@/src/utils/mediaTitle';
import { buildSeasonListItem } from '@/src/utils/seasonListItem';
import type { ListMediaItem } from '@/src/services/ListService';
import { hasWatchProviders } from '@/src/utils/mediaUtils';
import { setReviewQueue, traktToReview, type QueuedReview } from '@/src/utils/reviewQueue';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { AppIcon } from '@/src/components/ui/AppIcon';
import { SquareArrowUpRightIcon } from '@hugeicons/core-free-icons';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Animated, RefreshControl, Text, View } from 'react-native';

export default function TVDetailScreen() {
  const styles = useDetailStyles();
  const { id } = useLocalSearchParams();
  const router = useRouter();
  const { t } = useTranslation();
  const currentTab = useCurrentTab();
  const { accentColor } = useAccentColor();
  const tvId = Number(id);
  const [trailerModalVisible, setTrailerModalVisible] = useState(false);
  const [selectedVideo, setSelectedVideo] = useState<Video | null>(null);
  const [lightboxVisible, setLightboxVisible] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState(0);
  const addToListModalRef = useRef<AddToListModalRef>(null);
  const noteSheetRef = useRef<NoteModalRef>(null);
  const {
    sheetRef: personFavoriteSheetRef,
    actions: personFavoriteActions,
    handlePersonLongPress,
  } = usePersonFavoriteSheet();
  const [ratingModalVisible, setRatingModalVisible] = useState(false);
  const [reminderModalVisible, setReminderModalVisible] = useState(false);
  const [shouldLoadReviews, setShouldLoadReviews] = useState(false);
  const [shouldLoadTraktReviews, setShouldLoadTraktReviews] = useState(false);
  const [shouldLoadRecommendations, setShouldLoadRecommendations] = useState(false);
  const openShareCard = useOpenShareCard();
  const [openWithDrawerVisible, setOpenWithDrawerVisible] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const toastRef = React.useRef<ToastRef>(null);
  const showToastWithAction = useCallback((message: string, action?: ToastAction) => {
    toastRef.current?.show(message, { action });
  }, []);
  // Spoiler protection for the Up Next card (the next episode to air is almost never watched).
  const { enabled: isSpoilerProtectionOn, isEpisodeHidden } = useEpisodeSpoilers(tvId);
  const [isUpNextRevealed, setIsUpNextRevealed] = useState(false);
  const revealUpNext = useCallback(() => setIsUpNextRevealed(true), []);
  const { scrollY, scrollViewProps } = useAnimatedScrollHeader();
  const isAccountRequired = useAccountRequired();
  const queryClient = useQueryClient();

  // Long-press handler for similar/recommended media
  const {
    handleLongPress: handleMediaLongPress,
    addToListModalRef: similarMediaModalRef,
    selectedMediaItem: selectedSimilarMediaItem,
  } = useDetailLongPress('tv');

  // External ratings (IMDb, RT, Metacritic)
  const {
    ratings: externalRatings,
    imdbId: externalImdbId,
    isLoading: isLoadingExternalRatings,
  } = useExternalRatings('tv', tvId);

  const { membership, isLoading: isLoadingLists } = useMediaLists(tvId, 'tv');
  // The same lists query useMediaLists reads, so no extra reads.
  const { data: lists } = useLists();
  const { userRating, isLoading: isLoadingRating } = useMediaRating(tvId, 'tv');
  const { preferences } = usePreferences();
  const { resolvePosterPath } = usePosterOverrides();
  const listIds = Object.keys(membership);
  const isInAnyList = listIds.length > 0;
  const listMembershipIcon = getListMembershipIcon(listIds, accentColor);
  const listIcon = listMembershipIcon?.icon;
  const listColor = listMembershipIcon?.color;

  // Reminder hooks
  const { reminder, hasReminder, isLoading: isLoadingReminder } = useMediaReminder(tvId, 'tv');
  const {
    note,
    hasNote,
    isLoading: isLoadingNote,
    ensureNoteLoadedForEdit,
  } = useMediaNote('tv', tvId);
  const canCreateNote = useCanCreateNote();
  const { requestPermission } = useNotificationPermissions();
  const createReminderMutation = useCreateReminder();
  const cancelReminderMutation = useCancelReminder();
  const updateReminderMutation = useUpdateReminder();
  const canCreateReminder = useCanCreateReminder();

  // Trakt reviews
  const {
    reviews: traktReviews,
    isLoading: isLoadingTraktReviews,
    isError: isTraktReviewsError,
  } = useTraktReviews(tvId, 'tv', shouldLoadTraktReviews);

  const tvQuery = useQuery({
    queryKey: ['tv', tvId],
    queryFn: () => tmdbApi.getTVShowDetails(tvId),
    enabled: !!tvId,
  });

  useRefreshListItemRating({
    mediaType: 'tv',
    mediaId: tvId,
    rating: tvQuery.data?.vote_average,
    lists,
  });

  const creditsQuery = useQuery({
    queryKey: ['tv', tvId, 'credits'],
    queryFn: () => tmdbApi.getTVCredits(tvId),
    enabled: !!tvId,
  });

  const videosQuery = useQuery({
    queryKey: ['tv', tvId, 'videos'],
    queryFn: () => tmdbApi.getTVVideos(tvId),
    enabled: !!tvId,
  });

  // "More like this" (TMDB Discover by shared genres and keywords), shared with its See All.
  const similarQuery = useMoreTitles('similar', 'tv', tvId);

  const watchProvidersQuery = useQuery({
    queryKey: ['tv', tvId, 'watch-providers'],
    queryFn: () => tmdbApi.getTVWatchProviders(tvId),
    enabled: !!tvId,
  });

  const imagesQuery = useQuery({
    queryKey: ['tv', tvId, 'images'],
    queryFn: () => tmdbApi.getTVImages(tvId),
    enabled: !!tvId,
  });

  const reviewsQuery = useQuery({
    queryKey: ['tv', tvId, 'reviews'],
    queryFn: () => tmdbApi.getTVReviews(tvId),
    enabled: !!tvId && shouldLoadReviews,
  });

  const recommendationsQuery = useMoreTitles('recommendations', 'tv', tvId, {
    enabled: shouldLoadRecommendations,
  });

  // Per-season episode details for the show-wide Mark as Watched entry point.
  // Reuses the already-fetched show details; shares the query cache key with TVSeasonsScreen.
  // Season 0 (specials) is included so this key's cached payload matches
  // TVSeasonsScreen's; TVShowWatchButton filters specials out itself.
  const seasonQueries = useQuery({
    queryKey: ['tv', tvId, 'all-seasons'],
    queryFn: () =>
      Promise.all(
        (tvQuery.data?.seasons || [])
          .filter((s) => s.season_number >= 0)
          .map((s) => tmdbApi.getSeasonDetails(tvId, s.season_number))
      ),
    enabled: !!tvId && !!tvQuery.data,
  });
  const showData = tvQuery.data;
  const resolvedShowPosterPath = showData
    ? resolvePosterPath('tv', showData.id, showData.poster_path)
    : null;
  const buildNotePresentParams = useCallback(
    (initialNote?: string) => ({
      mediaType: 'tv' as const,
      mediaId: tvId,
      posterPath: resolvedShowPosterPath,
      mediaTitle: showData?.name ?? '',
      originalTitle: showData?.original_name,
      initialNote,
    }),
    [resolvedShowPosterPath, showData?.name, showData?.original_name, tvId]
  );
  const { handleNotePress, isOpeningNote } = useNotePress({
    note,
    noteExists: hasNote,
    ensureNoteLoadedForEdit,
    beforeCreate: useCallback(
      () => canCreateNote({ mediaType: 'tv', mediaId: tvId }),
      [canCreateNote, tvId]
    ),
    isAccountRequired,
    noteSheetRef,
    buildPresentParams: buildNotePresentParams,
    onLoadError: useCallback((error: unknown) => {
      console.error('[TVDetailScreen] Failed to load note before opening editor:', error);
    }, []),
    alertTitle: t('common.error'),
    alertMessage: t('common.tryAgain'),
  });

  const navigateTo = useCallback(
    (path: string) => {
      if (currentTab) {
        router.push(`/(tabs)/${currentTab}${path}` as any);
      } else {
        router.push(path as any);
      }
    },
    [currentTab, router]
  );

  // Stage the tapped section's reviews for in-place paging on the review screen,
  // then navigate to the tapped review. Queue is a snapshot of the visible list.
  const openReview = useCallback(
    (review: Review, queue: QueuedReview[]) => {
      setReviewQueue(queue);
      navigateTo(`/review/${review.id}?review=${encodeURIComponent(JSON.stringify(review))}`);
    },
    [navigateTo]
  );

  const handlePosterPress = useCallback(() => {
    if (isAccountRequired()) {
      return;
    }

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    navigateTo(`/tv/${tvId}/poster-picker`);
  }, [isAccountRequired, navigateTo, tvId]);

  const handleToast = useCallback((message: string) => {
    toastRef.current?.show(message);
  }, []);

  // Long-pressing a season card adds that season to lists; other season actions live on the
  // Seasons screen.
  const seasonAddToListModalRef = useRef<AddToListModalRef>(null);
  const [seasonForList, setSeasonForList] = useState<Omit<ListMediaItem, 'addedAt'> | null>(null);
  const showForSeasonList = tvQuery.data;

  const handleSeasonLongPress = useCallback(
    (season: Season) => {
      if (!showForSeasonList || isAccountRequired()) {
        return;
      }

      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      setSeasonForList(
        buildSeasonListItem(
          showForSeasonList,
          season,
          t('media.seasonNumber', { number: season.season_number })
        )
      );
    },
    [isAccountRequired, showForSeasonList, t]
  );

  // The modal reads its item when presented, so present it once the chosen season has rendered.
  useEffect(() => {
    if (seasonForList) {
      void seasonAddToListModalRef.current?.present();
    }
  }, [seasonForList]);

  const handleCloseSeasonAddToList = useCallback(() => setSeasonForList(null), []);

  // The reminder sheet opens for everyone (it also holds Add to calendar); sign-in and the free
  // reminder limit are checked when a reminder is set.
  const handleReminderPress = useCallback(() => {
    setReminderModalVisible(true);
  }, []);

  const handleBeforeSetReminder = useCallback(async () => {
    if (isAccountRequired()) {
      setReminderModalVisible(false);
      return false;
    }
    return canCreateReminder({ mediaType: 'tv', mediaId: tvId });
  }, [canCreateReminder, isAccountRequired, tvId]);

  const {
    nextEpisodeInfo: originalNextEpisode,
    effectiveNextEpisode,
    nextSeasonAirDate,
    nextSeasonNumber,
    isUsingSubsequent,
    isLoadingSubsequent,
    handleSetReminder,
    handleCancelReminder,
  } = useTVReminderLogic({
    tvId,
    tvShowData: tvQuery.data,
    reminder: reminder || undefined,
    hasReminder,
    createReminderMutation,
    cancelReminderMutation,
    updateReminderMutation,
    requestPermission,
    onToast: handleToast,
  });

  // Progressive rendering: defer heavy component tree by one tick on cache hit
  const { isReady } = useProgressiveRender();

  // Filter out watched content - must be called before early returns (Rules of Hooks)
  const rawSimilarShows = similarQuery.items.slice(0, 10);
  const rawRecommendations = recommendationsQuery.items.slice(0, 10);
  const filteredSimilarShows = useContentFilter(rawSimilarShows);
  const filteredRecommendations = useContentFilter(rawRecommendations);

  if (!isReady || tvQuery.isLoading) {
    return <DetailScreenSkeleton />;
  }

  if (tvQuery.isError || !tvQuery.data) {
    return (
      <AppErrorState
        error={tvQuery.error}
        message={t('tvDetail.failedToLoad')}
        onRetry={() => {
          void tvQuery.refetch();
        }}
        onSecondaryAction={() => router.back()}
        secondaryActionLabel={t('common.goBack')}
      />
    );
  }

  const show = tvQuery.data;
  const displayShowTitle = getDisplayMediaTitle(show, !!preferences?.showOriginalTitles);
  // "Up Next" card: only for actively ongoing shows with a next episode being released.
  const upNextEpisode =
    (show.status === 'Returning Series' || show.status === 'In Production') &&
    show.next_episode_to_air?.air_date &&
    Number.isInteger(show.next_episode_to_air.season_number) &&
    Number.isInteger(show.next_episode_to_air.episode_number) &&
    show.next_episode_to_air.episode_number > 0
      ? show.next_episode_to_air
      : null;
  const cast = creditsQuery.data?.cast.slice(0, 10) || [];
  const creators = show.created_by || [];
  const videos = videosQuery.data || [];
  const trailer =
    videos.find((v) => v.type === 'Trailer' && v.official) ||
    videos.find((v) => v.type === 'Trailer') ||
    videos[0];
  const watchProviders = watchProvidersQuery.data;
  const watchProvidersLink = watchProvidersQuery.data?.link;
  const images = imagesQuery.data;
  const lightboxDisplayImages =
    images?.backdrops
      .slice(0, 10)
      .map((img) => getImageUrl(img.file_path, TMDB_IMAGE_SIZES.backdrop.large) || '') || [];
  const lightboxDownloadImages =
    images?.backdrops
      .slice(0, 10)
      .map((img) => getImageUrl(img.file_path, TMDB_IMAGE_SIZES.backdrop.original) || '') || [];
  const lightboxProfileBackgrounds =
    images?.backdrops
      .slice(0, 10)
      .map((img) => ({ path: img.file_path, kind: 'backdrop' as const })) || [];
  const reviews = reviewsQuery.data?.results.slice(0, 10) || [];

  const handleTrailerPress = () => {
    if (trailer) {
      setSelectedVideo(trailer);
      setTrailerModalVisible(true);
    }
  };

  const handleCastPress = (personId: number) => {
    navigateTo(`/person/${personId}`);
  };

  const handleShowPress = (id: number) => {
    navigateTo(`/tv/${id}`);
  };

  const handleSeasonsPress = (seasonNumber?: number) => {
    const path = `/tv/${tvId}/seasons${seasonNumber !== undefined ? `?season=${seasonNumber}` : ''}`;
    navigateTo(path);
  };

  const handleUpNextEpisodePress = (seasonNumber: number, episodeNumber: number) => {
    navigateTo(`/tv/${tvId}/season/${seasonNumber}/episode/${episodeNumber}`);
  };

  const handleCastViewAll = () => {
    navigateTo(`/tv/${tvId}/cast?title=${encodeURIComponent(displayShowTitle)}`);
  };

  const handlePhotosViewAll = () => {
    navigateTo(`/tv/${tvId}/photos?title=${encodeURIComponent(displayShowTitle)}`);
  };

  const handleVideosViewAll = () => {
    navigateTo(`/tv/${tvId}/videos?title=${encodeURIComponent(displayShowTitle)}`);
  };

  const handleSimilarViewAll = () => {
    navigateTo(`/tv/${tvId}/similar?title=${encodeURIComponent(displayShowTitle)}`);
  };

  const handleRecommendationsViewAll = () => {
    navigateTo(`/tv/${tvId}/recommendations?title=${encodeURIComponent(displayShowTitle)}`);
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      const [refreshedTv] = await Promise.all([
        tvQuery.refetch(),
        creditsQuery.refetch(),
        videosQuery.refetch(),
        similarQuery.refetch(),
        watchProvidersQuery.refetch(),
        imagesQuery.refetch(),
        ...(shouldLoadReviews ? [reviewsQuery.refetch()] : []),
        ...(shouldLoadRecommendations ? [recommendationsQuery.refetch()] : []),
      ]);

      // seasonQueries derives its season list from tvQuery data, so refreshing it
      // in parallel raced against the stale pre-refresh list. Drive it from the
      // seasons returned by the refresh instead. staleTime: 0 forces the fetch
      // through the otherwise-fresh (3h) cache.
      const refreshedSeasons = refreshedTv.data?.seasons ?? [];
      await queryClient.fetchQuery({
        queryKey: ['tv', tvId, 'all-seasons'],
        queryFn: () =>
          Promise.all(
            refreshedSeasons
              .filter((s) => s.season_number >= 0)
              .map((s) => tmdbApi.getSeasonDetails(tvId, s.season_number))
          ),
        staleTime: 0,
      });
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ headerShown: false }} />

      <AnimatedScrollHeader
        title={displayShowTitle}
        onBackPress={() => router.back()}
        scrollY={scrollY}
        rightAction={
          <HeaderIconButton onPress={() => setOpenWithDrawerVisible(true)}>
            <AppIcon icon={SquareArrowUpRightIcon} size={22} color={COLORS.white} />
          </HeaderIconButton>
        }
      />

      <Animated.ScrollView
        style={styles.scrollView}
        bounces={true}
        {...scrollViewProps}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={accentColor}
            colors={[accentColor]}
          />
        }
      >
        {/* Hero Section */}
        <TVHeroSection
          backdropPath={show.backdrop_path}
          posterPath={resolvedShowPosterPath}
          onBackPress={() => router.back()}
          onOpenWithPress={() => setOpenWithDrawerVisible(true)}
          onPosterPress={handlePosterPress}
        />

        {/* Content */}
        <View style={styles.content}>
          <TVMetaSection
            show={show}
            displayTitle={displayShowTitle}
            onSeasonsPress={() => handleSeasonsPress()}
            onShowToast={(msg) => toastRef.current?.show(msg)}
          />

          {/* Action buttons */}
          <MediaActionButtons
            onAddToList={() => {
              if (isAccountRequired()) {
                return;
              }
              addToListModalRef.current?.present();
            }}
            onRate={() => {
              if (isAccountRequired()) {
                return;
              }
              setRatingModalVisible(true);
            }}
            onReminder={
              show.status === 'Returning Series' ||
              show.status === 'In Production' ||
              show.status === 'Planned' ||
              show.status === 'Pilot'
                ? handleReminderPress
                : undefined
            }
            onNote={handleNotePress}
            onTrailer={handleTrailerPress}
            onShareCard={() =>
              openShareCard([
                {
                  kind: 'title',
                  title: displayShowTitle,
                  posterPath: resolvedShowPosterPath,
                  backdropPath: show.backdrop_path,
                  releaseYear: show.first_air_date?.split('-')[0] || '',
                  genres: show.genres?.map((g) => g.name) || [],
                  userRating,
                },
              ])
            }
            isInAnyList={isInAnyList}
            isLoadingLists={isLoadingLists}
            listIcon={listIcon}
            listColor={listColor}
            userRating={userRating}
            isLoadingRating={isLoadingRating}
            hasReminder={hasReminder}
            isLoadingReminder={isLoadingReminder}
            hasNote={hasNote}
            isLoadingNote={isLoadingNote || isOpeningNote}
            hasTrailer={!!trailer}
          />

          {/* Show-wide Mark as Watched / Unwatched entry point */}
          <TVShowWatchButton
            tvId={tvId}
            showName={show.name}
            showPosterPath={resolvedShowPosterPath ?? show.poster_path}
            showStatus={show.status}
            firstAirDate={show.first_air_date}
            voteAverage={show.vote_average}
            genreIds={show.genres?.map((g) => g.id) || []}
            seasonsWithEpisodes={seasonQueries.data ?? []}
            isLoadingSeasons={seasonQueries.isLoading}
            onShowToast={(msg) => toastRef.current?.show(msg)}
          />

          {userRating > 0 && <UserRating rating={userRating} />}

          {/* External Ratings (IMDb, Rotten Tomatoes, Metacritic) */}
          <ExternalRatingsSection
            ratings={externalRatings}
            isLoading={isLoadingExternalRatings}
            mediaType="tv"
            mediaId={tvId}
            title={show?.name ?? ''}
            year={show?.first_air_date?.split('-')[0] || null}
            imdbId={externalImdbId}
            onOpenLinkError={() => toastRef.current?.show(t('media.unableToOpenExternalLink'))}
          />

          <Text style={styles.sectionTitle}>{t('media.overview')}</Text>
          {isSpoilerProtectionOn ? (
            <BlurredText
              text={show.overview || t('media.noOverview')}
              style={styles.overview}
              readMoreStyle={styles.readMore}
              isBlurred={true}
            />
          ) : (
            <ExpandableText
              text={show.overview || t('media.noOverview')}
              style={styles.overview}
              readMoreStyle={styles.readMore}
            />
          )}

          <SectionSeparator />

          {/* Up Next Episode */}
          {upNextEpisode ? (
            <UpNextEpisodeSection
              episode={upNextEpisode}
              isSpoilerHidden={
                !isUpNextRevealed &&
                isEpisodeHidden(upNextEpisode.season_number, upNextEpisode.episode_number)
              }
              onRevealSpoiler={revealUpNext}
              onEpisodePress={handleUpNextEpisodePress}
            />
          ) : null}

          {/* Seasons Section */}
          {show.seasons && show.seasons.some((s) => s.season_number > 0) && (
            <>
              <SeasonsSection
                tvShowId={tvId}
                seasons={show.seasons.filter((s) => s.season_number > 0)}
                onSeasonPress={handleSeasonsPress}
                onSeasonLongPress={handleSeasonLongPress}
              />
              <SectionSeparator />
            </>
          )}

          {/* Creators Section */}
          <CreatorsSection
            creators={creators}
            onCreatorPress={(id) => navigateTo(`/person/${id}`)}
            onCreatorLongPress={handlePersonLongPress}
          />

          {creators.length > 0 && <SectionSeparator />}

          {/* Watch Providers */}
          <WatchProvidersSection watchProviders={watchProviders} link={watchProvidersLink} />

          {hasWatchProviders(watchProviders) && <SectionSeparator />}

          {/* Cast */}
          <CastSection
            cast={cast}
            onCastPress={handleCastPress}
            onCastLongPress={handlePersonLongPress}
            onViewAll={handleCastViewAll}
          />

          {cast.length > 0 && <SectionSeparator />}

          {/* Similar Shows */}
          <SimilarMediaSection
            mediaType="tv"
            items={filteredSimilarShows}
            onMediaPress={handleShowPress}
            onMediaLongPress={handleMediaLongPress}
            title={t('media.similarShows')}
            onViewAll={handleSimilarViewAll}
            preferOriginalTitles={!!preferences?.showOriginalTitles}
          />

          {filteredSimilarShows.length > 0 && <SectionSeparator />}

          {/* Photos */}
          {images && images.backdrops && images.backdrops.length > 0 && (
            <PhotosSection
              images={images.backdrops}
              onPhotoPress={(index) => {
                setLightboxIndex(index);
                setLightboxVisible(true);
              }}
              onViewAll={handlePhotosViewAll}
              viewAllStyle="text"
            />
          )}

          {images && images.backdrops && images.backdrops.length > 0 && <SectionSeparator />}

          {/* Videos */}
          <VideosSection
            videos={videos}
            onVideoPress={(video) => {
              setSelectedVideo(video);
              setTrailerModalVisible(true);
            }}
            onViewAll={handleVideosViewAll}
          />

          {videos.length > 0 && <SectionSeparator />}

          {/* Recommendations */}
          <RecommendationsSection
            mediaType="tv"
            items={filteredRecommendations}
            isLoading={recommendationsQuery.isLoading}
            isError={recommendationsQuery.isError}
            shouldLoad={shouldLoadRecommendations}
            onMediaPress={handleShowPress}
            onMediaLongPress={handleMediaLongPress}
            preferOriginalTitles={!!preferences?.showOriginalTitles}
            onLayout={() => {
              if (!shouldLoadRecommendations) {
                setShouldLoadRecommendations(true);
              }
            }}
            onViewAll={handleRecommendationsViewAll}
          />

          {filteredRecommendations.length > 0 && <SectionSeparator />}

          {/* Trakt Reviews */}
          <TraktReviewsSection
            isLoading={isLoadingTraktReviews}
            isError={isTraktReviewsError}
            reviews={traktReviews}
            shouldLoad={shouldLoadTraktReviews}
            onReviewPress={(review) => {
              openReview(review, traktReviews.map(traktToReview));
            }}
            onLayout={() => {
              if (!shouldLoadTraktReviews) {
                setShouldLoadTraktReviews(true);
              }
            }}
          />

          {!isLoadingTraktReviews && !isTraktReviewsError && traktReviews.length > 0 && (
            <SectionSeparator />
          )}

          {/* TMDB Reviews */}
          <ReviewsSection
            isLoading={reviewsQuery.isLoading}
            isError={reviewsQuery.isError}
            reviews={reviews}
            shouldLoad={shouldLoadReviews}
            onReviewPress={(review) => {
              openReview(review, reviews);
            }}
            onLayout={() => {
              if (!shouldLoadReviews) {
                setShouldLoadReviews(true);
              }
            }}
          />

          {!reviewsQuery.isLoading && !reviewsQuery.isError && reviews.length > 0 && (
            <SectionSeparator />
          )}

          {/* Details */}
          <MediaDetailsInfo media={show} type="tv" />
        </View>
      </Animated.ScrollView>

      <TrailerPlayer
        visible={trailerModalVisible}
        onClose={() => setTrailerModalVisible(false)}
        videoKey={selectedVideo?.key || trailer?.key || null}
        title={selectedVideo?.name || trailer?.name || show?.name}
      />

      <ImageLightbox
        visible={lightboxVisible}
        onClose={() => setLightboxVisible(false)}
        images={lightboxDisplayImages}
        downloadImages={lightboxDownloadImages}
        profileBackgrounds={lightboxProfileBackgrounds}
        onShowToast={(message) => toastRef.current?.show(message)}
        initialIndex={lightboxIndex}
      />

      <OpenWithDrawer
        visible={openWithDrawerVisible}
        onClose={() => setOpenWithDrawerVisible(false)}
        mediaId={tvId}
        mediaType="tv"
        title={displayShowTitle}
        year={show.first_air_date?.split('-')[0] || null}
        onShowToast={(message) => toastRef.current?.show(message)}
      />

      {show && (
        <>
          <AddToListModal
            ref={addToListModalRef}
            mediaItem={{
              id: show.id,
              title: show.name,
              poster_path: show.poster_path,
              media_type: 'tv',
              vote_average: show.vote_average,
              release_date: show.first_air_date,
              genre_ids: show.genres?.map((g) => g.id) || [],
              ...(show.episode_run_time?.[0] != null && show.episode_run_time[0] > 0
                ? { runtimeMinutes: show.episode_run_time[0] }
                : {}),
            }}
            onShowToast={showToastWithAction}
            showNotInterested
          />
          <RatingModal
            visible={ratingModalVisible}
            onClose={() => setRatingModalVisible(false)}
            mediaId={show.id}
            mediaType="tv"
            initialRating={userRating}
            onRatingSuccess={() => {}}
            onShowToast={(message) => toastRef.current?.show(message)}
            autoAddOptions={{
              mediaMetadata: {
                title: show.name,
                poster_path: show.poster_path,
                vote_average: show.vote_average,
                release_date: show.first_air_date || '',
                genre_ids: show.genres?.map((g) => g.id),
              },
            }}
          />
          <TVReminderModal
            visible={reminderModalVisible}
            onClose={() => setReminderModalVisible(false)}
            tvTitle={displayShowTitle}
            nextEpisode={effectiveNextEpisode}
            originalNextEpisode={originalNextEpisode}
            isUsingSubsequentEpisode={isUsingSubsequent}
            isLoadingSubsequentEpisode={isLoadingSubsequent}
            nextSeasonAirDate={nextSeasonAirDate}
            nextSeasonNumber={nextSeasonNumber}
            currentTiming={reminder?.reminderTiming}
            currentFrequency={reminder?.tvFrequency}
            currentNextEpisode={reminder?.nextEpisode}
            hasReminder={hasReminder}
            onSetReminder={handleSetReminder}
            onCancelReminder={handleCancelReminder}
            onShowToast={(message) => toastRef.current?.show(message)}
            onBeforeSet={handleBeforeSetReminder}
            calendarEvents={{
              episode: effectiveNextEpisode?.airDate
                ? buildEpisodeCalendarEvent(
                    {
                      showName: displayShowTitle,
                      seasonNumber: effectiveNextEpisode.seasonNumber,
                      episodeNumber: effectiveNextEpisode.episodeNumber,
                      episodeName: effectiveNextEpisode.episodeName,
                      airDate: effectiveNextEpisode.airDate,
                      hideEpisodeName: isEpisodeHidden(
                        effectiveNextEpisode.seasonNumber,
                        effectiveNextEpisode.episodeNumber
                      ),
                    },
                    t
                  )
                : null,
              seasonPremiere:
                nextSeasonAirDate && nextSeasonNumber
                  ? buildSeasonPremiereCalendarEvent(
                      {
                        showName: displayShowTitle,
                        seasonNumber: nextSeasonNumber,
                        airDate: nextSeasonAirDate,
                      },
                      t
                    )
                  : null,
            }}
          />
          <NoteModal ref={noteSheetRef} />
          <ListActionsModal ref={personFavoriteSheetRef} actions={personFavoriteActions} />
        </>
      )}
      <Toast ref={toastRef} />

      {/* AddToListModal for a long-pressed season card */}
      {seasonForList && (
        <AddToListModal
          ref={seasonAddToListModalRef}
          mediaItem={seasonForList}
          onShowToast={showToastWithAction}
          onDismiss={handleCloseSeasonAddToList}
        />
      )}

      {/* AddToListModal for long-pressed similar/recommended media */}
      {selectedSimilarMediaItem && (
        <AddToListModal
          ref={similarMediaModalRef}
          mediaItem={selectedSimilarMediaItem}
          onShowToast={showToastWithAction}
          showNotInterested
        />
      )}
    </View>
  );
}
