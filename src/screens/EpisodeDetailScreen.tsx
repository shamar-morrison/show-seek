import { getImageUrl, TMDB_IMAGE_SIZES, tmdbApi, type Episode, type Video } from '@/src/api/tmdb';
import AddToListModal, { type AddToListModalRef } from '@/src/components/AddToListModal';
import type { ShareCardData } from '@/src/components/shareCard/shareCardTypes';
import { CastSection } from '@/src/components/detail/CastSection';
import { CrewSection } from '@/src/components/detail/CrewSection';
import { useDetailStyles } from '@/src/components/detail/detailStyles';
import { PhotosSection } from '@/src/components/detail/PhotosSection';
import { RelatedEpisodesSection } from '@/src/components/detail/RelatedEpisodesSection';
import { VideosSection } from '@/src/components/detail/VideosSection';
import ImageLightbox from '@/src/components/ImageLightbox';
import ListActionsModal from '@/src/components/ListActionsModal';
import MarkAsWatchedModal from '@/src/components/MarkAsWatchedModal';
import { useOpenShareCard } from '@/src/hooks/useOpenShareCard';
import { usePersonFavoriteSheet } from '@/src/hooks/usePersonFavoriteSheet';
import NoteModal, { NoteModalRef } from '@/src/components/NotesModal';
import RatingButton from '@/src/components/RatingButton';
import RatingModal from '@/src/components/RatingModal';
import { AnimatedScrollHeader } from '@/src/components/ui/AnimatedScrollHeader';
import { ExpandableText } from '@/src/components/ui/ExpandableText';
import AppErrorState from '@/src/components/ui/AppErrorState';
import { FullScreenLoading } from '@/src/components/ui/FullScreenLoading';
import { BlurredText } from '@/src/components/ui/BlurredText';
import { SpoilerCover } from '@/src/components/ui/SpoilerCover';
import { SpoilerImage } from '@/src/components/ui/SpoilerImage';
import { AddToCalendarButton } from '@/src/components/reminder/AddToCalendarButton';
import { buildEpisodeCalendarEvent } from '@/src/utils/phoneCalendar';
import { useSpoilerProtection } from '@/src/hooks/useSpoilerProtection';
import { getSpoilerSafeEpisodeTitle } from '@/src/utils/episodeSpoilers';
import { SectionSeparator } from '@/src/components/ui/SectionSeparator';
import Toast, { ToastRef } from '@/src/components/ui/Toast';
import UserRating from '@/src/components/UserRating';
import TrailerPlayer from '@/src/components/VideoPlayerModal';
import {
  ACTIVE_OPACITY,
  BORDER_RADIUS,
  BUTTON_HEIGHT,
  COLORS,
  FONT_FAMILY,
  FONT_SIZE,
  SPACING,
  hexToRGBA,
} from '@/src/constants/theme';
import { useAccentColor } from '@/src/context/AccentColorProvider';
import { usePremium } from '@/src/context/PremiumContext';
import { useCurrentTab } from '@/src/context/TabContext';
import { useAccountRequired } from '@/src/hooks/useAccountRequired';
import { useAnimatedScrollHeader } from '@/src/hooks/useAnimatedScrollHeader';
import {
  EpisodeRewatchLimitError,
  useEpisodeWatchActions,
  useEpisodeWatches,
} from '@/src/hooks/useEpisodeRewatches';
import {
  type MarkEpisodeWatchedParams,
  useIsEpisodeWatched,
  useMarkEpisodeUnwatched,
  useMarkEpisodeWatched,
  useSeasonProgress,
  useShowEpisodeTracking,
} from '@/src/hooks/useEpisodeTracking';
import { useIsEpisodeFavorited, useToggleFavoriteEpisode } from '@/src/hooks/useFavoriteEpisodes';
import { useLists, useMediaLists } from '@/src/hooks/useLists';
import { useCanCreateNote, useMediaNote } from '@/src/hooks/useNotes';
import { useNotePress } from '@/src/hooks/useNotePress';
import { usePosterOverrides } from '@/src/hooks/usePosterOverrides';
import { usePreferences } from '@/src/hooks/usePreferences';
import { useProgressiveRender } from '@/src/hooks/useProgressiveRender';
import { useRefreshEpisodeListEntries } from '@/src/hooks/useRefreshEpisodeListEntries';
import { useEpisodeRating, useSeasonRating } from '@/src/hooks/useRatings';
import { MAX_REWATCHES_PER_EPISODE } from '@/src/types/episodeRewatches';
import { useUndoEpisodeChange } from '@/src/hooks/useEpisodeUndo';
import {
  countUndoEpisodes,
  needsEpisodeUndo,
  type EpisodeUndoRecord,
} from '@/src/types/episodeUndo';
import { showUndoToast } from '@/src/utils/undoToast';
import { screenStyles } from '@/src/styles/screenStyles';
import { formatTmdbDate, hasEpisodeAired } from '@/src/utils/dateUtils';
import { buildEpisodeListItem } from '@/src/utils/episodeListItem';
import { parseEpisodeRouteParams } from '@/src/utils/episodeRouteParams';
import { getListMembershipIcon, getListMembershipTint } from '@/src/utils/listIcons';
import { isTmdb404 } from '@/src/utils/tmdbErrors';
import { hasListItemByRef } from '@/src/utils/listItemKeys';
import { getDisplayMediaTitle } from '@/src/utils/mediaTitle';
import { useQuery } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { AppIcon } from '@/src/components/ui/AppIcon';
import {
  ArrowLeft01Icon,
  ArrowRight01Icon,
  Calendar03Icon,
  Clock01Icon,
  FavouriteIcon,
  Image01Icon,
  NoteDoneIcon,
  PlayIcon,
  PlusSignIcon,
  RepeatIcon,
  StarIcon,
  Note01Icon,
  Tick02Icon,
  ViewOffSlashIcon,
  WorkHistoryIcon,
} from '@hugeicons/core-free-icons';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Alert,
  Animated,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const EMPTY_EPISODES: Episode[] = [];

