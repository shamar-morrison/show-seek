import { useSpoilerProtection } from '@/src/hooks/useSpoilerProtection';
import { getImageUrl, TMDB_IMAGE_SIZES, tmdbApi, type Video } from '@/src/api/tmdb';
import AddToListModal, { AddToListModalRef } from '@/src/components/AddToListModal';
import { CastSection } from '@/src/components/detail/CastSection';
import { CollectionSection } from '@/src/components/detail/CollectionSection';
import { DetailScreenSkeleton } from '@/src/components/detail/DetailScreenSkeleton';
import { useDetailStyles } from '@/src/components/detail/detailStyles';
import { DirectorsSection } from '@/src/components/detail/DirectorsSection';
import { ExternalRatingsSection } from '@/src/components/detail/ExternalRatingsSection';
import { MarkAsWatchedButton } from '@/src/components/detail/MarkAsWatchedButton';
import { MediaActionButtons } from '@/src/components/detail/MediaActionButtons';
import { MediaDetailsInfo } from '@/src/components/detail/MediaDetailsInfo';
import ListActionsModal from '@/src/components/ListActionsModal';
import { useOpenShareCard } from '@/src/hooks/useOpenShareCard';
import { usePersonFavoriteSheet } from '@/src/hooks/usePersonFavoriteSheet';
import OpenWithDrawer from '@/src/components/detail/OpenWithDrawer';
import { GenrePills } from '@/src/components/detail/GenrePills';
import { PhotosSection } from '@/src/components/detail/PhotosSection';
import { RecommendationsSection } from '@/src/components/detail/RecommendationsSection';
import { ReviewsSection } from '@/src/components/detail/ReviewsSection';
import { SimilarMediaSection } from '@/src/components/detail/SimilarMediaSection';
import { TraktReviewsSection } from '@/src/components/detail/TraktReviewsSection';
import { VideosSection } from '@/src/components/detail/VideosSection';
import { WatchProvidersSection } from '@/src/components/detail/WatchProvidersSection';
import type { Review } from '@/src/components/detail/types';
import ImageLightbox from '@/src/components/ImageLightbox';
import MarkAsWatchedModal from '@/src/components/MarkAsWatchedModal';
import NoteModal, { NoteModalRef } from '@/src/components/NotesModal';
import RatingModal from '@/src/components/RatingModal';
import ReminderModal from '@/src/components/ReminderModal';
import { AnimatedScrollHeader } from '@/src/components/ui/AnimatedScrollHeader';
import { BlurredText } from '@/src/components/ui/BlurredText';
import { ExpandableText } from '@/src/components/ui/ExpandableText';
import { HeaderIconButton } from '@/src/components/ui/HeaderIconButton';
import { MediaImage } from '@/src/components/ui/MediaImage';
import { OpenWithButton } from '@/src/components/ui/OpenWithButton';
import { SectionSeparator } from '@/src/components/ui/SectionSeparator';
import AppErrorState from '@/src/components/ui/AppErrorState';
import Toast, { ToastAction, ToastRef } from '@/src/components/ui/Toast';
import UserRating from '@/src/components/UserRating';
import TrailerPlayer from '@/src/components/VideoPlayerModal';
import {
  WatchHistoryActionsModal,
  type WatchHistoryActionsModalRef,
} from '@/src/components/WatchHistoryActionsModal';
import { MAX_FREE_ITEMS_PER_LIST } from '@/src/constants/lists';
import { LIST_MEMBERSHIP_INDEX_QUERY_KEY } from '@/src/constants/queryKeys';
import { ACTIVE_OPACITY, COLORS } from '@/src/constants/theme';
import { useAccentColor } from '@/src/context/AccentColorProvider';
import { useAuth } from '@/src/context/auth';
import { buildMovieCalendarEvent } from '@/src/utils/phoneCalendar';
import { usePremium } from '@/src/context/PremiumContext';
import { useRegion } from '@/src/context/RegionProvider';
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
import {
  createWatchId,
  useAddWatch,
  useDeleteWatch,
  useClearWatches,
  useWatchedMovies,
} from '@/src/hooks/useWatchedMovies';
import { collectionTrackingService } from '@/src/services/CollectionTrackingService';
import { listService as movieListService, type ListMediaItem } from '@/src/services/ListService';
import { findListItemByRef } from '@/src/utils/listItemKeys';
import { showUndoToast } from '@/src/utils/undoToast';
import { ReminderTiming } from '@/src/types/reminder';
import { formatTmdbDate, parseTmdbDate } from '@/src/utils/dateUtils';
import { getLanguageName } from '@/src/utils/languages';
import { getListMembershipIcon } from '@/src/utils/listIcons';
import { getDisplayMediaTitle } from '@/src/utils/mediaTitle';
import { getRegionalReleaseDate, hasWatchProviders } from '@/src/utils/mediaUtils';
import { setReviewQueue, traktToReview, type QueuedReview } from '@/src/utils/reviewQueue';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { AppIcon } from '@/src/components/ui/AppIcon';
import {
  ArrowLeft01Icon,
  Calendar03Icon,
  Clock01Icon,
  Globe02Icon,
  SquareArrowUpRightIcon,
  StarIcon,
} from '@hugeicons/core-free-icons';
import React, { useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Animated, RefreshControl, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

// Check if a movie can have a reminder (has a future release date)
const canShowReminder = (releaseDate: string | null | undefined): boolean => {
  if (!releaseDate) return false;

  const release = parseTmdbDate(releaseDate);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return release >= today;
};

// Helper to auto-add movie to "Already Watched" list
const tryAutoAddToAlreadyWatched = async (params: {
  movieId: number;
  movie: {
    title: string;
    poster_path: string | null;
    vote_average: number;
    genres?: { id: number }[];
  };
  releaseDate: string | null | undefined;
  runtime: number | null | undefined;
  membership: Record<string, boolean>;
  lists: { id: string; items?: Record<string, unknown> }[] | undefined;
  isPremium: boolean;
  t: (key: string) => string;
}) => {
  const { movieId, movie, releaseDate, runtime, membership, lists, isPremium, t } = params;
  const isNotInAlreadyWatched = !membership['already-watched'];

  if (!isNotInAlreadyWatched) return false;

  // Check list limit for free users before auto-adding
  const alreadyWatchedList = lists?.find((l) => l.id === 'already-watched');
  const currentCount = alreadyWatchedList ? Object.keys(alreadyWatchedList.items || {}).length : 0;

  if (!isPremium && currentCount >= MAX_FREE_ITEMS_PER_LIST) {
    console.log('[MovieDetailScreen] Skipping auto-add: list limit reached for free user');
    return false;
  }

  try {
    const { listService } = await import('../services/ListService');
    await listService.addToList(
      'already-watched',
      {
        id: movieId,
        title: movie.title,
        poster_path: movie.poster_path,
        media_type: 'movie',
        vote_average: movie.vote_average,
        release_date: releaseDate || '',
        genre_ids: movie.genres?.map((g) => g.id),
        ...(runtime != null && runtime > 0 ? { runtimeMinutes: runtime } : {}),
      },
      t('lists.alreadyWatched')
    );

    console.log('[MovieDetailScreen] Auto-added to Already Watched list:', movie.title);
    return true;
  } catch (autoAddError) {
    console.error('[MovieDetailScreen] Auto-add to Already Watched failed:', autoAddError);
    return false;
  }
};

// Helper to auto-remove movie from "Should Watch" list
const tryAutoRemoveFromShouldWatch = async (params: {
  movieId: number;
  movieTitle?: string;
  membership: Record<string, boolean>;
}) => {
  const { movieId, movieTitle, membership } = params;
  const isInShouldWatch = membership.watchlist === true;

  if (!isInShouldWatch) return false;

  try {
    const { listService } = await import('@/src/services/ListService');
    await listService.removeFromList('watchlist', { id: movieId, media_type: 'movie' });

    console.log('[MovieDetailScreen] Auto-removed from Should Watch list:', movieTitle ?? movieId);
    return true;
  } catch (autoRemoveError) {
    console.error('[MovieDetailScreen] Auto-remove from Should Watch failed:', autoRemoveError);
    return false;
  }
};

export default function MovieDetailScreen() {
  const styles = useDetailStyles();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const userId = user?.uid;
  const { id } = useLocalSearchParams();
  const router = useRouter();
  const currentTab = useCurrentTab();
  const { t } = useTranslation();
  const { accentColor } = useAccentColor();
  const movieId = Number(id);
  const { region } = useRegion();
  const [trailerModalVisible, setTrailerModalVisible] = useState(false);
  const [selectedVideo, setSelectedVideo] = useState<Video | null>(null);
  const [lightboxVisible, setLightboxVisible] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState(0);
  const addToListModalRef = useRef<AddToListModalRef>(null);
  const noteSheetRef = useRef<NoteModalRef>(null);
  const watchHistoryModalRef = useRef<WatchHistoryActionsModalRef>(null);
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
  const [shouldLoadCollections, setShouldLoadCollections] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [watchedModalVisible, setWatchedModalVisible] = useState(false);
  const openShareCard = useOpenShareCard();
  const [openWithDrawerVisible, setOpenWithDrawerVisible] = useState(false);
  const [isSavingWatch, setIsSavingWatch] = useState(false);
  const toastRef = React.useRef<ToastRef>(null);
  const showToastWithAction = useCallback((message: string, action?: ToastAction) => {
    toastRef.current?.show(message, { action });
  }, []);
  const { scrollY, scrollViewProps } = useAnimatedScrollHeader();
  const isAccountRequired = useAccountRequired();

  // Long-press handler for similar/recommended media
  const {
    handleLongPress: handleMediaLongPress,
    addToListModalRef: similarMediaModalRef,
    selectedMediaItem: selectedSimilarMediaItem,
  } = useDetailLongPress('movie');

  // External ratings (IMDb, RT, Metacritic)
  const {
    ratings: externalRatings,
    imdbId: externalImdbId,
    isLoading: isLoadingExternalRatings,
  } = useExternalRatings('movie', movieId);

  const { membership, isLoading: isLoadingLists } = useMediaLists(movieId, 'movie');
  const { data: lists } = useLists();
  const { isPremium } = usePremium();
  const { userRating, isLoading: isLoadingRating } = useMediaRating(movieId, 'movie');
  const { preferences } = usePreferences();
  const { enabled: isSpoilerProtectionOn } = useSpoilerProtection();
  const { resolvePosterPath } = usePosterOverrides();
  const listIds = Object.keys(membership);
  const isInAnyList = listIds.length > 0;
  const listMembershipIcon = getListMembershipIcon(listIds, accentColor);
  const listIcon = listMembershipIcon?.icon;
  const listColor = listMembershipIcon?.color;

  const {
    reminder,
    hasReminder,
    isLoading: isLoadingReminder,
  } = useMediaReminder(movieId, 'movie');
  const {
    note,
    hasNote,
    isLoading: isLoadingNote,
    ensureNoteLoadedForEdit,
  } = useMediaNote('movie', movieId);
  const canCreateNote = useCanCreateNote();
  const { requestPermission } = useNotificationPermissions();
  const createReminderMutation = useCreateReminder();
  const cancelReminderMutation = useCancelReminder();
  const updateReminderMutation = useUpdateReminder();
  const canCreateReminder = useCanCreateReminder();

  // Watched movies feature
  const { count: watchCount, isLoading: isLoadingWatched } = useWatchedMovies(movieId);
  const addWatchMutation = useAddWatch(movieId);
  const clearWatchesMutation = useClearWatches(movieId);
  const deleteWatchMutation = useDeleteWatch(movieId);

  // Trakt reviews
  const {
    reviews: traktReviews,
    isLoading: isLoadingTraktReviews,
    isError: isTraktReviewsError,
  } = useTraktReviews(movieId, 'movie', shouldLoadTraktReviews);

  const movieQuery = useQuery({
    queryKey: ['movie', movieId],
    queryFn: () => tmdbApi.getMovieDetails(movieId),
    enabled: !!movieId,
  });

  useRefreshListItemRating({
    mediaType: 'movie',
    mediaId: movieId,
    rating: movieQuery.data?.vote_average,
    lists,
  });

  const creditsQuery = useQuery({
    queryKey: ['movie', movieId, 'credits'],
    queryFn: () => tmdbApi.getMovieCredits(movieId),
    enabled: !!movieId,
  });

  const videosQuery = useQuery({
    queryKey: ['movie', movieId, 'videos'],
    queryFn: () => tmdbApi.getMovieVideos(movieId),
    enabled: !!movieId,
  });

  // "More like this" (TMDB Discover by shared genres and keywords), shared with its See All.
  const similarQuery = useMoreTitles('similar', 'movie', movieId);

  const watchProvidersQuery = useQuery({
    queryKey: ['movie', movieId, 'watch-providers'],
    queryFn: () => tmdbApi.getMovieWatchProviders(movieId),
    enabled: !!movieId,
  });

  const imagesQuery = useQuery({
    queryKey: ['movie', movieId, 'images'],
    queryFn: () => tmdbApi.getMovieImages(movieId),
    enabled: !!movieId,
  });

  const reviewsQuery = useQuery({
    queryKey: ['movie', movieId, 'reviews'],
    queryFn: () => tmdbApi.getMovieReviews(movieId),
    enabled: !!movieId && shouldLoadReviews,
  });

  const recommendationsQuery = useMoreTitles('recommendations', 'movie', movieId, {
    enabled: shouldLoadRecommendations,
  });
  const movieData = movieQuery.data;
  const resolvedMoviePosterPath = movieData
    ? resolvePosterPath('movie', movieData.id, movieData.poster_path)
    : null;
  const buildNotePresentParams = useCallback(
    (initialNote?: string) => ({
      mediaType: 'movie' as const,
      mediaId: movieId,
      posterPath: resolvedMoviePosterPath,
      mediaTitle: movieData?.title ?? '',
      originalTitle: movieData?.original_title,
      initialNote,
    }),
    [movieData?.original_title, movieData?.title, movieId, resolvedMoviePosterPath]
  );
  const { handleNotePress, isOpeningNote } = useNotePress({
    note,
    noteExists: hasNote,
    ensureNoteLoadedForEdit,
    beforeCreate: useCallback(
      () => canCreateNote({ mediaType: 'movie', mediaId: movieId }),
      [canCreateNote, movieId]
    ),
    isAccountRequired,
    noteSheetRef,
    buildPresentParams: buildNotePresentParams,
    onLoadError: useCallback((error: unknown) => {
      console.error('[MovieDetailScreen] Failed to load note before opening editor:', error);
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
    navigateTo(`/movie/${movieId}/poster-picker`);
  }, [isAccountRequired, movieId, navigateTo]);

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
    return canCreateReminder({ mediaType: 'movie', mediaId: movieId });
  }, [canCreateReminder, isAccountRequired, movieId]);

  // Progressive rendering: defer heavy component tree by one tick on cache hit
  const { isReady } = useProgressiveRender();

  // Filter out watched content - must be called before early returns (Rules of Hooks)
  const rawSimilarMovies = similarQuery.items.slice(0, 10);
  const rawRecommendations = recommendationsQuery.items.slice(0, 10);
  const filteredSimilarMovies = useContentFilter(rawSimilarMovies);
  const filteredRecommendations = useContentFilter(rawRecommendations);

  if (!isReady || movieQuery.isLoading) {
    return <DetailScreenSkeleton />;
  }

  if (movieQuery.isError || !movieQuery.data) {
    return (
      <AppErrorState
        error={movieQuery.error}
        message={t('movieDetail.failedToLoad')}
        onRetry={() => {
          void movieQuery.refetch();
        }}
        onSecondaryAction={() => router.back()}
        secondaryActionLabel={t('common.goBack')}
        accentColor={accentColor}
      />
    );
  }

  const movie = movieQuery.data;
  const displayMovieTitle = getDisplayMediaTitle(movie, !!preferences?.showOriginalTitles);
  // Get region-specific release date
  const displayReleaseDate = getRegionalReleaseDate(movie, region);

  const cast = creditsQuery.data?.cast.slice(0, 10) || [];
  const directors = creditsQuery.data?.crew.filter((c) => c.job === 'Director') || [];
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

  const backdropUrl = getImageUrl(movie.backdrop_path, TMDB_IMAGE_SIZES.backdrop.medium);
  const posterUrl = getImageUrl(resolvedMoviePosterPath, TMDB_IMAGE_SIZES.poster.medium);

  const formatRuntime = (minutes: number | null) => {
    if (!minutes) return t('common.notAvailable');
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return `${h}h ${m}m`;
  };

  const handleTrailerPress = () => {
    if (trailer) {
      setSelectedVideo(trailer);
      setTrailerModalVisible(true);
    }
  };

  const handleCastPress = (personId: number) => {
    navigateTo(`/person/${personId}`);
  };

  const handleMoviePress = (id: number) => {
    navigateTo(`/movie/${id}`);
  };

  const handleCollectionPress = (collectionId: number) => {
    navigateTo(`/collection/${collectionId}`);
  };

  const handleCastViewAll = () => {
    navigateTo(`/movie/${movieId}/cast?title=${encodeURIComponent(displayMovieTitle)}`);
  };

  const handlePhotosViewAll = () => {
    navigateTo(`/movie/${movieId}/photos?title=${encodeURIComponent(displayMovieTitle)}`);
  };

  const handleVideosViewAll = () => {
    navigateTo(`/movie/${movieId}/videos?title=${encodeURIComponent(displayMovieTitle)}`);
  };

  const handleSimilarViewAll = () => {
    navigateTo(`/movie/${movieId}/similar?title=${encodeURIComponent(displayMovieTitle)}`);
  };

  const handleRecommendationsViewAll = () => {
    navigateTo(`/movie/${movieId}/recommendations?title=${encodeURIComponent(displayMovieTitle)}`);
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        movieQuery.refetch(),
        creditsQuery.refetch(),
        videosQuery.refetch(),
        similarQuery.refetch(),
        watchProvidersQuery.refetch(),
        imagesQuery.refetch(),
        ...(shouldLoadReviews ? [reviewsQuery.refetch()] : []),
        ...(shouldLoadRecommendations ? [recommendationsQuery.refetch()] : []),
      ]);
    } finally {
      setRefreshing(false);
    }
  };

  const handleSetReminder = async (timing: ReminderTiming) => {
    // Request permission first
    const hasPermission = await requestPermission();
    if (!hasPermission) {
      throw new Error(t('reminder.permissionRequired'));
    }

    if (!displayReleaseDate) {
      throw new Error(t('reminder.noReleaseDate'));
    }

    if (hasReminder && reminder) {
      // Update existing reminder
      await updateReminderMutation.mutateAsync({
        reminderId: reminder.id,
        timing,
      });
    } else {
      // Create new reminder
      await createReminderMutation.mutateAsync({
        mediaId: movieId,
        mediaType: 'movie',
        title: movie.title,
        posterPath: movie.poster_path,
        releaseDate: displayReleaseDate,
        reminderTiming: timing,
      });
    }
  };

  const handleCancelReminder = async () => {
    if (!reminder) return;
    await cancelReminderMutation.mutateAsync(reminder.id);
  };

  /** Runs the lists and collections side of a watch; returns what it changed, for Undo. */
  const runPostWatchActions = async (
    isFirstWatch: boolean
  ): Promise<{ addedToAlreadyWatched: boolean; removedFromShouldWatch: ListMediaItem | null }> => {
    let didMutateLists = false;
    let addedToAlreadyWatched = false;
    let removedFromShouldWatch: ListMediaItem | null = null;

    // Update collection tracking if movie belongs to a tracked collection.
    if (movie?.belongs_to_collection) {
      try {
        await collectionTrackingService.addWatchedMovie(movie.belongs_to_collection.id, movieId);
        await queryClient.invalidateQueries({ queryKey: ['collectionTracking'] });
      } catch (collectionError) {
        // Silent fail - collection might not be tracked
        console.log('[MovieDetailScreen] Collection tracking update skipped:', collectionError);
      }
    }

    // Auto-add to "Already Watched" list on first watch.
    if (isFirstWatch && preferences?.autoAddToAlreadyWatched && movie) {
      addedToAlreadyWatched = await tryAutoAddToAlreadyWatched({
        movieId,
        movie,
        releaseDate: displayReleaseDate || movie.release_date,
        runtime: movie.runtime,
        membership,
        lists,
        isPremium,
        t,
      });
      didMutateLists = addedToAlreadyWatched || didMutateLists;
    }

    // Auto-remove from "Should Watch" list on any successful watch action.
    if (preferences?.autoRemoveFromShouldWatch) {
      // The entry as it was, so Undo can put it back with its date.
      const shouldWatchEntry =
        findListItemByRef(lists?.find((list) => list.id === 'watchlist')?.items, {
          id: movieId,
          media_type: 'movie',
        }) ?? null;
      const removed = await tryAutoRemoveFromShouldWatch({
        movieId,
        movieTitle: movie?.title,
        membership,
      });
      if (removed) removedFromShouldWatch = shouldWatchEntry;
      didMutateLists = removed || didMutateLists;
    }

    if (didMutateLists && userId) {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['lists', userId] }),
        queryClient.invalidateQueries({
          queryKey: [LIST_MEMBERSHIP_INDEX_QUERY_KEY, userId],
          refetchType: 'active',
        }),
      ]);
    }
    return { addedToAlreadyWatched, removedFromShouldWatch };
  };

  /**
   * Marks the movie watched, then offers Undo: deleting the watch (which also takes it out of
   * tracked collections when it was the only one) and putting its lists back.
   */
  const saveWatchWithUndo = async (watchedAt: Date) => {
    const isFirstWatch = watchCount === 0;
    const watchId = createWatchId();
    await addWatchMutation.mutateAsync({ watchedAt, watchId });
    const changes = await runPostWatchActions(isFirstWatch);

    showUndoToast(
      toastRef.current,
      t('library.markedAsWatched'),
      async () => {
        try {
          await deleteWatchMutation.mutateAsync(watchId);
          if (changes.addedToAlreadyWatched) {
            await movieListService.removeFromList('already-watched', {
              id: movieId,
              media_type: 'movie',
            });
          }
          if (changes.removedFromShouldWatch) {
            const { addedAt, ...entry } = changes.removedFromShouldWatch;
            await movieListService.addToList('watchlist', entry, undefined, { addedAt });
          }
        } finally {
          if (userId) {
            await Promise.all([
              queryClient.invalidateQueries({ queryKey: ['lists', userId] }),
              queryClient.invalidateQueries({
                queryKey: [LIST_MEMBERSHIP_INDEX_QUERY_KEY, userId],
                refetchType: 'active',
              }),
              queryClient.invalidateQueries({ queryKey: ['collectionTracking'] }),
            ]);
          }
        }
      },
      t
    );
  };

  // Handle marking the movie as watched with a specific date
  const handleMarkAsWatched = (date: Date) => saveWatchWithUndo(date);

  // Handle clearing all watch history
  const handleClearWatches = async () => {
    await clearWatchesMutation.mutateAsync();
  };

  // Handle button press - either show modal or quick mark based on preference
  const handleWatchedButtonPress = () => {
    if (isAccountRequired()) {
      return;
    }

    if (preferences?.quickMarkAsWatched) {
      // Quick mark: save immediately with current time
      setIsSavingWatch(true);
      (async () => {
        try {
          await saveWatchWithUndo(new Date());
        } catch (error) {
          toastRef.current?.show(error instanceof Error ? error.message : t('errors.saveFailed'));
        } finally {
          setIsSavingWatch(false);
        }
      })();
    } else {
      // Show modal for date selection
      setWatchedModalVisible(true);
    }
  };

  // Handle long-press on watched button to show history actions
  const handleWatchedButtonLongPress = () => {
    if (isAccountRequired()) {
      return;
    }

    if (watchCount > 0) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      watchHistoryModalRef.current?.present();
    }
  };

  // Handle view history action from modal
  // Note: Modal already dismisses itself before calling this callback
  const handleViewWatchHistory = () => {
    navigateTo(`/movie/${movieId}/watch-history?title=${encodeURIComponent(displayMovieTitle)}`);
  };

  // Handle clear history action from modal
  // Note: Modal already dismisses itself before calling this callback
  const handleClearHistoryFromModal = () => {
    Alert.alert(t('watched.clearWatchHistoryTitle'), t('watched.clearWatchHistoryMessage'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.clearAll'),
        style: 'destructive',
        onPress: async () => {
          try {
            await handleClearWatches();
            toastRef.current?.show(t('watched.watchHistoryCleared'));
          } catch (error) {
            toastRef.current?.show(
              error instanceof Error ? error.message : t('watched.failedToClear')
            );
          }
        },
      },
    ]);
  };

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ headerShown: false }} />

      <AnimatedScrollHeader
        title={displayMovieTitle}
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
        <View style={styles.heroContainer}>
          <MediaImage source={{ uri: backdropUrl }} style={styles.backdrop} contentFit="cover" />
          <LinearGradient colors={['transparent', COLORS.background]} style={styles.gradient} />

          <SafeAreaView style={styles.headerSafe} edges={['top']}>
            <TouchableOpacity
              style={styles.headerButton}
              onPress={() => router.back()}
              activeOpacity={ACTIVE_OPACITY}
            >
              <AppIcon icon={ArrowLeft01Icon} size={22} color={COLORS.white} />
            </TouchableOpacity>
          </SafeAreaView>

          <OpenWithButton onPress={() => setOpenWithDrawerVisible(true)} />

          <TouchableOpacity
            testID="movie-poster-touchable"
            style={styles.posterContainer}
            activeOpacity={ACTIVE_OPACITY}
            onPress={handlePosterPress}
          >
            <MediaImage source={{ uri: posterUrl }} style={styles.poster} contentFit="cover" />
          </TouchableOpacity>
        </View>

        {/* Content */}
        <View style={styles.content}>
          <TouchableOpacity
            activeOpacity={1}
            onLongPress={async () => {
              await Clipboard.setStringAsync(displayMovieTitle);
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              toastRef.current?.show(t('common.copiedToClipboard'));
            }}
          >
            <Text style={styles.title}>{displayMovieTitle}</Text>
          </TouchableOpacity>

          <View style={styles.metaContainer}>
            <View style={styles.metaItem}>
              <AppIcon icon={Calendar03Icon} size={14} color={COLORS.textSecondary} />
              <Text style={styles.metaText}>
                {displayReleaseDate
                  ? formatTmdbDate(displayReleaseDate, {
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric',
                    })
                  : t('common.unknown')}
              </Text>
            </View>
            <View style={styles.metaItem}>
              <AppIcon icon={Clock01Icon} size={14} color={COLORS.textSecondary} />
              <Text style={styles.metaText}>{formatRuntime(movie.runtime)}</Text>
            </View>
            <View style={styles.metaItem}>
              <AppIcon icon={StarIcon} size={14} color={COLORS.warning} fill={COLORS.warning} />
              <Text style={[styles.metaText, { color: COLORS.warning }]}>
                {movie.vote_average.toFixed(1)}
              </Text>
            </View>
            {movie.original_language !== 'en' && (
              <View style={styles.metaItem}>
                <AppIcon icon={Globe02Icon} size={14} color={COLORS.textSecondary} />
                <Text style={styles.metaText}>{getLanguageName(movie.original_language)}</Text>
              </View>
            )}
          </View>

          <GenrePills genres={movie.genres} mediaType="movie" />

          {/* Action Buttons */}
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
            onReminder={canShowReminder(displayReleaseDate) ? handleReminderPress : undefined}
            onNote={handleNotePress}
            onTrailer={handleTrailerPress}
            onShareCard={() =>
              openShareCard([
                {
                  kind: 'title',
                  title: displayMovieTitle,
                  posterPath: resolvedMoviePosterPath,
                  backdropPath: movie.backdrop_path,
                  releaseYear: (displayReleaseDate || movie.release_date)?.split('-')[0] || '',
                  genres: movie.genres?.map((g) => g.name) || [],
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

          {/* Mark as Watched Button - Movie only */}
          <MarkAsWatchedButton
            watchCount={watchCount}
            isLoading={isLoadingWatched || isSavingWatch}
            onPress={handleWatchedButtonPress}
            onLongPress={handleWatchedButtonLongPress}
            disabled={isSavingWatch}
          />

          {userRating > 0 && <UserRating rating={userRating} />}

          {/* External Ratings (IMDb, Rotten Tomatoes, Metacritic) */}
          <ExternalRatingsSection
            ratings={externalRatings}
            isLoading={isLoadingExternalRatings}
            mediaType="movie"
            mediaId={movieId}
            title={movie?.title ?? ''}
            year={(displayReleaseDate || movie?.release_date)?.split('-')[0] || null}
            imdbId={externalImdbId}
            onOpenLinkError={() => toastRef.current?.show(t('media.unableToOpenExternalLink'))}
          />

          <Text style={[styles.sectionTitle]}>{t('media.overview')}</Text>
          {isSpoilerProtectionOn ? (
            <BlurredText
              text={movie.overview || t('media.noOverview')}
              style={styles.overview}
              readMoreStyle={styles.readMore}
              isBlurred={true}
            />
          ) : (
            <ExpandableText
              text={movie.overview || t('media.noOverview')}
              style={styles.overview}
              readMoreStyle={styles.readMore}
            />
          )}

          <SectionSeparator />

          {/* Directors Section */}
          <DirectorsSection
            directors={directors}
            onDirectorPress={(id) => navigateTo(`/person/${id}`)}
            onDirectorLongPress={handlePersonLongPress}
          />

          {directors.length > 0 && <SectionSeparator />}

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

          {/* Similar Movies */}
          <SimilarMediaSection
            mediaType="movie"
            items={filteredSimilarMovies}
            onMediaPress={handleMoviePress}
            onMediaLongPress={handleMediaLongPress}
            title={t('media.similarMovies')}
            onViewAll={handleSimilarViewAll}
            preferOriginalTitles={!!preferences?.showOriginalTitles}
          />

          {filteredSimilarMovies.length > 0 && <SectionSeparator />}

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
            mediaType="movie"
            items={filteredRecommendations}
            isLoading={recommendationsQuery.isLoading}
            isError={recommendationsQuery.isError}
            shouldLoad={shouldLoadRecommendations}
            onMediaPress={handleMoviePress}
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

          {/* Collections */}
          {movie.belongs_to_collection && (
            <>
              <CollectionSection
                collection={movie.belongs_to_collection}
                shouldLoad={shouldLoadCollections}
                onCollectionPress={handleCollectionPress}
                onLayout={() => {
                  if (!shouldLoadCollections) {
                    setShouldLoadCollections(true);
                  }
                }}
              />
              <SectionSeparator />
            </>
          )}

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
          <MediaDetailsInfo media={movie} type="movie" />
        </View>
      </Animated.ScrollView>

      <TrailerPlayer
        visible={trailerModalVisible}
        onClose={() => setTrailerModalVisible(false)}
        videoKey={selectedVideo?.key || trailer?.key || null}
        title={selectedVideo?.name || trailer?.name || movie?.title}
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
        mediaId={movieId}
        mediaType="movie"
        title={displayMovieTitle}
        year={(displayReleaseDate || movie.release_date)?.split('-')[0] || null}
        onShowToast={(message) => toastRef.current?.show(message)}
      />

      {movie && (
        <>
          <AddToListModal
            ref={addToListModalRef}
            mediaItem={{
              id: movie.id,
              title: movie.title,
              poster_path: movie.poster_path,
              media_type: 'movie',
              vote_average: movie.vote_average,
              release_date: displayReleaseDate || movie.release_date,
              genre_ids: movie.genres?.map((g) => g.id) || [],
              ...(movie.runtime != null && movie.runtime > 0
                ? { runtimeMinutes: movie.runtime }
                : {}),
            }}
            onShowToast={showToastWithAction}
            showNotInterested
          />
          <RatingModal
            visible={ratingModalVisible}
            onClose={() => setRatingModalVisible(false)}
            mediaId={movie.id}
            mediaType="movie"
            initialRating={userRating}
            onRatingSuccess={() => {}}
            onShowToast={(message) => toastRef.current?.show(message)}
            autoAddOptions={{
              shouldAutoAdd: preferences?.autoAddToAlreadyWatched,
              shouldAutoRemoveFromShouldWatch: preferences?.autoRemoveFromShouldWatch,
              listMembership: membership,
              mediaMetadata: {
                title: movie.title,
                poster_path: movie.poster_path,
                vote_average: movie.vote_average,
                release_date: displayReleaseDate || movie.release_date || '',
                genre_ids: movie.genres?.map((g) => g.id),
              },
              isPremium,
              currentListCount: (() => {
                const list = lists?.find((l) => l.id === 'already-watched');
                return list ? Object.keys(list.items || {}).length : 0;
              })(),
            }}
          />
          <ReminderModal
            visible={reminderModalVisible}
            onClose={() => setReminderModalVisible(false)}
            movieTitle={displayMovieTitle}
            releaseDate={displayReleaseDate || movie.release_date || null}
            currentTiming={reminder?.reminderTiming}
            hasReminder={hasReminder}
            onSetReminder={handleSetReminder}
            onCancelReminder={handleCancelReminder}
            onShowToast={(message) => toastRef.current?.show(message)}
            onBeforeSet={handleBeforeSetReminder}
            calendarEvent={
              displayReleaseDate || movie.release_date
                ? buildMovieCalendarEvent(
                    {
                      title: displayMovieTitle,
                      releaseDate: displayReleaseDate || movie.release_date,
                    },
                    t
                  )
                : null
            }
          />
          <NoteModal ref={noteSheetRef} />
          <ListActionsModal ref={personFavoriteSheetRef} actions={personFavoriteActions} />
          <MarkAsWatchedModal
            visible={watchedModalVisible}
            onClose={() => setWatchedModalVisible(false)}
            movieTitle={displayMovieTitle}
            releaseDate={displayReleaseDate || movie.release_date || null}
            watchCount={watchCount}
            onMarkAsWatched={handleMarkAsWatched}
            successMessage={null}
            onClearAll={handleClearWatches}
            onShowToast={(message) => toastRef.current?.show(message)}
          />
        </>
      )}
      <Toast ref={toastRef} />

      {/* AddToListModal for long-pressed similar/recommended media */}
      {selectedSimilarMediaItem && (
        <AddToListModal
          ref={similarMediaModalRef}
          mediaItem={selectedSimilarMediaItem}
          onShowToast={showToastWithAction}
          showNotInterested
        />
      )}

      {/* Watch History Actions Modal - triggered by long-press on watched button */}
      <WatchHistoryActionsModal
        ref={watchHistoryModalRef}
        onViewHistory={handleViewWatchHistory}
        onClearHistory={handleClearHistoryFromModal}
      />
    </View>
  );
}