export default function EpisodeDetailScreen() {
  const detailStyles = useDetailStyles();
  const params = useLocalSearchParams();
  const router = useRouter();
  const navigation = useNavigation();
  const { t } = useTranslation();
  const { accentColor } = useAccentColor();
  const {
    tvId,
    seasonNumber,
    episodeNumber,
    hasValidTvId,
    hasValidSeasonNumber,
    hasValidEpisodeRoute,
  } = parseEpisodeRouteParams({
    id: params.id,
    seasonNum: params.seasonNum,
    episodeNum: params.episodeNum,
  });

  const [trailerModalVisible, setTrailerModalVisible] = useState(false);
  const [selectedVideo, setSelectedVideo] = useState<Video | null>(null);
  const [lightboxVisible, setLightboxVisible] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [ratingModalVisible, setRatingModalVisible] = useState(false);
  const openShareCard = useOpenShareCard();
  const noteSheetRef = useRef<NoteModalRef>(null);
  const addToListModalRef = useRef<AddToListModalRef>(null);
  const toastRef = React.useRef<ToastRef>(null);
  const {
    sheetRef: personFavoriteSheetRef,
    actions: personFavoriteActions,
    handlePersonLongPress,
  } = usePersonFavoriteSheet();

  const { scrollY, scrollViewProps } = useAnimatedScrollHeader();
  const currentTab = useCurrentTab();
  const isAccountRequired = useAccountRequired();

  // Progressive render: defer heavy component tree by one tick on cache hit
  const { isReady } = useProgressiveRender();

  const { userRating, isLoading: isLoadingRating } = useEpisodeRating(
    tvId,
    seasonNumber,
    episodeNumber
  );

  const { userRating: seasonUserRating } = useSeasonRating(tvId, seasonNumber);

  const { data: episodeTracking } = useShowEpisodeTracking(tvId);
  const { isWatched } = useIsEpisodeWatched(tvId, seasonNumber, episodeNumber);
  // Spoiler protection: an unwatched episode's still, title, summary, photos and videos stay
  // covered until any of them is tapped, which reveals the whole page. Watched data that hasn't
  // loaded yet counts as unwatched, so nothing flashes.
  const { enabled: spoilerProtection } = useSpoilerProtection();
  const [isSpoilerRevealed, setIsSpoilerRevealed] = useState(false);
  const isSpoilerHidden = spoilerProtection && !isWatched && !isSpoilerRevealed;
  const revealSpoilers = useCallback(() => setIsSpoilerRevealed(true), []);
  const markWatched = useMarkEpisodeWatched();
  const markUnwatched = useMarkEpisodeUnwatched();
  // Rewatches: every watch after the first, like a movie's watch history.
  const { count: watchCount } = useEpisodeWatches(tvId, seasonNumber, episodeNumber);
  const {
    addWatch,
    deleteWatch,
    isPending: isAddingWatch,
  } = useEpisodeWatchActions(tvId, seasonNumber, episodeNumber);
  // The "When did you watch?" sheet, for the first watch or a rewatch.
  const [watchDateSheet, setWatchDateSheet] = useState<'first' | 'rewatch' | null>(null);

  const { preferences } = usePreferences();
  const { resolvePosterPath } = usePosterOverrides();
  const { membership: listMembership } = useMediaLists(tvId, 'tv');
  const { data: lists } = useLists();
  const { isPremium } = usePremium();

  const { isFavorited, isLoading: isLoadingFavorite } = useIsEpisodeFavorited(
    tvId,
    seasonNumber,
    episodeNumber
  );
  const toggleFavoriteMutation = useToggleFavoriteEpisode();
  const isFavoriteActionLoading = isLoadingFavorite || toggleFavoriteMutation.isPending;

  const {
    note,
    hasNote,
    isLoading: isLoadingNote,
    ensureNoteLoadedForEdit,
  } = useMediaNote('episode', tvId, seasonNumber, episodeNumber);
  const canCreateNote = useCanCreateNote();

  // Calculate current count for 'currently-watching' list
  const currentlyWatchingList = lists?.find((l) => l.id === 'currently-watching');
  const currentListCount = currentlyWatchingList
    ? Object.keys(currentlyWatchingList.items || {}).length
    : 0;

  const tvShowQuery = useQuery({
    queryKey: ['tv', tvId],
    queryFn: () => tmdbApi.getTVShowDetails(tvId),
    enabled: hasValidTvId,
  });

  const seasonQuery = useQuery({
    queryKey: ['tv', tvId, 'season', seasonNumber],
    queryFn: () => tmdbApi.getSeasonDetails(tvId, seasonNumber),
    enabled: hasValidTvId && hasValidSeasonNumber,
  });

  const episodeDetailsQuery = useQuery({
    queryKey: ['tv', tvId, 'season', seasonNumber, 'episode', episodeNumber, 'details'],
    queryFn: () => tmdbApi.getEpisodeDetails(tvId, seasonNumber, episodeNumber),
    enabled: hasValidEpisodeRoute,
  });

  const episodeCreditsQuery = useQuery({
    queryKey: ['tv', tvId, 'season', seasonNumber, 'episode', episodeNumber, 'credits'],
    queryFn: () => tmdbApi.getEpisodeCredits(tvId, seasonNumber, episodeNumber),
    enabled: hasValidEpisodeRoute,
  });

  const episodeVideosQuery = useQuery({
    queryKey: ['tv', tvId, 'season', seasonNumber, 'episode', episodeNumber, 'videos'],
    queryFn: () => tmdbApi.getEpisodeVideos(tvId, seasonNumber, episodeNumber),
    enabled: hasValidEpisodeRoute,
  });

  const episodeImagesQuery = useQuery({
    queryKey: ['tv', tvId, 'season', seasonNumber, 'episode', episodeNumber, 'images'],
    queryFn: () => tmdbApi.getEpisodeImages(tvId, seasonNumber, episodeNumber),
    enabled: hasValidEpisodeRoute,
  });

  const tvShow = tvShowQuery.data;
  const resolvedShowPosterPath = tvShow
    ? resolvePosterPath('tv', tvShow.id, tvShow.poster_path)
    : null;
  const displayShowTitle = tvShow
    ? getDisplayMediaTitle(tvShow, !!preferences?.showOriginalTitles)
    : '';
  const episode = episodeDetailsQuery.data;
  const season = seasonQuery.data;
  const { progress: seasonProgress } = useSeasonProgress(
    tvId,
    seasonNumber,
    season?.episodes ?? EMPTY_EPISODES,
    !!preferences?.allowUnreleasedEpisodeWatches
  );
  const credits = episodeCreditsQuery.data;
  const videos = episodeVideosQuery.data || [];
  const images = episodeImagesQuery.data;
  const buildNotePresentParams = useCallback(
    (initialNote?: string) => ({
      mediaType: 'episode' as const,
      mediaId: tvId,
      seasonNumber,
      episodeNumber,
      posterPath: resolvedShowPosterPath,
      mediaTitle: episode?.name ?? '',
      originalTitle: tvShow?.original_name,
      initialNote,
      showId: tvId,
    }),
    [
      episode?.name,
      episodeNumber,
      resolvedShowPosterPath,
      seasonNumber,
      tvId,
      tvShow?.original_name,
    ]
  );
  const { handleNotePress, isOpeningNote } = useNotePress({
    note,
    noteExists: hasNote,
    ensureNoteLoadedForEdit,
    beforeCreate: useCallback(
      () =>
        canCreateNote({
          mediaType: 'episode',
          mediaId: tvId,
          seasonNumber,
          episodeNumber,
        }),
      [canCreateNote, episodeNumber, seasonNumber, tvId]
    ),
    isAccountRequired,
    noteSheetRef,
    buildPresentParams: buildNotePresentParams,
    onLoadError: useCallback((error: unknown) => {
      console.error('[EpisodeDetailScreen] Failed to load note before opening editor:', error);
    }, []),
    alertTitle: t('common.error'),
    alertMessage: t('common.tryAgain'),
  });
  const lightboxImages = (images?.stills || [])
    .map((img) => getImageUrl(img.file_path, TMDB_IMAGE_SIZES.backdrop.original))
    .filter((url): url is string => url !== null);

  const isLoading = episodeDetailsQuery.isLoading || tvShowQuery.isLoading || seasonQuery.isLoading;

  const isError = episodeDetailsQuery.isError || tvShowQuery.isError || seasonQuery.isError;

  // Tab-aware navigation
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

  const handleBack = useCallback(() => {
    router.back();
  }, [router]);

  // Going back only lands on the seasons list when that's where the episode was opened
  // from; from anywhere else (the calendar, Up Next, a notification) open it fresh.
  const handleSeasonPress = useCallback(() => {
    const state = navigation.getState();
    const previousRoute = state ? state.routes[state.index - 1] : undefined;
    const previousParams = previousRoute?.params as { id?: string } | undefined;
    const cameFromSeasonsList =
      previousRoute?.name === 'tv/[id]/seasons' && Number(previousParams?.id) === tvId;

    if (cameFromSeasonsList) {
      router.back();
      return;
    }
    navigateTo(`/tv/${tvId}/seasons?season=${seasonNumber}`);
  }, [navigateTo, navigation, router, seasonNumber, tvId]);

  const handleTVShowPress = useCallback(() => {
    navigateTo(`/tv/${tvId}`);
  }, [navigateTo, tvId]);

  const handlePersonPress = useCallback(
    (personId: number) => {
      navigateTo(`/person/${personId}`);
    },
    [navigateTo]
  );

  const episodeSubtitle = useMemo(() => {
    const code = t('media.seasonEpisode', { season: seasonNumber, episode: episodeNumber });
    return displayShowTitle ? `${displayShowTitle} · ${code}` : code;
  }, [displayShowTitle, episodeNumber, seasonNumber, t]);

  const handleGuestStarsViewAll = useCallback(() => {
    navigateTo(
      `/tv/${tvId}/season/${seasonNumber}/episode/${episodeNumber}/cast?title=${encodeURIComponent(episodeSubtitle)}`
    );
  }, [episodeNumber, episodeSubtitle, navigateTo, seasonNumber, tvId]);

  const handleViewWatchHistory = useCallback(() => {
    navigateTo(
      `/tv/${tvId}/season/${seasonNumber}/episode/${episodeNumber}/watch-history?title=${encodeURIComponent(episodeSubtitle)}`
    );
  }, [episodeNumber, episodeSubtitle, navigateTo, seasonNumber, tvId]);

  const handleRelatedEpisodePress = useCallback(
    (episodeNum: number) => {
      navigateTo(`/tv/${tvId}/season/${seasonNumber}/episode/${episodeNum}`);
    },
    [navigateTo, tvId, seasonNumber]
  );
  const hasAired = useMemo(() => {
    return hasEpisodeAired(episode?.air_date);
  }, [episode]);
  const canToggleWatched = isWatched || hasAired || !!preferences?.allowUnreleasedEpisodeWatches;
  const isPending = markWatched.isPending || markUnwatched.isPending;

  const buildMarkWatchedParams = useCallback(
    (watchedAt?: number): MarkEpisodeWatchedParams | null => {
      if (!episode || !tvShow) return null;
      return {
        tvShowId: tvId,
        seasonNumber,
        episodeNumber,
        episodeData: {
          episodeId: episode.id,
          episodeName: episode.name,
          episodeAirDate: episode.air_date,
          runtimeMinutes: episode.runtime ?? undefined,
        },
        showMetadata: {
          tvShowName: tvShow.name,
          posterPath: tvShow.poster_path,
        },
        ...(watchedAt !== undefined ? { watchedAt } : {}),
        autoAddOptions: {
          showStatus: tvShow.status,
          shouldAutoAdd: !!preferences?.autoAddToWatching,
          listMembership,
          firstAirDate: tvShow.first_air_date,
          voteAverage: tvShow.vote_average,
          genreIds: tvShow.genres?.map((g) => g.id) || [],
          isPremium,
          currentListCount,
        },
        previousEpisodesOptions: {
          seasonEpisodes: season?.episodes || [],
          shouldMarkPrevious: !!preferences?.markPreviousEpisodesWatched,
        },
      };
    },
    [
      episode,
      tvShow,
      tvId,
      seasonNumber,
      episodeNumber,
      preferences?.autoAddToWatching,
      preferences?.markPreviousEpisodesWatched,
      listMembership,
      isPremium,
      currentListCount,
      season,
    ]
  );

  const undoEpisodeChange = useUndoEpisodeChange();

  /** Offers Undo for an episode action, once it has saved. */
  const offerEpisodeUndo = useCallback(
    (record: EpisodeUndoRecord | null | undefined, message: string) => {
      if (!record) return;
      showUndoToast(toastRef.current, message, () => undoEpisodeChange(record), t);
    },
    [t, undoEpisodeChange]
  );

  /** Undo for a mark that did more than tapping again undoes (earlier episodes, lists). */
  const offerMarkedUndo = useCallback(
    (record: EpisodeUndoRecord) => {
      const count = countUndoEpisodes(record);
      offerEpisodeUndo(
        record,
        count > 1 ? t('watched.undoMarkedEpisodes', { count }) : t('library.markedAsWatched')
      );
    },
    [offerEpisodeUndo, t]
  );

  const handleMarkWatched = useCallback(() => {
    if (isAccountRequired()) return;
    if (!episode || !tvShow) return;
    if (isPending || !canToggleWatched) return;

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    if (isWatched) {
      // Marking it again records a new date, so unwatching always offers Undo.
      const unwatch = () =>
        markUnwatched.mutate(
          { tvShowId: tvId, seasonNumber, episodeNumber },
          { onSuccess: (record) => offerEpisodeUndo(record, t('library.markedAsUnwatched')) }
        );
      if (watchCount > 1) {
        // Unwatching removes every watch, so say so first.
        Alert.alert(
          t('watched.unwatchRewatchedEpisodeTitle'),
          t('watched.unwatchRewatchedEpisodeMessage', { count: watchCount }),
          [
            { text: t('common.cancel'), style: 'cancel' },
            { text: t('media.markAsUnwatched'), style: 'destructive', onPress: unwatch },
          ]
        );
      } else {
        unwatch();
      }
    } else if (preferences?.quickMarkAsWatched) {
      const params = buildMarkWatchedParams();
      if (params) {
        markWatched.mutate(params, {
          onSuccess: (record) => {
            if (record && needsEpisodeUndo(record)) offerMarkedUndo(record);
          },
        });
      }
    } else {
      // Like a movie: ask when it was watched.
      setWatchDateSheet('first');
    }
  }, [
    isAccountRequired,
    episode,
    tvShow,
    isWatched,
    markWatched,
    markUnwatched,
    buildMarkWatchedParams,
    offerEpisodeUndo,
    offerMarkedUndo,
    tvId,
    seasonNumber,
    episodeNumber,
    preferences?.quickMarkAsWatched,
    isPending,
    canToggleWatched,
    watchCount,
    t,
  ]);

  /** Marks the episode watched at the date picked in the sheet, then says so (with Undo if needed). */
  const saveFirstWatch = useCallback(
    async (watchedAt: Date) => {
      const params = buildMarkWatchedParams(watchedAt.getTime());
      if (!params) return;
      const record = await markWatched.mutateAsync(params);
      if (record && needsEpisodeUndo(record)) {
        offerMarkedUndo(record);
      } else {
        toastRef.current?.show(t('library.markedAsWatched'));
      }
    },
    [buildMarkWatchedParams, markWatched, offerMarkedUndo, t]
  );

  /** Saves a rewatch, in words the user can read if the episode is full. */
  const saveRewatch = useCallback(
    async (watchedAt: Date) => {
      let watchId: string;
      try {
        watchId = await addWatch(watchedAt);
      } catch (error) {
        if (error instanceof EpisodeRewatchLimitError) {
          throw new Error(t('watched.rewatchLimit', { count: MAX_REWATCHES_PER_EPISODE + 1 }));
        }
        throw error;
      }
      // Undo deletes exactly this watch.
      showUndoToast(toastRef.current, t('watched.rewatchAdded'), () => deleteWatch(watchId), t);
    },
    [addWatch, deleteWatch, t]
  );

  const handleWatchAgain = useCallback(() => {
    if (isAccountRequired()) return;
    if (!isWatched || isAddingWatch) return;

    if (!preferences?.quickMarkAsWatched) {
      setWatchDateSheet('rewatch');
      return;
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    saveRewatch(new Date()).catch((error) => {
      console.error('[EpisodeDetailScreen] Failed to add rewatch', error);
      toastRef.current?.show(error instanceof Error ? error.message : t('errors.saveFailed'));
    });
  }, [
    isAccountRequired,
    isWatched,
    isAddingWatch,
    preferences?.quickMarkAsWatched,
    saveRewatch,
    t,
  ]);

  const handleToggleFavorite = useCallback(() => {
    if (isFavoriteActionLoading) return;
    if (isAccountRequired()) return;
    if (!episode || !tvShow) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    (async () => {
      try {
        await toggleFavoriteMutation.mutateAsync({
          isFavorited,
          episodeData: {
            id: `${tvId}-${seasonNumber}-${episodeNumber}`,
            tvShowId: tvId,
            seasonNumber,
            episodeNumber,
            episodeName: episode.name,
            showName: tvShow.name,
            posterPath: tvShow.poster_path,
          },
        });
        toastRef.current?.show(
          isFavorited ? t('library.removedFromFavorites') : t('library.addedToFavorites')
        );
      } catch (error) {
        console.error('Failed to toggle favorite episode:', error);
        toastRef.current?.show(t('errors.generic'));
      }
    })();
  }, [
    isAccountRequired,
    isFavorited,
    toggleFavoriteMutation,
    episode,
    tvShow,
    tvId,
    seasonNumber,
    episodeNumber,
    isFavoriteActionLoading,
    t,
  ]);

  const handleVideoPress = useCallback((video: Video) => {
    setSelectedVideo(video);
    setTrailerModalVisible(true);
  }, []);

  const handlePhotoPress = useCallback((index: number) => {
    setLightboxIndex(index);
    setLightboxVisible(true);
  }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([
      episodeDetailsQuery.refetch(),
      episodeCreditsQuery.refetch(),
      episodeVideosQuery.refetch(),
      episodeImagesQuery.refetch(),
      seasonQuery.refetch(),
      tvShowQuery.refetch(),
    ]);
    setRefreshing(false);
  }, [
    episodeDetailsQuery,
    episodeCreditsQuery,
    episodeVideosQuery,
    episodeImagesQuery,
    seasonQuery,
    tvShowQuery,
  ]);

  // Calculate watched episodes for related episodes section
  const watchedEpisodesMap = useMemo(() => {
    if (!episodeTracking?.episodes) return {};
    const map: Record<string, boolean> = {};
    Object.keys(episodeTracking.episodes).forEach((key) => {
      map[key] = true;
    });
    return map;
  }, [episodeTracking]);

  // The list entry for this episode: the show's ID and genres, the season's poster (else the
  // show's), and the episode's own name, air date, rating and runtime.
  const episodeListItem = useMemo(
    () =>
      tvShow && episode
        ? buildEpisodeListItem(
            tvShow,
            // The route's numbers, so the entry matches the one checked for membership.
            { ...episode, season_number: seasonNumber, episode_number: episodeNumber },
            season?.poster_path,
            (s, e) => t('media.seasonEpisode', { season: s, episode: e })
          )
        : undefined,
    [episode, episodeNumber, season?.poster_path, seasonNumber, t, tvShow]
  );

  // The lists holding this episode, for the add-to-list button's icon.
  const episodeListIds = useMemo(
    () =>
      (lists ?? [])
        .filter((list) =>
          hasListItemByRef(list.items, {
            id: tvId,
            media_type: 'episode',
            season_number: seasonNumber,
            episode_number: episodeNumber,
          })
        )
        .map((list) => list.id),
    [episodeNumber, lists, seasonNumber, tvId]
  );
  const isEpisodeInAnyList = episodeListIds.length > 0;
  // Same icon rules as every add-to-list button: the list's own icon and color when the episode
  // is in one list, the multiple-lists icon only when it's in several.
  const episodeListMembershipIcon = getListMembershipIcon(episodeListIds, accentColor);

  // Entries saved before this episode aired get its name, air date, still and runtime.
  useRefreshEpisodeListEntries({ tvId, seasonNumber, episodeNumber, episode, lists });

  const handleOpenAddToList = useCallback(() => {
    if (isAccountRequired()) return;
    if (!episodeListItem) return;
    void addToListModalRef.current?.present();
  }, [episodeListItem, isAccountRequired]);

  const trailer = useMemo(() => {
    return videos.find((v) => v.type === 'Trailer' && v.site === 'YouTube');
  }, [videos]);

  if (!isReady || isLoading) {
    return (
      <SafeAreaView style={screenStyles.container} edges={['top']}>
        <Stack.Screen options={{ headerShown: false }} />
        <FullScreenLoading />
      </SafeAreaView>
    );
  }

  // TMDB no longer has this episode (removed or renumbered since it was saved to a list):
  // retrying can't help, so offer the show instead.
  const isEpisodeMissing = isTmdb404(episodeDetailsQuery.error) && !tvShowQuery.isError;

  if (isEpisodeMissing) {
    return (
      <SafeAreaView style={screenStyles.container} edges={['top']}>
        <Stack.Screen options={{ headerShown: false }} />
        <AppErrorState
          title={t('episodeDetail.notFoundTitle')}
          message={t('episodeDetail.notOnTmdb')}
          onRetry={handleTVShowPress}
          retryLabel={t('episodeDetail.goToShow')}
          retryTestID="episode-missing-go-to-show"
          onSecondaryAction={handleBack}
          secondaryActionLabel={t('common.goBack')}
        />
      </SafeAreaView>
    );
  }

  if (isError || !episode) {
    return (
      <SafeAreaView style={screenStyles.container} edges={['top']}>
        <Stack.Screen options={{ headerShown: false }} />
        <AppErrorState
          error={episodeDetailsQuery.error ?? tvShowQuery.error ?? seasonQuery.error}
          message={t('episodeDetail.failedToLoad')}
          onRetry={() => {
            void Promise.all([
              episodeDetailsQuery.refetch(),
              episodeCreditsQuery.refetch(),
              episodeVideosQuery.refetch(),
              episodeImagesQuery.refetch(),
              seasonQuery.refetch(),
              tvShowQuery.refetch(),
            ]);
          }}
          onSecondaryAction={handleBack}
          secondaryActionLabel={t('common.goBack')}
        />
      </SafeAreaView>
    );
  }

  const stillUrl = getImageUrl(episode.still_path, TMDB_IMAGE_SIZES.backdrop.large);
  const headerSubtitle = t('media.seasonEpisode', { season: seasonNumber, episode: episodeNumber });
  const isNoteActionLoading = isLoadingNote || isOpeningNote;
  const shareCards: ShareCardData[] = [
    {
      kind: 'episode',
      showTitle: displayShowTitle,
      episodeTitle: episode.name,
      seasonNumber,
      episodeNumber,
      posterPath: resolvedShowPosterPath,
      stillPath: episode.still_path,
      backdropPath: tvShow?.backdrop_path ?? null,
      runtimeMinutes: episode.runtime ?? null,
      userRating,
    },
    ...(seasonProgress && seasonProgress.watchedCount > 0
      ? [
          {
            kind: 'progress' as const,
            showTitle: displayShowTitle,
            seasonTitle: season?.name || t('media.seasonNumber', { number: seasonNumber }),
            seasonYear: season?.air_date?.split('-')[0] ?? '',
            watchedCount: seasonProgress.watchedCount,
            totalCount: seasonProgress.progressTotalCount,
            userRating: seasonUserRating,
            posterPath: season?.poster_path ?? resolvedShowPosterPath,
            backdropPath: tvShow?.backdrop_path ?? null,
          },
        ]
      : []),
  ];

  return (
    <SafeAreaView style={screenStyles.container} edges={['top']}>
      <Stack.Screen options={{ headerShown: false }} />

      <AnimatedScrollHeader
        title={displayShowTitle || t('common.loading')}
        subtitle={headerSubtitle}
        onBackPress={handleBack}
        scrollY={scrollY}
      />

      <Animated.ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.contentContainer}
        showsVerticalScrollIndicator={false}
        {...scrollViewProps}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={accentColor}
            colors={[accentColor]}
          />
        }
      >
        {/* Hero Section */}
        <View style={detailStyles.episodeHeroContainer}>
          <SpoilerImage
            source={{ uri: stillUrl }}
            style={styles.heroImage}
            contentFit="cover"
            hidden={isSpoilerHidden}
            onReveal={revealSpoilers}
            testID="episode-hero-still"
          />
          <LinearGradient colors={['transparent', COLORS.background]} style={styles.heroGradient} />

          {/* Back Button */}
          <TouchableOpacity
            style={styles.backButton}
            onPress={handleBack}
            activeOpacity={ACTIVE_OPACITY}
          >
            <AppIcon icon={ArrowLeft01Icon} size={24} color={COLORS.text} />
          </TouchableOpacity>
        </View>

        {/* Content Section */}
        <View style={styles.content}>
          {/* Breadcrumb Navigation */}
          <View style={detailStyles.episodeBreadcrumb}>
            <TouchableOpacity onPress={handleTVShowPress} activeOpacity={ACTIVE_OPACITY}>
              <Text style={detailStyles.episodeBreadcrumbLink}>{displayShowTitle}</Text>
            </TouchableOpacity>
            <AppIcon icon={ArrowRight01Icon} size={14} color={COLORS.textSecondary} />
            <TouchableOpacity
              onPress={handleSeasonPress}
              activeOpacity={ACTIVE_OPACITY}
              testID="episode-breadcrumb-season"
            >
              <Text style={detailStyles.episodeBreadcrumbLink}>
                {season?.name || t('media.seasonNumber', { number: seasonNumber })}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Episode Title */}
          {isSpoilerHidden ? (
            // Tappable, so an episode with no still or summary can still be revealed.
            <TouchableOpacity
              style={styles.hiddenTitleRow}
              onPress={revealSpoilers}
              activeOpacity={ACTIVE_OPACITY}
              accessibilityRole="button"
              accessibilityLabel={t('spoilers.reveal')}
              testID="episode-title-reveal"
            >
              <Text style={styles.titleHiddenText}>
                {getSpoilerSafeEpisodeTitle(episode.name, episodeNumber, true, t)}
              </Text>
              <AppIcon icon={ViewOffSlashIcon} size={20} color={COLORS.textSecondary} />
            </TouchableOpacity>
          ) : (
            <Text style={styles.title}>{episode.name}</Text>
          )}

          {/* Meta Information */}
          <View style={styles.metaRow}>
            {/* Episode Number */}
            <View style={styles.metaItem}>
              <Text
                style={[styles.metaText, { fontFamily: FONT_FAMILY.semiBold, color: COLORS.text }]}
              >
                {t('media.seasonEpisode', { season: seasonNumber, episode: episodeNumber })}
              </Text>
            </View>

            {episode.air_date && (
              <View style={styles.metaItem}>
                <AppIcon icon={Calendar03Icon} size={16} color={COLORS.textSecondary} />
                <Text style={styles.metaText}>{formatTmdbDate(episode.air_date)}</Text>
              </View>
            )}
            {episode.runtime && (
              <View style={styles.metaItem}>
                <AppIcon icon={Clock01Icon} size={16} color={COLORS.textSecondary} />
                <Text style={styles.metaText}>
                  {t('common.minutesShort', { count: episode.runtime })}
                </Text>
              </View>
            )}
            {episode.vote_average > 0 && (
              <View style={styles.metaItem}>
                <AppIcon icon={StarIcon} size={16} color={COLORS.warning} fill={COLORS.warning} />
                <Text style={[styles.metaText, { color: COLORS.warning }]}>
                  {episode.vote_average.toFixed(1)}
                </Text>
              </View>
            )}
          </View>

          {/* Action Buttons */}
          <View style={styles.actionButtonsContainer}>
            <View style={styles.secondaryActions}>
              <TouchableOpacity
                style={[
                  styles.actionButtonWrapper,
                  getListMembershipTint(episodeListMembershipIcon),
                ]}
                onPress={handleOpenAddToList}
                disabled={!episodeListItem}
                activeOpacity={ACTIVE_OPACITY}
                accessibilityRole="button"
                accessibilityLabel={t('media.addToList')}
                accessibilityState={{ selected: isEpisodeInAnyList }}
                testID="episode-add-to-list-action"
              >
                <View style={styles.iconButton}>
                  <AppIcon
                    icon={episodeListMembershipIcon?.icon ?? PlusSignIcon}
                    size={24}
                    color={episodeListMembershipIcon?.color ?? COLORS.text}
                  />
                </View>
              </TouchableOpacity>

              <View
                style={[
                  styles.actionButtonWrapper,
                  userRating > 0 && {
                    backgroundColor: hexToRGBA(accentColor, 0.15),
                    borderColor: hexToRGBA(accentColor, 0.5),
                  },
                ]}
              >
                <RatingButton
                  onPress={() => {
                    if (isAccountRequired()) return;
                    setRatingModalVisible(true);
                  }}
                  isRated={userRating > 0}
                  isLoading={isLoadingRating}
                />
              </View>

              <TouchableOpacity
                style={[
                  styles.actionButtonWrapper,
                  isFavorited && {
                    backgroundColor: hexToRGBA(accentColor, 0.15),
                    borderColor: hexToRGBA(accentColor, 0.5),
                  },
                ]}
                onPress={handleToggleFavorite}
                disabled={isFavoriteActionLoading}
                activeOpacity={ACTIVE_OPACITY}
                testID="episode-favorite-action"
              >
                <View style={styles.iconButton}>
                  {isFavoriteActionLoading ? (
                    <ActivityIndicator
                      size="small"
                      color={COLORS.text}
                      testID="episode-favorite-action-spinner"
                    />
                  ) : (
                    <View testID="episode-favorite-action-icon">
                      <AppIcon
                        icon={FavouriteIcon}
                        size={24}
                        color={isFavorited ? accentColor : COLORS.text}
                        fill={isFavorited ? accentColor : 'transparent'}
                      />
                    </View>
                  )}
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.actionButtonWrapper}
                onPress={handleNotePress}
                disabled={isNoteActionLoading}
                activeOpacity={ACTIVE_OPACITY}
                testID="episode-note-action"
              >
                <View style={styles.iconButton}>
                  {isNoteActionLoading ? (
                    <ActivityIndicator size="small" color={COLORS.text} />
                  ) : hasNote ? (
                    <AppIcon icon={NoteDoneIcon} size={24} color={accentColor} />
                  ) : (
                    <AppIcon icon={Note01Icon} size={24} color={COLORS.text} />
                  )}
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.actionButtonWrapper}
                onPress={() => openShareCard(shareCards)}
                disabled={!tvShow}
                activeOpacity={ACTIVE_OPACITY}
                accessibilityRole="button"
                accessibilityLabel={t('shareCard.title')}
                testID="episode-share-card-action"
              >
                <View style={styles.iconButton}>
                  <AppIcon icon={Image01Icon} size={24} color={COLORS.text} />
                </View>
              </TouchableOpacity>
            </View>

            <View style={styles.primaryActions}>
              <TouchableOpacity
                style={[
                  styles.watchButtonFull,
                  !isWatched && { backgroundColor: accentColor },
                  isWatched && styles.unwatchButton,
                  (!canToggleWatched || isPending) && styles.disabledButton,
                ]}
                onPress={handleMarkWatched}
                disabled={!canToggleWatched || isPending}
                activeOpacity={ACTIVE_OPACITY}
              >
                {isPending ? (
                  <ActivityIndicator size="small" color={COLORS.text} />
                ) : (
                  <>
                    <AppIcon icon={Tick02Icon} size={20} color={COLORS.text} />
                    <Text style={styles.watchButtonText}>
                      {isWatched
                        ? t('media.markAsUnwatched')
                        : !hasAired && !preferences?.allowUnreleasedEpisodeWatches
                          ? t('media.notYetAired')
                          : t('media.markAsWatched')}
                    </Text>
                  </>
                )}
              </TouchableOpacity>

              {/* Not aired yet: put its air date in the phone's calendar. */}
              {!hasAired && !isWatched && episode?.air_date ? (
                <AddToCalendarButton
                  event={buildEpisodeCalendarEvent(
                    {
                      showName: displayShowTitle,
                      seasonNumber,
                      episodeNumber,
                      episodeName: episode.name,
                      airDate: episode.air_date,
                      // The calendar shows it every day, so a reveal on this screen doesn't count.
                      hideEpisodeName: spoilerProtection,
                    },
                    t
                  )}
                  onError={(message) => toastRef.current?.show(message)}
                />
              ) : null}

              {isWatched && (
                <View style={styles.rewatchRow}>
                  <TouchableOpacity
                    style={styles.rewatchAction}
                    onPress={handleViewWatchHistory}
                    activeOpacity={ACTIVE_OPACITY}
                    accessibilityRole="button"
                    accessibilityHint={t('watched.viewWatchHistory')}
                    testID="episode-watch-history-action"
                  >
                    <AppIcon icon={WorkHistoryIcon} size={18} color={COLORS.textSecondary} />
                    <Text style={styles.rewatchActionText} numberOfLines={1}>
                      {t('watched.episodeWatchedTimes', { count: Math.max(watchCount, 1) })}
                    </Text>
                    <AppIcon icon={ArrowRight01Icon} size={16} color={COLORS.textSecondary} />
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.rewatchAction, isAddingWatch && styles.disabledButton]}
                    onPress={handleWatchAgain}
                    disabled={isAddingWatch}
                    activeOpacity={ACTIVE_OPACITY}
                    accessibilityRole="button"
                    testID="episode-watch-again-action"
                  >
                    <AppIcon icon={RepeatIcon} size={18} color={accentColor} />
                    <Text
                      style={[styles.rewatchActionText, { color: accentColor }]}
                      numberOfLines={1}
                    >
                      {t('watched.watchAgain')}
                    </Text>
                  </TouchableOpacity>
                </View>
              )}

              {trailer && (
                <TouchableOpacity
                  style={styles.trailerButton}
                  onPress={() => handleVideoPress(trailer)}
                  activeOpacity={ACTIVE_OPACITY}
                >
                  <AppIcon icon={PlayIcon} size={20} color={COLORS.text} fill={COLORS.text} />
                  <Text style={styles.trailerButtonText}>{t('media.watchTrailer')}</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>

          {/* User Rating Display */}
          {userRating > 0 && <UserRating rating={userRating} />}

          {/* Overview */}
          {episode.overview && (
            <View style={styles.overviewSection}>
              <Text style={detailStyles.sectionTitle}>{t('media.overview')}</Text>
              {spoilerProtection ? (
                <BlurredText
                  text={episode.overview}
                  style={[styles.overviewText, { marginBottom: SPACING.s }]}
                  readMoreStyle={[detailStyles.readMore, { color: accentColor }]}
                  isBlurred={!isWatched}
                  revealed={isSpoilerRevealed}
                  onReveal={revealSpoilers}
                  hint={t('spoilers.tapToReveal')}
                  testID="episode-overview"
                />
              ) : (
                <ExpandableText
                  text={episode.overview}
                  style={[styles.overviewText, { marginBottom: SPACING.s }]}
                  readMoreStyle={[detailStyles.readMore, { color: accentColor }]}
                />
              )}
            </View>
          )}

          <SectionSeparator />

          {/* Guest Cast Section */}
          {credits?.guest_stars && credits.guest_stars.length > 0 && (
            <>
              <CastSection
                cast={credits.guest_stars}
                onCastPress={handlePersonPress}
                onCastLongPress={handlePersonLongPress}
                onViewAll={handleGuestStarsViewAll}
                title={t('media.guestStars')}
              />
              <SectionSeparator />
            </>
          )}

          {/* Crew Section */}
          {credits?.crew && credits.crew.length > 0 && (
            <>
              <CrewSection
                crew={credits.crew}
                onCrewPress={handlePersonPress}
                onCrewLongPress={handlePersonLongPress}
                style={{ marginTop: SPACING.l }}
              />
              <SectionSeparator />
            </>
          )}

          {/* Episode Stills */}
          {images?.stills && images.stills.length > 0 && (
            <>
              <SpoilerCover
                hidden={isSpoilerHidden}
                onReveal={revealSpoilers}
                style={{ marginTop: SPACING.l }}
                bleed={SPACING.l}
                hint={`${t('media.photos')} · ${t('spoilers.tapToReveal')}`}
                testID="episode-photos"
              >
                <PhotosSection images={images.stills} onPhotoPress={handlePhotoPress} />
              </SpoilerCover>
              <SectionSeparator />
            </>
          )}

          {/* Videos Section */}
          {videos.length > 0 && (
            <>
              {/* Video names often carry the episode's title ("Inside the Episode: ..."). */}
              <SpoilerCover
                hidden={isSpoilerHidden}
                onReveal={revealSpoilers}
                bleed={SPACING.l}
                hint={`${t('media.videos')} · ${t('spoilers.tapToReveal')}`}
                testID="episode-videos"
              >
                <VideosSection videos={videos} onVideoPress={handleVideoPress} />
              </SpoilerCover>
              <SectionSeparator />
            </>
          )}

          {/* Related Episodes */}
          {season?.episodes && (
            <>
              <RelatedEpisodesSection
                episodes={season.episodes}
                currentEpisodeNumber={episodeNumber}
                seasonNumber={seasonNumber}
                tvId={tvId}
                watchedEpisodes={watchedEpisodesMap}
                onEpisodePress={handleRelatedEpisodePress}
                spoilerProtection={spoilerProtection}
                isCurrentRevealed={isSpoilerRevealed}
              />
            </>
          )}
        </View>
      </Animated.ScrollView>

      {/* Modals */}
      <TrailerPlayer
        visible={trailerModalVisible}
        videoKey={selectedVideo?.key || ''}
        title={selectedVideo?.name || episode?.name}
        onClose={() => {
          setTrailerModalVisible(false);
          setSelectedVideo(null);
        }}
      />

      <ImageLightbox
        visible={lightboxVisible}
        images={lightboxImages}
        downloadImages={lightboxImages}
        initialIndex={lightboxIndex}
        onClose={() => setLightboxVisible(false)}
        onShowToast={(message) => toastRef.current?.show(message)}
      />

      {/* Rating Modal */}
      {episode && tvShow && (
        <RatingModal
          visible={ratingModalVisible}
          onClose={() => setRatingModalVisible(false)}
          episodeData={{
            tvShowId: tvId,
            seasonNumber,
            episodeNumber,
            episodeName: episode.name,
            tvShowName: tvShow.name,
            posterPath: tvShow.poster_path,
          }}
          initialRating={userRating}
          onRatingSuccess={() => {}}
          onShowToast={(message) => toastRef.current?.show(message)}
        />
      )}
      {/* When the first watch or a rewatch happened (skipped with Quick Mark as Watched) */}
      {episode && (
        <MarkAsWatchedModal
          visible={watchDateSheet !== null}
          onClose={() => setWatchDateSheet(null)}
          movieTitle={episodeSubtitle}
          releaseDate={episode.air_date}
          releaseDateLabel={t('watched.airDate')}
          watchCount={watchCount}
          onMarkAsWatched={watchDateSheet === 'rewatch' ? saveRewatch : saveFirstWatch}
          successMessage={null}
          onShowToast={(message) => toastRef.current?.show(message)}
        />
      )}
      <NoteModal ref={noteSheetRef} />
      <AddToListModal
        ref={addToListModalRef}
        mediaItem={episodeListItem}
        onShowToast={(message, action) => toastRef.current?.show(message, { action })}
      />
      <ListActionsModal ref={personFavoriteSheetRef} actions={personFavoriteActions} />
      <Toast ref={toastRef} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  scrollView: {
    flex: 1,
  },
  contentContainer: {
    paddingBottom: SPACING.xl,
  },
  heroImage: {
    width: '100%',
    height: 300,
    backgroundColor: COLORS.surfaceLight,
  },
  heroGradient: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 150,
  },
  backButton: {
    position: 'absolute',
    top: SPACING.m,
    left: SPACING.m,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    borderRadius: BORDER_RADIUS.round,
    padding: SPACING.s,
  },
  content: {
    padding: SPACING.l,
  },
  title: {
    fontSize: FONT_SIZE.xl,
    fontFamily: FONT_FAMILY.bold,
    color: COLORS.text,
    marginBottom: SPACING.m,
  },
  hiddenTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.s,
    marginBottom: SPACING.m,
  },
  titleHiddenText: {
    fontSize: FONT_SIZE.xl,
    fontFamily: FONT_FAMILY.bold,
    color: COLORS.textSecondary,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.m,
    marginBottom: SPACING.m,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  metaText: {
    fontSize: FONT_SIZE.s,
    color: COLORS.textSecondary,
    flexShrink: 1, // wrap within its row instead of pushing siblings off
  },
  actionButtonsContainer: {
    marginTop: SPACING.xs,
    marginBottom: SPACING.l,
    gap: SPACING.s,
  },
  secondaryActions: {
    flexDirection: 'row',
    gap: SPACING.s,
    alignItems: 'center',
  },
  primaryActions: {
    gap: SPACING.s,
  },
  actionButtonWrapper: {
    flex: 1,
    height: BUTTON_HEIGHT,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    borderRadius: BORDER_RADIUS.m,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconButton: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  watchButtonFull: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs,
    paddingVertical: SPACING.m,
    borderRadius: BORDER_RADIUS.m,
  },
  unwatchButton: {
    backgroundColor: COLORS.surfaceLight,
    borderWidth: 1,
    borderColor: COLORS.success,
  },
  disabledButton: {
    opacity: 0.5,
  },
  watchButtonText: {
    fontSize: FONT_SIZE.m,
    color: COLORS.text,
    fontFamily: FONT_FAMILY.semiBold,
  },
  rewatchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: SPACING.s,
  },
  rewatchAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    paddingVertical: SPACING.xs,
    flexShrink: 1,
  },
  rewatchActionText: {
    fontSize: FONT_SIZE.s,
    color: COLORS.textSecondary,
    fontFamily: FONT_FAMILY.medium,
    flexShrink: 1,
  },
  trailerButton: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs,
    backgroundColor: COLORS.surfaceLight,
    paddingVertical: SPACING.m,
    paddingHorizontal: SPACING.l,
    borderRadius: BORDER_RADIUS.m,
  },
  trailerButtonText: {
    fontSize: FONT_SIZE.m,
    color: COLORS.text,
    fontFamily: FONT_FAMILY.semiBold,
  },
  overviewSection: {},
  sectionTitle: {
    fontSize: FONT_SIZE.l,
    fontFamily: FONT_FAMILY.bold,
    color: COLORS.text,
    marginBottom: SPACING.s,
  },
  overviewText: {
    fontSize: FONT_SIZE.m,
    color: COLORS.textSecondary,
    lineHeight: 24,
  },
  readMore: {
    fontSize: FONT_SIZE.m,
    marginTop: SPACING.xs,
  },
});
