import type { Episode } from '@/src/api/tmdb';
import { tmdbApi } from '@/src/api/tmdb';
import { EpisodeItem } from '@/src/components/tv/EpisodeItem';
import { RewatchSessionBanner } from '@/src/components/tv/RewatchSessionBanner';
import { RewatchStartDateModal } from '@/src/components/tv/RewatchStartDateModal';
import {
  SeasonItem,
  type BulkSeasonActionState,
  type SeasonWithEpisodes,
} from '@/src/components/tv/SeasonItem';
import { useSeasonScreenStyles } from '@/src/components/tv/seasonScreenStyles';
import AddToListModal, { type AddToListModalRef } from '@/src/components/AddToListModal';
import ListActionsModal, {
  type ListAction,
  type ListActionsModalRef,
} from '@/src/components/ListActionsModal';
import RatingModal from '@/src/components/RatingModal';
import Toast, { type ToastRef } from '@/src/components/ui/Toast';
import NoteModal, { type NoteModalRef } from '@/src/components/NotesModal';
import AppErrorState from '@/src/components/ui/AppErrorState';
import { FullScreenLoading } from '@/src/components/ui/FullScreenLoading';
import { SearchEmptyState } from '@/src/components/library/SearchEmptyState';
import { SearchableHeader } from '@/src/components/ui/SearchableHeader';
import LoadingModal from '@/src/components/ui/LoadingModal';
import { ACTIVE_OPACITY, COLORS } from '@/src/constants/theme';
import { useAccentColor } from '@/src/context/AccentColorProvider';
import { usePremium } from '@/src/context/PremiumContext';
import { useOpenShareCard } from '@/src/hooks/useOpenShareCard';
import { useAccountRequired } from '@/src/hooks/useAccountRequired';
import { useAuth } from '@/src/context/auth';
import { getMediaNoteQueryKey, useCanCreateNote, useNotes } from '@/src/hooks/useNotes';
import {
  type MarkAllEpisodesUnwatchedParams,
  type MarkAllEpisodesWatchedParams,
  type MarkEpisodeUnwatchedParams,
  type MarkEpisodeWatchedParams,
  useMarkAllEpisodesUnwatched,
  useMarkAllEpisodesWatched,
  useMarkEpisodeUnwatched,
  useMarkEpisodeWatched,
  useMarkShowAllEpisodesWatched,
  useShowEpisodeTracking,
} from '@/src/hooks/useEpisodeTracking';
import { useShowRewatches } from '@/src/hooks/useEpisodeRewatches';
import {
  useRewatchSession,
  useRewatchSessionActions,
  type SessionRewatchUndoRecord,
} from '@/src/hooks/useRewatchSession';
import { useUndoEpisodeChange } from '@/src/hooks/useEpisodeUndo';
import {
  countUndoEpisodes,
  needsEpisodeUndo,
  type EpisodeUndoRecord,
} from '@/src/types/episodeUndo';
import { showUndoToast } from '@/src/utils/undoToast';
import { useLists, useMediaLists } from '@/src/hooks/useLists';
import { useHeaderSearch } from '@/src/hooks/useHeaderSearch';
import { useCurrentTab } from '@/src/hooks/useNavigation';
import { usePreferences } from '@/src/hooks/usePreferences';
import { useProgressiveRender } from '@/src/hooks/useProgressiveRender';
import { useRatings } from '@/src/hooks/useRatings';
import { useSeasonActionOrder } from '@/src/hooks/useSeasonActionOrder';
import {
  buildTVSeasonsListRows,
  filterSeasonsBySearch,
  getSeasonHeaderRowIndex,
  type TVSeasonsListRow,
} from '@/src/screens/tvSeasonsListRows';
import { episodeTrackingService } from '@/src/services/EpisodeTrackingService';
import { noteService } from '@/src/services/NoteService';
import { screenStyles } from '@/src/styles/screenStyles';
import type { SeasonProgress, WatchedEpisode } from '@/src/types/episodeTracking';
import type { Note } from '@/src/types/note';
import { formatTmdbDate, hasEpisodeAired } from '@/src/utils/dateUtils';
import { buildEpisodeSpoilerKey, isSeasonSummarySpoiler } from '@/src/utils/episodeSpoilers';
import { useSpoilerProtection, useSpoilerReveal } from '@/src/hooks/useSpoilerProtection';
import { SpoilerCover } from '@/src/components/ui/SpoilerCover';
import { getMarkableEpisodes } from '@/src/utils/episodeEligibility';
import { MAX_REWATCHES_PER_EPISODE } from '@/src/types/episodeRewatches';
import {
  getRewatchSessionProgress,
  isInRewatchSessionScope,
  type RewatchSession,
} from '@/src/utils/rewatchSession';
import { getDisplayMediaTitle } from '@/src/utils/mediaTitle';
import { buildSeasonListItem } from '@/src/utils/seasonListItem';
import type { SeasonActionButtonId } from '@/src/utils/seasonActionOrder';
import { getListMembershipIcon, getListMembershipTint } from '@/src/utils/listIcons';
import { FlashList, type FlashListRef, type ListRenderItemInfo } from '@shopify/flash-list';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { AppIcon } from '@/src/components/ui/AppIcon';
import {
  ArrowLeft01Icon,
  Image01Icon,
  Note01Icon,
  NoteDoneIcon,
  Calendar03Icon,
  PlusSignIcon,
  RepeatIcon,
  RepeatOffIcon,
  Search01Icon,
  StarIcon,
  Tick02Icon,
} from '@hugeicons/core-free-icons';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  Text,
  TouchableOpacity,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const SCROLL_INITIAL_DELAY = 300;
const SCROLL_RETRY_INTERVAL = 100;
const SCROLL_MAX_ATTEMPTS = 20;
type OptimisticBulkAction = { action: 'mark' | 'unmark'; seasonNumber: number } | null;
// Filtering happens in filterSeasonsBySearch; useHeaderSearch only holds the search state.
const NO_ITEMS: never[] = [];
const getNoSearchText = () => '';

export default function TVSeasonsScreen() {
  const styles = useSeasonScreenStyles();
  const { accentColor } = useAccentColor();
  const { id, season } = useLocalSearchParams();
  const router = useRouter();
  const { t } = useTranslation();
  const currentTab = useCurrentTab();
  const tvId = Number(id);
  // Season 0 (specials) is a valid target, so check for a number rather than truthiness.
  const parsedTargetSeason = typeof season === 'string' && season !== '' ? Number(season) : NaN;
  const targetSeasonNumber =
    Number.isInteger(parsedTargetSeason) && parsedTargetSeason >= 0 ? parsedTargetSeason : null;
  const [expandedSeason, setExpandedSeason] = useState<number | null>(() => {
    return targetSeasonNumber;
  });

  const tvQuery = useQuery({
    queryKey: ['tv', tvId],
    queryFn: () => tmdbApi.getTVShowDetails(tvId),
    enabled: !!tvId,
  });

  const seasonQueries = useQuery({
    queryKey: ['tv', tvId, 'all-seasons'],
    queryFn: async () => {
      const show = await tmdbApi.getTVShowDetails(tvId);
      const seasonPromises = show.seasons
        .filter((s) => s.season_number >= 0) // Include season 0 (specials)
        .map((s) => tmdbApi.getSeasonDetails(tvId, s.season_number));
      return Promise.all(seasonPromises);
    },
    enabled: !!tvId,
  });

  const { data: episodeTracking } = useShowEpisodeTracking(tvId);
  // Rewatch counts for the badges (read only for shows that have rewatches).
  const { rewatches } = useShowRewatches(tvId);
  // A rewatch of the show or one season, if one is running (docs/season-rewatch-plan.md).
  const {
    session: rewatchSession,
    storedSession: storedRewatchSession,
    isStale: isRewatchSessionStale,
    countedKeys: rewatchCountedKeys,
  } = useRewatchSession(tvId);
  const rewatchActions = useRewatchSessionActions(tvId);
  const [isRewatchStartDateVisible, setIsRewatchStartDateVisible] = useState(false);
  const rewatchOptionsRef = useRef<ListActionsModalRef>(null);
  const [pendingRewatchKeys, setPendingRewatchKeys] = useState<ReadonlySet<string>>(
    () => new Set()
  );
  const { enabled: spoilerProtection } = useSpoilerProtection();
  const { isRevealed: isSpoilerRevealed, reveal: revealSpoiler } = useSpoilerReveal();

  // A season's summary stays covered until every aired episode in it is watched.
  const isSeasonOverviewHidden = useCallback(
    (season: {
      season_number: number;
      episodes?: { episode_number: number; air_date: string | null }[];
    }) =>
      !isSpoilerRevealed(`season-${season.season_number}`) &&
      isSeasonSummarySpoiler(
        spoilerProtection,
        episodeTracking?.episodes,
        season.season_number,
        (season.episodes ?? [])
          .filter((episode) => hasEpisodeAired(episode.air_date))
          .map((episode) => episode.episode_number)
      ),
    [episodeTracking?.episodes, isSpoilerRevealed, spoilerProtection]
  );
  const markWatched = useMarkEpisodeWatched();
  const markUnwatched = useMarkEpisodeUnwatched();
  const markAllWatched = useMarkAllEpisodesWatched();
  const markAllUnwatched = useMarkAllEpisodesUnwatched();
  const markShowAllWatched = useMarkShowAllEpisodesWatched();

  // Auto-add to Watching list hooks
  const { preferences } = usePreferences();
  const { membership: listMembership } = useMediaLists(tvId, 'tv');
  const { data: lists } = useLists();
  const { isPremium } = usePremium();

  // Calculate current count for 'currently-watching' list
  const currentlyWatchingList = lists?.find((l) => l.id === 'currently-watching');
  const currentListCount = currentlyWatchingList
    ? Object.keys(currentlyWatchingList.items || {}).length
    : 0;
  const show = tvQuery.data;
  const showName = show?.name ?? '';
  const showPosterPath = show?.poster_path ?? null;
  const showStatus = show?.status;
  const showFirstAirDate = show?.first_air_date;
  const showVoteAverage = show?.vote_average;
  const showGenreIds = show?.genres?.map((genre) => genre.id) || [];

  const { data: ratings } = useRatings();
  const seasonActionOrder = useSeasonActionOrder();
  const isAccountRequired = useAccountRequired();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const userId = user && !user.isAnonymous ? user.uid : undefined;
  const { data: allNotes } = useNotes();
  const canCreateNote = useCanCreateNote();
  const noteSheetRef = useRef<NoteModalRef | null>(null);
  const [openingNoteSeasonNumber, setOpeningNoteSeasonNumber] = useState<number | null>(null);
  const openShareCard = useOpenShareCard();

  // Progressive render: defer heavy content until navigation animation completes
  const { isReady } = useProgressiveRender();

  const listRef = useRef<FlashListRef<TVSeasonsListRow> | null>(null);
  const autoScrollAttemptsRef = useRef(0);
  const deferredBulkActionTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [hasScrolledToSeason, setHasScrolledToSeason] = useState(false);
  const [optimisticBulkAction, setOptimisticBulkAction] = useState<OptimisticBulkAction>(null);
  const [showWideMarkState, setShowWideMarkState] = useState<{
    isPending: boolean;
    isCancelling: boolean;
    current: number;
    total: number;
  } | null>(null);
  const cancelTokenRef = useRef<{ isCancelled: boolean }>({ isCancelled: false });
  const [selectedSeasonForRating, setSelectedSeasonForRating] = useState<SeasonWithEpisodes | null>(
    null
  );
  const addToListModalRef = useRef<AddToListModalRef>(null);
  const toastRef = useRef<ToastRef>(null);
  const [seasonForList, setSeasonForList] = useState<SeasonWithEpisodes | null>(null);

  // The lists holding each season of this show, for the add-to-list button's icon.
  const seasonListIdsByNumber = useMemo(() => {
    const listIdsBySeason = new Map<number, string[]>();
    lists?.forEach((list) => {
      Object.values(list.items ?? {}).forEach((item) => {
        if (
          item?.media_type === 'season' &&
          item.id === tvId &&
          typeof item.season_number === 'number'
        ) {
          const listIds = listIdsBySeason.get(item.season_number) ?? [];
          if (!listIds.includes(list.id)) {
            listIds.push(list.id);
          }
          listIdsBySeason.set(item.season_number, listIds);
        }
      });
    });
    return listIdsBySeason;
  }, [lists, tvId]);

  const seasonListItem = useMemo(
    () =>
      show && seasonForList
        ? buildSeasonListItem(
            show,
            seasonForList,
            t('media.seasonNumber', { number: seasonForList.season_number })
          )
        : undefined,
    [seasonForList, show, t]
  );

  // The modal reads its item when presented, so present it once the chosen season has rendered.
  useEffect(() => {
    if (seasonForList) {
      void addToListModalRef.current?.present();
    }
  }, [seasonForList]);

  const handleCloseSeasonAddToList = useCallback(() => setSeasonForList(null), []);

  const handleEpisodePress = useCallback(
    (episode: Episode, seasonNumber: number) => {
      if (!currentTab) {
        console.warn('Cannot navigate to episode: currentTab is null');
        return;
      }
      const path = `/(tabs)/${currentTab}/tv/${tvId}/season/${seasonNumber}/episode/${episode.episode_number}`;
      router.push(path as any);
    },
    [tvId, currentTab, router]
  );

  const handleShowTitlePress = useCallback(() => {
    const path = currentTab ? `/(tabs)/${currentTab}/tv/${tvId}` : `/tv/${tvId}`;
    router.push(path as any);
  }, [currentTab, tvId, router]);

  const undoEpisodeChange = useUndoEpisodeChange();

  /** Offers Undo for an episode action, once it has saved. */
  const offerEpisodeUndo = useCallback(
    (record: EpisodeUndoRecord | null | undefined, message: string) => {
      if (!record) return;
      showUndoToast(toastRef.current, message, () => undoEpisodeChange(record), t);
    },
    [t, undoEpisodeChange]
  );

  const handleMarkWatched = useCallback(
    (
      params: MarkEpisodeWatchedParams,
      callbacks?: { onSuccess?: () => void; onError?: (error: Error) => void }
    ) => {
      if (isAccountRequired()) {
        return;
      }
      markWatched.mutate(params, {
        onSuccess: (record) => {
          callbacks?.onSuccess?.();
          // A plain mark is undone by tapping again; offer Undo when it did more.
          if (record && needsEpisodeUndo(record)) {
            const count = countUndoEpisodes(record);
            offerEpisodeUndo(
              record,
              count > 1 ? t('watched.undoMarkedEpisodes', { count }) : t('library.markedAsWatched')
            );
          }
        },
        onError: callbacks?.onError,
      });
    },
    [isAccountRequired, markWatched, offerEpisodeUndo, t]
  );

  const handleMarkUnwatched = useCallback(
    (params: MarkEpisodeUnwatchedParams) => {
      if (isAccountRequired()) {
        return;
      }
      // Marking it again records a new date, so unwatching always offers Undo.
      markUnwatched.mutate(params, {
        onSuccess: (record) => offerEpisodeUndo(record, t('library.markedAsUnwatched')),
      });
    },
    [isAccountRequired, markUnwatched, offerEpisodeUndo, t]
  );

  const handleMarkAllWatched = useCallback(
    (params: MarkAllEpisodesWatchedParams) => {
      if (isAccountRequired()) {
        return;
      }

      const optimisticAction = {
        action: 'mark' as const,
        seasonNumber: params.seasonNumber,
      };
      setOptimisticBulkAction(optimisticAction);

      if (deferredBulkActionTimeoutRef.current) {
        clearTimeout(deferredBulkActionTimeoutRef.current);
      }

      deferredBulkActionTimeoutRef.current = setTimeout(() => {
        deferredBulkActionTimeoutRef.current = null;
        markAllWatched.mutate(
          {
            ...params,
            autoAddOptions: {
              showStatus,
              shouldAutoAdd: preferences.autoAddToWatching,
              listMembership,
              firstAirDate: showFirstAirDate,
              voteAverage: showVoteAverage,
              genreIds: showGenreIds,
              isPremium,
              currentListCount,
            },
          },
          {
            onSuccess: (record) => {
              const count = countUndoEpisodes(record);
              if (count > 0) {
                offerEpisodeUndo(record, t('watched.undoMarkedEpisodes', { count }));
              }
            },
            onSettled: () => {
              setOptimisticBulkAction((current) => {
                if (
                  current?.action === optimisticAction.action &&
                  current.seasonNumber === optimisticAction.seasonNumber
                ) {
                  return null;
                }
                return current;
              });
            },
          }
        );
      }, 0);
    },
    [
      isAccountRequired,
      markAllWatched,
      offerEpisodeUndo,
      t,
      showStatus,
      preferences.autoAddToWatching,
      listMembership,
      showFirstAirDate,
      showVoteAverage,
      showGenreIds,
      isPremium,
      currentListCount,
    ]
  );

  const handleMarkAllUnwatched = useCallback(
    (params: MarkAllEpisodesUnwatchedParams) => {
      if (isAccountRequired()) {
        return;
      }

      const optimisticAction = {
        action: 'unmark' as const,
        seasonNumber: params.seasonNumber,
      };
      setOptimisticBulkAction(optimisticAction);

      if (deferredBulkActionTimeoutRef.current) {
        clearTimeout(deferredBulkActionTimeoutRef.current);
      }

      deferredBulkActionTimeoutRef.current = setTimeout(() => {
        deferredBulkActionTimeoutRef.current = null;
        markAllUnwatched.mutate(params, {
          onSuccess: (record) => {
            if (record) {
              offerEpisodeUndo(
                record,
                t('watched.undoUnmarkedEpisodes', { count: countUndoEpisodes(record) })
              );
            }
          },
          onSettled: () => {
            setOptimisticBulkAction((current) => {
              if (
                current?.action === optimisticAction.action &&
                current.seasonNumber === optimisticAction.seasonNumber
              ) {
                return null;
              }
              return current;
            });
          },
        });
      }, 0);
    },
    [isAccountRequired, markAllUnwatched, offerEpisodeUndo, t]
  );

  const toggleSeason = useCallback((seasonNumber: number) => {
    setExpandedSeason((current) => (current === seasonNumber ? null : seasonNumber));
  }, []);

  const formatDate = useCallback(
    (dateString: string | null) => {
      if (!dateString) return t('common.tba');
      return formatTmdbDate(dateString);
    },
    [t]
  );

  const displayShowTitle = show
    ? getDisplayMediaTitle(show, !!preferences?.showOriginalTitles)
    : '';
  const seasons: SeasonWithEpisodes[] = seasonQueries.data || [];

  const {
    searchQuery,
    debouncedQuery,
    isSearchActive,
    activateSearch,
    deactivateSearch,
    setSearchQuery,
  } = useHeaderSearch({ items: NO_ITEMS, getSearchableText: getNoSearchText, debounceMs: 150 });
  const isFiltering = debouncedQuery.trim().length > 0;
  const getSeasonLabel = useCallback(
    (seasonData: SeasonWithEpisodes) =>
      seasonData.name || t('media.seasonNumber', { number: seasonData.season_number }),
    [t]
  );
  const visibleSeasons = useMemo(
    () => filterSeasonsBySearch(seasons, debouncedQuery, getSeasonLabel),
    [seasons, debouncedQuery, getSeasonLabel]
  );

  const seasonRows = useMemo(
    () => buildTVSeasonsListRows(visibleSeasons, expandedSeason),
    [visibleSeasons, expandedSeason]
  );

  // Results start at the top; clearing the search returns to where the full list was.
  const fullListOffsetRef = useRef(0);
  const lastSearchQueryRef = useRef(debouncedQuery);
  const handleListScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (isFiltering) return;
      fullListOffsetRef.current = event.nativeEvent.contentOffset.y;
    },
    [isFiltering]
  );
  useEffect(() => {
    if (lastSearchQueryRef.current === debouncedQuery) return;
    lastSearchQueryRef.current = debouncedQuery;

    const offset = isFiltering ? 0 : fullListOffsetRef.current;
    const frameId = requestAnimationFrame(() => {
      listRef.current?.scrollToOffset({ offset, animated: false });
    });
    return () => cancelAnimationFrame(frameId);
  }, [debouncedQuery, isFiltering]);
  const targetSeasonIndex = useMemo(
    () => getSeasonHeaderRowIndex(seasonRows, targetSeasonNumber),
    [seasonRows, targetSeasonNumber]
  );

  const regularSeasons = useMemo(() => {
    return seasons.filter((s) => s.season_number > 0);
  }, [seasons]);

  const unwatchedMarkableShowEpisodes = useMemo(() => {
    const result: Array<{ seasonNumber: number; episode: Episode }> = [];
    const allowUnreleased = !!preferences?.allowUnreleasedEpisodeWatches;
    const trackedEpisodes = episodeTracking?.episodes || {};

    regularSeasons.forEach((seasonData) => {
      (seasonData.episodes || []).forEach((episode) => {
        const episodeKey = `${seasonData.season_number}_${episode.episode_number}`;
        const isWatched = !!trackedEpisodes[episodeKey];
        if (isWatched) return;

        const isEligible =
          allowUnreleased || (!!episode.air_date && hasEpisodeAired(episode.air_date));
        if (isEligible) {
          result.push({
            seasonNumber: seasonData.season_number,
            episode,
          });
        }
      });
    });

    return result;
  }, [regularSeasons, episodeTracking?.episodes, preferences?.allowUnreleasedEpisodeWatches]);

  const isShowFullyWatched = useMemo(() => {
    if (regularSeasons.length === 0) return true;
    return unwatchedMarkableShowEpisodes.length === 0;
  }, [regularSeasons.length, unwatchedMarkableShowEpisodes.length]);

  // Every aired episode of the show watched: the show can be rewatched.
  const isEveryAiredEpisodeWatched = useMemo(() => {
    const aired = regularSeasons.flatMap((seasonData) =>
      (seasonData.episodes || [])
        .filter((episode) => hasEpisodeAired(episode.air_date))
        .map((episode) => `${seasonData.season_number}_${episode.episode_number}`)
    );
    return aired.length > 0 && aired.every((key) => !!episodeTracking?.episodes?.[key]);
  }, [regularSeasons, episodeTracking?.episodes]);

  // The aired episodes the running rewatch covers, and how far along it is.
  const rewatchAiredKeys = useMemo(() => {
    if (!rewatchSession) return [];
    return regularSeasons
      .filter((seasonData) => isInRewatchSessionScope(rewatchSession, seasonData.season_number))
      .flatMap((seasonData) =>
        (seasonData.episodes || [])
          .filter((episode) => hasEpisodeAired(episode.air_date))
          .map((episode) => `${seasonData.season_number}_${episode.episode_number}`)
      );
  }, [regularSeasons, rewatchSession]);
  const rewatchProgress = useMemo(
    () => (rewatchSession ? getRewatchSessionProgress(rewatchAiredKeys, rewatchCountedKeys) : null),
    [rewatchAiredKeys, rewatchCountedKeys, rewatchSession]
  );

  // The header's tick rewatches the show once every aired episode is watched (unless the whole
  // show is already being rewatched).
  const canRewatchShow =
    isEveryAiredEpisodeWatched && !(rewatchSession && rewatchSession.season === undefined);

  /** "Season 2", or the show's name for a whole-show rewatch. */
  const getRewatchName = useCallback(
    (session: RewatchSession) =>
      session.season === undefined
        ? displayShowTitle
        : (regularSeasons.find((seasonData) => seasonData.season_number === session.season)?.name ??
          t('media.seasonNumber', { number: session.season })),
    [displayShowTitle, regularSeasons, t]
  );

  // Clear a rewatch that ended without a tick here (nothing left watched in its scope, or
  // finished on another device, in Stremio or a sync). Each session once (by its start); only
  // that session is removed, so one started meanwhile stays.
  const clearedRewatchStartsRef = useRef(new Set<number>());
  const rewatchStoppingRef = useRef(false);
  useEffect(() => {
    if (!storedRewatchSession || rewatchStoppingRef.current) return;
    if (!isRewatchSessionStale && !rewatchProgress?.finished) return;
    const { startedAt } = storedRewatchSession;
    if (clearedRewatchStartsRef.current.has(startedAt)) return;
    clearedRewatchStartsRef.current.add(startedAt);
    rewatchActions.stop({ onlyIfStartedAt: startedAt }).catch((error) => {
      clearedRewatchStartsRef.current.delete(startedAt);
      console.warn('[TVSeasonsScreen] Could not clear an ended rewatch:', error);
    });
  }, [isRewatchSessionStale, rewatchActions, rewatchProgress?.finished, storedRewatchSession]);

  const showRewatchError = useCallback(
    (error: unknown) => {
      console.error('[TVSeasonsScreen] Rewatch change failed:', error);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      toastRef.current?.show(t('common.error'));
    },
    [t]
  );

  /** Starts rewatching the show, or one season, from now. */
  const startRewatch = useCallback(
    (season?: number) => {
      if (isAccountRequired()) return;
      const session: RewatchSession = {
        startedAt: Date.now(),
        ...(season !== undefined ? { season } : {}),
      };
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      rewatchActions
        .start(session, episodeTracking?.metadata?.hiddenFromProgress === true)
        .then(() => {
          toastRef.current?.show(t('rewatchSession.started', { name: getRewatchName(session) }));
        })
        .catch(showRewatchError);
      const firstSeason = season ?? regularSeasons[0]?.season_number;
      if (firstSeason !== undefined) setExpandedSeason(firstSeason);
    },
    [
      episodeTracking?.metadata?.hiddenFromProgress,
      getRewatchName,
      isAccountRequired,
      regularSeasons,
      rewatchActions,
      showRewatchError,
      t,
    ]
  );

  /** Asks before replacing a running rewatch with a new one. */
  const confirmStartRewatch = useCallback(
    (season?: number) => {
      const title =
        season === undefined
          ? t('rewatchSession.rewatchShowTitle', { show: displayShowTitle })
          : t('rewatchSession.rewatchSeasonTitle', {
              seasonName:
                regularSeasons.find((seasonData) => seasonData.season_number === season)?.name ??
                t('media.seasonNumber', { number: season }),
            });
      const replaces = rewatchSession
        ? t('rewatchSession.replaceMessage', {
            current:
              rewatchSession.season === undefined
                ? t('rewatchSession.wholeShow')
                : t('media.seasonNumber', { number: rewatchSession.season }),
          })
        : null;
      const message =
        season === undefined
          ? [t('rewatchSession.rewatchShowMessage'), replaces].filter(Boolean).join(' ')
          : replaces;
      if (season !== undefined && !message) {
        startRewatch(season);
        return;
      }
      Alert.alert(title, message ?? undefined, [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text:
            season === undefined
              ? t('rewatchSession.rewatchShow')
              : t('rewatchSession.rewatchSeason'),
          onPress: () => startRewatch(season),
        },
      ]);
    },
    [displayShowTitle, regularSeasons, rewatchSession, startRewatch, t]
  );

  /** Whether logging `keys` finishes the running rewatch. */
  const willFinishRewatch = useCallback(
    (keys: readonly string[]) =>
      rewatchAiredKeys.length > 0 &&
      rewatchAiredKeys.every((key) => rewatchCountedKeys.has(key) || keys.includes(key)),
    [rewatchAiredKeys, rewatchCountedKeys]
  );

  const setRewatchKeysPending = useCallback((keys: readonly string[], pending: boolean) => {
    setPendingRewatchKeys((current) => {
      const next = new Set(current);
      keys.forEach((key) => (pending ? next.add(key) : next.delete(key)));
      return next;
    });
  }, []);

  /** After a log finished the rewatch: says so, with Undo bringing everything back. */
  const announceRewatchFinished = useCallback(
    (session: RewatchSession, undo: () => Promise<unknown>) => {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showUndoToast(
        toastRef.current,
        t('rewatchSession.finished', { name: getRewatchName(session) }),
        undo,
        t
      );
    },
    [getRewatchName, t]
  );

  /** Ticks a watched episode in the rewatch: logs a rewatch of it, dated now. */
  const handleLogEpisodeRewatch = useCallback(
    async (episodeKey: string) => {
      if (isAccountRequired() || !rewatchSession) return;
      const session = rewatchSession;
      const finishes = willFinishRewatch([episodeKey]);
      if (finishes) rewatchStoppingRef.current = true;
      setRewatchKeysPending([episodeKey], true);
      try {
        const record = await rewatchActions.logRewatches([episodeKey], { endSession: finishes });
        if (finishes) {
          announceRewatchFinished(session, () => rewatchActions.undoLogRewatches(record));
        }
      } catch (error) {
        showRewatchError(error);
      } finally {
        rewatchStoppingRef.current = false;
        setRewatchKeysPending([episodeKey], false);
      }
    },
    [
      announceRewatchFinished,
      isAccountRequired,
      rewatchActions,
      rewatchSession,
      setRewatchKeysPending,
      showRewatchError,
      willFinishRewatch,
    ]
  );

  /** Un-ticks an episode in the rewatch: takes back its latest watch since the start. */
  const handleUntickEpisodeRewatch = useCallback(
    async (episodeKey: string) => {
      if (isAccountRequired()) return;
      setRewatchKeysPending([episodeKey], true);
      try {
        const removed = await rewatchActions.untick(episodeKey);
        if (!removed) {
          // Counted only because it's at the rewatch limit: there's no rewatch to take back.
          toastRef.current?.show(
            t('watched.rewatchLimit', { count: MAX_REWATCHES_PER_EPISODE + 1 })
          );
        }
      } catch (error) {
        showRewatchError(error);
      } finally {
        setRewatchKeysPending([episodeKey], false);
      }
    },
    [isAccountRequired, rewatchActions, setRewatchKeysPending, showRewatchError, t]
  );

  /**
   * Marks a season of the rewatch as rewatched: a rewatch of each watched episode not rewatched
   * yet, and a first watch of episodes never watched. Offers Undo for all of it.
   */
  const handleMarkSeasonRewatched = useCallback(
    async (seasonData: SeasonWithEpisodes, keysToLog: string[], unwatchedEpisodes: Episode[]) => {
      if (isAccountRequired() || !rewatchSession) return;
      const session = rewatchSession;
      const markedKeys = unwatchedEpisodes.map(
        (episode) => `${seasonData.season_number}_${episode.episode_number}`
      );
      const finishes = willFinishRewatch([...keysToLog, ...markedKeys]);
      if (finishes) rewatchStoppingRef.current = true;
      const allKeys = [...keysToLog, ...markedKeys];
      setRewatchKeysPending(allKeys, true);
      try {
        const markRecord =
          unwatchedEpisodes.length > 0
            ? await markAllWatched.mutateAsync({
                tvShowId: tvId,
                seasonNumber: seasonData.season_number,
                episodes: unwatchedEpisodes,
                showMetadata: { tvShowName: showName, posterPath: showPosterPath },
              })
            : null;
        const logRecord: SessionRewatchUndoRecord = await rewatchActions.logRewatches(keysToLog, {
          endSession: finishes,
        });
        const undo = async () => {
          await rewatchActions.undoLogRewatches(logRecord);
          if (markRecord) await undoEpisodeChange(markRecord);
        };
        if (finishes) {
          announceRewatchFinished(session, undo);
        } else {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          showUndoToast(
            toastRef.current,
            t('rewatchSession.undoLogged', { count: allKeys.length }),
            undo,
            t
          );
        }
      } catch (error) {
        showRewatchError(error);
      } finally {
        rewatchStoppingRef.current = false;
        setRewatchKeysPending(allKeys, false);
      }
    },
    [
      announceRewatchFinished,
      isAccountRequired,
      markAllWatched,
      rewatchActions,
      rewatchSession,
      setRewatchKeysPending,
      showName,
      showPosterPath,
      showRewatchError,
      t,
      tvId,
      undoEpisodeChange,
      willFinishRewatch,
    ]
  );

  /** The banner's ⋯ menu: change the start date, or stop. Both open after the sheet closes. */
  const rewatchOptions = useMemo<ListAction[]>(
    () => [
      {
        id: 'change-start-date',
        icon: Calendar03Icon,
        label: t('rewatchSession.changeStartDate'),
        opensSheet: true,
        onPress: () => setIsRewatchStartDateVisible(true),
      },
      {
        id: 'stop-rewatching',
        icon: RepeatOffIcon,
        label: t('rewatchSession.stop'),
        color: COLORS.error,
        opensSheet: true,
        onPress: () =>
          Alert.alert(t('rewatchSession.stopTitle'), t('rewatchSession.stopMessage'), [
            { text: t('common.cancel'), style: 'cancel' },
            {
              text: t('rewatchSession.stop'),
              style: 'destructive',
              onPress: () => {
                rewatchActions.stop().catch(showRewatchError);
              },
            },
          ]),
      },
    ],
    [rewatchActions, showRewatchError, t]
  );
  const handleRewatchOptions = useCallback(() => {
    void rewatchOptionsRef.current?.present();
  }, []);

  /** A new start date: watches from the start of that day count. */
  const handleRewatchStartDateSelect = useCallback(
    (date: Date) => {
      setIsRewatchStartDateVisible(false);
      if (!rewatchSession) return;
      const startOfDay = new Date(date);
      startOfDay.setHours(0, 0, 0, 0);
      rewatchActions
        .update({ ...rewatchSession, startedAt: Math.min(startOfDay.getTime(), Date.now()) })
        .catch(showRewatchError);
    },
    [rewatchActions, rewatchSession, showRewatchError]
  );

  const bulkActionState = useMemo<BulkSeasonActionState>(() => {
    if (optimisticBulkAction) {
      return {
        action: optimisticBulkAction.action,
        seasonNumber: optimisticBulkAction.seasonNumber,
        isPending: true,
      };
    }

    if (markAllWatched.isPending) {
      return {
        action: 'mark',
        seasonNumber: markAllWatched.variables?.seasonNumber ?? null,
        isPending: true,
      };
    }

    if (markAllUnwatched.isPending) {
      return {
        action: 'unmark',
        seasonNumber: markAllUnwatched.variables?.seasonNumber ?? null,
        isPending: true,
      };
    }

    return {
      action: null,
      seasonNumber: null,
      isPending: false,
    };
  }, [
    optimisticBulkAction,
    markAllWatched.isPending,
    markAllWatched.variables,
    markAllUnwatched.isPending,
    markAllUnwatched.variables,
  ]);

  const isAnyBulkActionPending =
    bulkActionState.isPending || !!showWideMarkState?.isPending || markShowAllWatched.isPending;
  const isHeaderTickDisabled = isAnyBulkActionPending || (isShowFullyWatched && !canRewatchShow);
  const offersShowRewatch = isShowFullyWatched && canRewatchShow;

  const handleCancelShowWideMark = useCallback(() => {
    cancelTokenRef.current.isCancelled = true;
    setShowWideMarkState((current) => (current ? { ...current, isCancelling: true } : null));
  }, []);

  const handleHeaderMarkAllPress = useCallback(() => {
    if (isAccountRequired()) {
      return;
    }

    if (isAnyBulkActionPending) {
      return;
    }

    if (unwatchedMarkableShowEpisodes.length === 0) {
      // Everything is watched: the same button rewatches the show.
      if (canRewatchShow) confirmStartRewatch();
      return;
    }

    const allowUnreleased = !!preferences?.allowUnreleasedEpisodeWatches;
    const title = t('watched.markAllEpisodesTitle');
    const message = allowUnreleased
      ? t('watched.markAllShowEpisodesWithUnreleasedConfirm')
      : t('watched.markAllShowEpisodesConfirm', { count: unwatchedMarkableShowEpisodes.length });

    Alert.alert(title, message, [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('watched.markAll'),
        onPress: () => {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          cancelTokenRef.current = { isCancelled: false };
          setShowWideMarkState({
            isPending: true,
            isCancelling: false,
            current: 0,
            total: unwatchedMarkableShowEpisodes.length,
          });

          markShowAllWatched.mutate(
            {
              tvShowId: tvId,
              episodesToMark: unwatchedMarkableShowEpisodes,
              showMetadata: {
                tvShowName: showName,
                posterPath: showPosterPath,
              },
              autoAddOptions: {
                showStatus,
                shouldAutoAdd: preferences?.autoAddToWatching,
                listMembership,
                firstAirDate: showFirstAirDate,
                voteAverage: showVoteAverage,
                genreIds: showGenreIds,
                isPremium,
                currentListCount,
              },
              options: {
                batchSize: 10,
                delayMs: 300,
                isCancelled: () => cancelTokenRef.current.isCancelled,
                onProgress: (markedCount, totalCount) => {
                  setShowWideMarkState((current) =>
                    current
                      ? {
                          ...current,
                          current: markedCount,
                          total: totalCount,
                        }
                      : null
                  );
                },
              },
            },
            {
              onSettled: () => {
                setShowWideMarkState(null);
              },
            }
          );
        },
      },
    ]);
  }, [
    isAccountRequired,
    unwatchedMarkableShowEpisodes,
    isAnyBulkActionPending,
    canRewatchShow,
    confirmStartRewatch,
    preferences?.allowUnreleasedEpisodeWatches,
    preferences?.autoAddToWatching,
    t,
    markShowAllWatched,
    tvId,
    showName,
    showPosterPath,
    showStatus,
    listMembership,
    showFirstAirDate,
    showVoteAverage,
    showGenreIds,
    isPremium,
    currentListCount,
  ]);

  const loadingModalMessage =
    bulkActionState.action === 'unmark'
      ? `${t('watched.unmarkAll')}...`
      : `${t('watched.markAll')}...`;

  const episodeRatingsById = useMemo(() => {
    const map = new Map<string, number>();

    (ratings || []).forEach((rating) => {
      if (rating.mediaType === 'episode') {
        map.set(rating.id, rating.rating);
      }
    });

    return map;
  }, [ratings]);

  const seasonRatingsById = useMemo(() => {
    const map = new Map<string, number>();

    (ratings || []).forEach((rating) => {
      if (rating.mediaType === 'season') {
        map.set(rating.id, rating.rating);
      }
    });

    return map;
  }, [ratings]);

  const handleOpenSeasonAddToList = useCallback(
    (seasonData: SeasonWithEpisodes) => {
      if (isAccountRequired()) {
        return;
      }

      setSeasonForList(seasonData);
    },
    [isAccountRequired]
  );

  const handleOpenSeasonRating = useCallback(
    (seasonData: SeasonWithEpisodes) => {
      if (isAccountRequired()) {
        return;
      }

      setSelectedSeasonForRating(seasonData);
    },
    [isAccountRequired]
  );

  const seasonNotesByNumber = useMemo(() => {
    const map = new Map<number, Note>();
    const notesList = Array.isArray(allNotes) ? allNotes : [];

    notesList.forEach((note) => {
      if (note.mediaType === 'season' && note.mediaId === tvId) {
        map.set(note.seasonNumber as number, note);
      }
    });

    return map;
  }, [allNotes, tvId]);

  const handleOpenSeasonNote = useCallback(
    async (seasonData: SeasonWithEpisodes) => {
      if (isAccountRequired() || openingNoteSeasonNumber !== null) {
        return;
      }

      const seasonNumber = seasonData.season_number;
      setOpeningNoteSeasonNumber(seasonNumber);

      try {
        const detailKey = getMediaNoteQueryKey(userId, 'season', tvId, seasonNumber);
        let resolvedNote =
          queryClient.getQueryData<Note | null>(detailKey) ??
          seasonNotesByNumber.get(seasonNumber) ??
          null;

        if (resolvedNote) {
          queryClient.setQueryData<Note | null>(detailKey, resolvedNote);
        } else if (userId) {
          try {
            const fetchedNote = await queryClient.fetchQuery({
              queryKey: detailKey,
              queryFn: () => noteService.getNote(userId, 'season', tvId, seasonNumber),
            });
            resolvedNote = fetchedNote;
          } catch (error) {
            console.error('[TVSeasonsScreen] Failed to load season note:', error);
            Alert.alert(t('common.error'), t('common.tryAgain'));
            return;
          }
        }

        if (!resolvedNote) {
          try {
            const canCreate = await canCreateNote({
              mediaType: 'season',
              mediaId: tvId,
              seasonNumber,
            });
            if (!canCreate) {
              return;
            }
          } catch (error) {
            console.error('[TVSeasonsScreen] Failed to check note limit:', error);
            Alert.alert(t('common.error'), t('common.tryAgain'));
            return;
          }
        }

        await noteSheetRef.current?.present({
          mediaType: 'season',
          mediaId: tvId,
          seasonNumber,
          posterPath: seasonData.poster_path ?? showPosterPath,
          mediaTitle: displayShowTitle
            ? `${displayShowTitle} - ${seasonData.name || t('media.seasonNumber', { number: seasonNumber })}`
            : seasonData.name || t('media.seasonNumber', { number: seasonNumber }),
          showId: tvId,
          initialNote: resolvedNote?.content ?? '',
        });
      } finally {
        setOpeningNoteSeasonNumber(null);
      }
    },
    [
      isAccountRequired,
      openingNoteSeasonNumber,
      queryClient,
      seasonNotesByNumber,
      userId,
      canCreateNote,
      displayShowTitle,
      showPosterPath,
      t,
      tvId,
    ]
  );

  const seasonProgressBySeasonNumber = useMemo(() => {
    const progressMap = new Map<number, SeasonProgress>();

    seasons.forEach((seasonData) => {
      progressMap.set(
        seasonData.season_number,
        episodeTrackingService.calculateSeasonProgress(
          seasonData.season_number,
          seasonData.episodes || [],
          episodeTracking?.episodes || {},
          !!preferences?.allowUnreleasedEpisodeWatches
        )
      );
    });

    return progressMap;
  }, [seasons, episodeTracking?.episodes, preferences?.allowUnreleasedEpisodeWatches]);

  const getProjectedSeasonProgress = useCallback(
    (seasonData: SeasonWithEpisodes, episode: Episode): SeasonProgress => {
      const projectedWatchedEpisodes: Record<string, WatchedEpisode> = {
        ...(episodeTracking?.episodes || {}),
      };
      const episodesToMark = [episode];

      if (preferences.markPreviousEpisodesWatched) {
        episodesToMark.push(
          ...(seasonData.episodes || []).filter(
            (candidate) => candidate.episode_number < episode.episode_number
          )
        );
      }

      episodesToMark.forEach((candidate) => {
        const episodeKey = `${seasonData.season_number}_${candidate.episode_number}`;
        projectedWatchedEpisodes[episodeKey] = {
          episodeId: candidate.id,
          tvShowId: tvId,
          seasonNumber: seasonData.season_number,
          episodeNumber: candidate.episode_number,
          watchedAt: Date.now(),
          episodeName: candidate.name,
          episodeAirDate: candidate.air_date,
        };
      });

      return episodeTrackingService.calculateSeasonProgress(
        seasonData.season_number,
        seasonData.episodes || [],
        projectedWatchedEpisodes,
        !!preferences?.allowUnreleasedEpisodeWatches
      );
    },
    [
      episodeTracking?.episodes,
      preferences.markPreviousEpisodesWatched,
      preferences?.allowUnreleasedEpisodeWatches,
      tvId,
    ]
  );

  useEffect(() => {
    setHasScrolledToSeason(false);
    autoScrollAttemptsRef.current = 0;
  }, [tvId, targetSeasonNumber]);

  useEffect(() => {
    return () => {
      if (deferredBulkActionTimeoutRef.current) {
        clearTimeout(deferredBulkActionTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (
      targetSeasonNumber === null ||
      hasScrolledToSeason ||
      targetSeasonIndex < 0 ||
      seasonRows.length === 0
    ) {
      return;
    }

    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    let isCancelled = false;

    const tryScroll = async () => {
      if (isCancelled) {
        return;
      }

      if (!listRef.current) {
        if (autoScrollAttemptsRef.current >= SCROLL_MAX_ATTEMPTS) {
          if (!isCancelled) {
            console.warn(`Could not scroll to season ${targetSeasonNumber} - list not ready`);
            setHasScrolledToSeason(true);
          }
          return;
        }

        autoScrollAttemptsRef.current += 1;
        timeoutId = setTimeout(tryScroll, SCROLL_RETRY_INTERVAL);
        return;
      }

      try {
        await listRef.current.scrollToIndex({
          index: targetSeasonIndex,
          animated: true,
          viewPosition: 0,
        });
        if (!isCancelled) {
          setHasScrolledToSeason(true);
        }
      } catch {
        if (autoScrollAttemptsRef.current >= SCROLL_MAX_ATTEMPTS) {
          if (!isCancelled) {
            console.warn(`Could not scroll to season ${targetSeasonNumber} - list not ready`);
            setHasScrolledToSeason(true);
          }
          return;
        }

        autoScrollAttemptsRef.current += 1;
        timeoutId = setTimeout(tryScroll, SCROLL_RETRY_INTERVAL);
      }
    };

    timeoutId = setTimeout(tryScroll, SCROLL_INITIAL_DELAY);

    return () => {
      isCancelled = true;
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
    };
  }, [targetSeasonNumber, hasScrolledToSeason, targetSeasonIndex, seasonRows.length]);

  const handleOpenSeasonShareCard = useCallback(
    (seasonData: SeasonWithEpisodes) => {
      const progress = seasonProgressBySeasonNumber.get(seasonData.season_number);
      if (!progress) return;

      openShareCard([
        {
          kind: 'progress',
          showTitle: displayShowTitle,
          seasonTitle:
            seasonData.name || t('media.seasonNumber', { number: seasonData.season_number }),
          seasonYear: seasonData.air_date?.split('-')[0] ?? '',
          watchedCount: progress.watchedCount,
          totalCount: progress.progressTotalCount,
          userRating: seasonRatingsById.get(`season-${tvId}-${seasonData.season_number}`) || 0,
          posterPath: seasonData.poster_path ?? showPosterPath,
          backdropPath: show?.backdrop_path ?? null,
        },
      ]);
    },
    [
      displayShowTitle,
      openShareCard,
      seasonProgressBySeasonNumber,
      seasonRatingsById,
      show?.backdrop_path,
      showPosterPath,
      t,
      tvId,
    ]
  );

  const renderRow = useCallback(
    ({ item }: ListRenderItemInfo<TVSeasonsListRow>) => {
      if (item.type === 'season-header') {
        const seasonData = item.season;

        return (
          <SeasonItem
            season={seasonData}
            tvId={tvId}
            showName={showName}
            showPosterPath={showPosterPath}
            isExpanded={expandedSeason === seasonData.season_number}
            onToggle={() => toggleSeason(seasonData.season_number)}
            onEpisodePress={handleEpisodePress}
            onMarkWatched={handleMarkWatched}
            onMarkUnwatched={handleMarkUnwatched}
            onMarkAllWatched={handleMarkAllWatched}
            onMarkAllUnwatched={handleMarkAllUnwatched}
            episodeTracking={episodeTracking}
            markWatchedPending={markWatched.isPending}
            markUnwatchedPending={markUnwatched.isPending}
            markWatchedVariables={markWatched.variables}
            markUnwatchedVariables={markUnwatched.variables}
            formatDate={formatDate}
            ratings={ratings}
            showStatus={showStatus}
            autoAddToWatching={preferences.autoAddToWatching}
            listMembership={listMembership}
            firstAirDate={showFirstAirDate}
            voteAverage={showVoteAverage}
            markPreviousEpisodesWatched={!!preferences.markPreviousEpisodesWatched}
            allowUnreleasedEpisodeWatches={!!preferences.allowUnreleasedEpisodeWatches}
            isPremium={isPremium}
            currentListCount={currentListCount}
            showEpisodes={false}
            bulkActionState={bulkActionState}
            spoilerProtection={spoilerProtection}
            rewatches={rewatches}
            isOverviewHidden={isSeasonOverviewHidden(seasonData)}
            onRevealOverview={() => revealSpoiler(`season-${seasonData.season_number}`)}
            t={t}
          />
        );
      }

      if (item.type === 'season-details') {
        const seasonData = item.season;
        const seasonEpisodes = seasonData.episodes || [];
        const markableEpisodes = getMarkableEpisodes(
          seasonEpisodes,
          !!preferences.allowUnreleasedEpisodeWatches
        );
        const watchedSeasonEpisodes = seasonEpisodes.filter((episode) => {
          const episodeKey = `${seasonData.season_number}_${episode.episode_number}`;
          return !!episodeTracking?.episodes?.[episodeKey];
        });
        const allMarkableEpisodesWatched =
          markableEpisodes.length > 0 &&
          markableEpisodes.every((episode) => {
            const episodeKey = `${seasonData.season_number}_${episode.episode_number}`;
            return !!episodeTracking?.episodes?.[episodeKey];
          });
        const hasBulkMarkableEpisodes = markableEpisodes.length > 0;
        const hasWatchedEpisodesToUnmark = watchedSeasonEpisodes.length > 0;
        const hasSeasonProgress =
          (seasonProgressBySeasonNumber.get(seasonData.season_number)?.watchedCount ?? 0) > 0;
        const shouldOfferUnmarkAll =
          (markableEpisodes.length === 0 && hasWatchedEpisodesToUnmark) ||
          allMarkableEpisodesWatched;
        const markAllUsesGenericCopy = markableEpisodes.some(
          (episode) => !hasEpisodeAired(episode.air_date)
        );
        const unmarkAllUsesGenericCopy = watchedSeasonEpisodes.some(
          (episode) => !hasEpisodeAired(episode.air_date)
        );
        const shouldShowMarkAllButton = hasBulkMarkableEpisodes || hasWatchedEpisodesToUnmark;
        // In a rewatch, the season's tick is about rewatching it.
        const isSeasonInRewatch =
          !!rewatchSession && isInRewatchSessionScope(rewatchSession, seasonData.season_number);
        const airedSeasonEpisodes = seasonEpisodes.filter((episode) =>
          hasEpisodeAired(episode.air_date)
        );
        const seasonKey = (episode: Episode) =>
          `${seasonData.season_number}_${episode.episode_number}`;
        const isSeasonRewatched =
          isSeasonInRewatch &&
          airedSeasonEpisodes.length > 0 &&
          airedSeasonEpisodes.every((episode) => rewatchCountedKeys.has(seasonKey(episode)));
        // Every aired episode watched: the season can be rewatched (unless it already is).
        const canRewatchSeason =
          shouldOfferUnmarkAll &&
          !isSeasonInRewatch &&
          seasonData.season_number > 0 &&
          airedSeasonEpisodes.length > 0 &&
          airedSeasonEpisodes.every((episode) => !!episodeTracking?.episodes?.[seasonKey(episode)]);
        const isSeasonTickActive = isSeasonInRewatch ? isSeasonRewatched : shouldOfferUnmarkAll;
        const isBulkActionPending =
          !!bulkActionState.isPending &&
          bulkActionState.seasonNumber === seasonData.season_number &&
          !!bulkActionState.action;
        const seasonDocId = `season-${tvId}-${seasonData.season_number}`;
        const seasonUserRating = seasonRatingsById.get(seasonDocId) || 0;
        const hasSeasonNote = seasonNotesByNumber.has(seasonData.season_number);
        // Same icon rules as a show's page: the list's own icon and color when the season is
        // in one list, the multiple-lists icon when it's in several.
        const seasonListIds = seasonListIdsByNumber.get(seasonData.season_number) ?? [];
        const isSeasonInAnyList = seasonListIds.length > 0;
        const seasonListMembershipIcon = getListMembershipIcon(seasonListIds, accentColor);
        const seasonListIcon = seasonListMembershipIcon?.icon ?? PlusSignIcon;
        const seasonListColor = seasonListMembershipIcon?.color ?? COLORS.white;
        const isOpeningSeasonNote = openingNoteSeasonNumber === seasonData.season_number;
        const displaySeasonUserRating = Number.isInteger(seasonUserRating)
          ? seasonUserRating.toString()
          : seasonUserRating.toFixed(1);

        const seasonName =
          seasonData.name || t('media.seasonNumber', { number: seasonData.season_number });

        const handleMarkAllPress = () => {
          if (!hasBulkMarkableEpisodes && !hasWatchedEpisodesToUnmark) return;

          if (isSeasonInRewatch && !isSeasonRewatched) {
            // Rewatch whatever of the season isn't rewatched yet.
            const keysToLog = markableEpisodes
              .filter(
                (episode) =>
                  !!episodeTracking?.episodes?.[seasonKey(episode)] &&
                  !rewatchCountedKeys.has(seasonKey(episode))
              )
              .map(seasonKey);
            const unwatchedEpisodes = markableEpisodes.filter(
              (episode) => !episodeTracking?.episodes?.[seasonKey(episode)]
            );
            const count = keysToLog.length + unwatchedEpisodes.length;
            if (count === 0) return;
            Alert.alert(
              t('rewatchSession.markSeasonTitle'),
              t('rewatchSession.markSeasonMessage', { count, seasonName }),
              [
                { text: t('common.cancel'), style: 'cancel' },
                {
                  text: t('watched.markAll'),
                  onPress: () => {
                    void handleMarkSeasonRewatched(seasonData, keysToLog, unwatchedEpisodes);
                  },
                },
              ]
            );
            return;
          }

          if (canRewatchSeason) {
            // Watched in full: rewatch it, or unmark it all.
            Alert.alert(seasonName, t('rewatchSession.seasonMenuMessage', { seasonName }), [
              { text: t('common.cancel'), style: 'cancel' },
              {
                text: t('watched.unmarkAll'),
                style: 'destructive',
                onPress: () => {
                  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                  handleMarkAllUnwatched({
                    tvShowId: tvId,
                    seasonNumber: seasonData.season_number,
                    episodes: watchedSeasonEpisodes,
                  });
                },
              },
              {
                text: t('rewatchSession.rewatchSeason'),
                onPress: () => confirmStartRewatch(seasonData.season_number),
              },
            ]);
            return;
          }

          if (shouldOfferUnmarkAll) {
            Alert.alert(
              t('watched.unmarkAllEpisodesTitle'),
              t(
                unmarkAllUsesGenericCopy
                  ? 'watched.unmarkAllEpisodesConfirm'
                  : 'watched.unmarkAllAiredEpisodesConfirm',
                {
                  count: watchedSeasonEpisodes.length,
                  seasonName:
                    seasonData.name ||
                    t('media.seasonNumber', { number: seasonData.season_number }),
                }
              ),
              [
                { text: t('common.cancel'), style: 'cancel' },
                {
                  text: t('watched.unmarkAll'),
                  onPress: () => {
                    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

                    handleMarkAllUnwatched({
                      tvShowId: tvId,
                      seasonNumber: seasonData.season_number,
                      episodes: watchedSeasonEpisodes,
                    });
                  },
                },
              ]
            );
            return;
          }

          Alert.alert(
            t('watched.markAllEpisodesTitle'),
            t(
              markAllUsesGenericCopy
                ? 'watched.markAllEpisodesConfirm'
                : 'watched.markAllAiredEpisodesConfirm',
              {
                count: markableEpisodes.length,
                seasonName:
                  seasonData.name || t('media.seasonNumber', { number: seasonData.season_number }),
              }
            ),
            [
              { text: t('common.cancel'), style: 'cancel' },
              {
                text: t('watched.markAll'),
                onPress: () => {
                  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

                  handleMarkAllWatched({
                    tvShowId: tvId,
                    seasonNumber: seasonData.season_number,
                    episodes: markableEpisodes,
                    showMetadata: {
                      tvShowName: showName,
                      posterPath: showPosterPath,
                    },
                  });
                },
              },
            ]
          );
        };

        // Each button of this season, or null where it doesn't apply. They're shown in the
        // order chosen in Settings (Reorder Action Buttons > Seasons).
        const seasonActionButtons: Record<SeasonActionButtonId, React.ReactNode> = {
          markAll: shouldShowMarkAllButton ? (
            <TouchableOpacity
              key="markAll"
              style={[
                styles.seasonActionButton,
                isSeasonTickActive && styles.seasonActionButtonActive,
                isBulkActionPending && styles.seasonActionButtonDisabled,
              ]}
              onPress={handleMarkAllPress}
              disabled={isBulkActionPending}
              activeOpacity={ACTIVE_OPACITY}
              accessibilityRole="button"
              accessibilityLabel={
                isSeasonTickActive ? t('watched.unmarkAll') : t('watched.markAll')
              }
              testID={`season-mark-all-button-${seasonData.season_number}`}
            >
              {isBulkActionPending ? (
                <ActivityIndicator
                  size="small"
                  color={COLORS.white}
                  testID={`season-mark-all-spinner-${seasonData.season_number}`}
                />
              ) : (
                <AppIcon
                  icon={Tick02Icon}
                  size={24}
                  color={isSeasonTickActive ? accentColor : COLORS.white}
                />
              )}
            </TouchableOpacity>
          ) : null,
          rating: (
            <TouchableOpacity
              key="rating"
              style={[
                styles.seasonActionButton,
                seasonUserRating > 0 && styles.seasonActionButtonActive,
              ]}
              onPress={() => handleOpenSeasonRating(seasonData)}
              activeOpacity={ACTIVE_OPACITY}
              accessibilityRole="button"
              accessibilityLabel={t('tvSeasons.rateSeason')}
              testID={`season-rate-button-${seasonData.season_number}`}
            >
              <View style={styles.seasonActionButtonContent}>
                <AppIcon
                  icon={StarIcon}
                  // Smaller beside the rating so it sits with the text; full size on its own.
                  size={seasonUserRating > 0 ? 16 : 24}
                  color={seasonUserRating > 0 ? accentColor : COLORS.white}
                  fill={seasonUserRating > 0 ? accentColor : 'transparent'}
                />
                {seasonUserRating > 0 && (
                  <Text
                    style={[styles.seasonActionButtonText, styles.seasonActionButtonTextActive]}
                  >
                    {displaySeasonUserRating}
                  </Text>
                )}
              </View>
            </TouchableOpacity>
          ),
          note: (
            <TouchableOpacity
              key="note"
              style={[styles.seasonActionButton, hasSeasonNote && styles.seasonActionButtonActive]}
              onPress={() => handleOpenSeasonNote(seasonData)}
              disabled={isOpeningSeasonNote}
              activeOpacity={ACTIVE_OPACITY}
              accessibilityRole="button"
              accessibilityLabel={hasSeasonNote ? t('notes.editNote') : t('notes.addNote')}
              testID={`season-note-button-${seasonData.season_number}`}
            >
              {isOpeningSeasonNote ? (
                <ActivityIndicator
                  size="small"
                  color={COLORS.white}
                  testID={`season-note-spinner-${seasonData.season_number}`}
                />
              ) : hasSeasonNote ? (
                <AppIcon icon={NoteDoneIcon} size={24} color={accentColor} />
              ) : (
                <AppIcon icon={Note01Icon} size={24} color={COLORS.white} />
              )}
            </TouchableOpacity>
          ),
          list: (
            <TouchableOpacity
              key="list"
              style={[styles.seasonActionButton, getListMembershipTint(seasonListMembershipIcon)]}
              onPress={() => handleOpenSeasonAddToList(seasonData)}
              activeOpacity={ACTIVE_OPACITY}
              accessibilityRole="button"
              accessibilityLabel={t('media.addToList')}
              accessibilityState={{ selected: isSeasonInAnyList }}
              testID={`season-add-to-list-button-${seasonData.season_number}`}
            >
              <AppIcon icon={seasonListIcon} size={24} color={seasonListColor} />
            </TouchableOpacity>
          ),
          shareCard: hasSeasonProgress ? (
            <TouchableOpacity
              key="shareCard"
              style={styles.seasonActionButton}
              onPress={() => handleOpenSeasonShareCard(seasonData)}
              activeOpacity={ACTIVE_OPACITY}
              accessibilityRole="button"
              accessibilityLabel={t('shareCard.title')}
              testID={`season-share-card-button-${seasonData.season_number}`}
            >
              <AppIcon icon={Image01Icon} size={24} color={COLORS.white} />
            </TouchableOpacity>
          ) : null,
        };

        return (
          <View style={styles.seasonExpandedContentRow}>
            {seasonData.overview ? (
              <SpoilerCover
                hidden={isSeasonOverviewHidden(seasonData)}
                onReveal={() => revealSpoiler(`season-${seasonData.season_number}`)}
                testID={`season-overview-${seasonData.season_number}`}
              >
                <Text style={styles.seasonFullOverview}>{seasonData.overview}</Text>
              </SpoilerCover>
            ) : null}
            <View style={styles.seasonExpandedActionsRow}>
              {seasonActionOrder.map((id) => seasonActionButtons[id])}
            </View>
          </View>
        );
      }

      const seasonData = item.season;
      const episode = item.episode;
      const episodeKey = `${seasonData.season_number}_${episode.episode_number}`;
      const isWatched = !!episodeTracking?.episodes?.[episodeKey];
      const watchCount = isWatched ? 1 + Object.keys(rewatches[episodeKey] ?? {}).length : 0;
      const spoilerKey = buildEpisodeSpoilerKey(seasonData.season_number, episode.episode_number);
      const isSpoilerHidden = spoilerProtection && !isWatched && !isSpoilerRevealed(spoilerKey);
      // In a rewatch, a watched episode's tick logs or takes back a rewatch.
      const isInRewatchScope =
        !!rewatchSession && isInRewatchSessionScope(rewatchSession, seasonData.season_number);
      const rewatchState =
        isWatched && isInRewatchScope
          ? rewatchCountedKeys.has(episodeKey)
            ? ('rewatched' as const)
            : ('pending' as const)
          : undefined;
      const isEpisodePending =
        pendingRewatchKeys.has(episodeKey) ||
        (markWatched.isPending &&
          markWatched.variables?.episodeNumber === episode.episode_number &&
          markWatched.variables?.seasonNumber === seasonData.season_number) ||
        (markUnwatched.isPending &&
          markUnwatched.variables?.episodeNumber === episode.episode_number &&
          markUnwatched.variables?.seasonNumber === seasonData.season_number);
      const hasAired = hasEpisodeAired(episode.air_date);
      const episodeDocId = `episode-${tvId}-${seasonData.season_number}-${episode.episode_number}`;
      const userRating = episodeRatingsById.get(episodeDocId) || 0;
      const progress = seasonProgressBySeasonNumber.get(seasonData.season_number);

      return (
        <View style={styles.seasonExpandedContentRow}>
          <EpisodeItem
            key={item.key}
            episode={episode}
            seasonNumber={seasonData.season_number}
            tvId={tvId}
            showName={showName}
            showPosterPath={showPosterPath}
            isWatched={isWatched}
            watchCount={watchCount}
            rewatchState={rewatchState}
            isPending={isEpisodePending}
            hasAired={hasAired}
            allowUnreleasedEpisodeWatches={!!preferences.allowUnreleasedEpisodeWatches}
            userRating={userRating}
            disableWatchButton={isAnyBulkActionPending}
            formatDate={formatDate}
            onPress={() => handleEpisodePress(episode, seasonData.season_number)}
            onMarkWatched={() => {
              if (rewatchState) {
                void handleLogEpisodeRewatch(episodeKey);
                return;
              }
              // Watching an episode never seen before can finish the rewatch too.
              const finishesRewatch =
                !!rewatchSession && isInRewatchScope && willFinishRewatch([episodeKey]);
              const projectedProgress = !isWatched
                ? getProjectedSeasonProgress(seasonData, episode)
                : progress;
              const willComplete =
                !isWatched &&
                !!projectedProgress &&
                projectedProgress.progressTotalCount > 0 &&
                projectedProgress.watchedCount === projectedProgress.progressTotalCount;

              handleMarkWatched(
                {
                  tvShowId: tvId,
                  seasonNumber: seasonData.season_number,
                  episodeNumber: episode.episode_number,
                  episodeData: {
                    episodeId: episode.id,
                    episodeName: episode.name,
                    episodeAirDate: episode.air_date,
                    runtimeMinutes: episode.runtime ?? undefined,
                  },
                  showMetadata: {
                    tvShowName: showName,
                    posterPath: showPosterPath,
                  },
                  autoAddOptions: {
                    showStatus,
                    shouldAutoAdd: preferences.autoAddToWatching,
                    listMembership,
                    firstAirDate: showFirstAirDate,
                    voteAverage: showVoteAverage,
                    isPremium,
                    currentListCount,
                  },
                  previousEpisodesOptions: {
                    seasonEpisodes: seasonData.episodes || [],
                    shouldMarkPrevious: !!preferences.markPreviousEpisodesWatched,
                  },
                },
                {
                  onSuccess: () => {
                    if (willComplete) {
                      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                    }
                    if (finishesRewatch && rewatchSession) {
                      toastRef.current?.show(
                        t('rewatchSession.finished', { name: getRewatchName(rewatchSession) })
                      );
                    }
                  },
                  onError: (error) => {
                    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
                    console.error('Error marking episode as watched:', error);
                  },
                }
              );
            }}
            onMarkUnwatched={() => {
              if (rewatchState) {
                void handleUntickEpisodeRewatch(episodeKey);
                return;
              }
              handleMarkUnwatched({
                tvShowId: tvId,
                seasonNumber: seasonData.season_number,
                episodeNumber: episode.episode_number,
              });
            }}
            t={t}
            progress={progress}
            showStatus={showStatus}
            autoAddToWatching={preferences.autoAddToWatching}
            listMembership={listMembership}
            firstAirDate={showFirstAirDate}
            voteAverage={showVoteAverage}
            isSpoilerHidden={isSpoilerHidden}
            onRevealSpoiler={() => revealSpoiler(spoilerKey)}
          />
        </View>
      );
    },
    [
      spoilerProtection,
      isSpoilerRevealed,
      revealSpoiler,
      isSeasonOverviewHidden,
      accentColor,
      handleOpenSeasonShareCard,
      tvId,
      showName,
      showPosterPath,
      showStatus,
      showFirstAirDate,
      showVoteAverage,
      expandedSeason,
      toggleSeason,
      handleEpisodePress,
      handleMarkWatched,
      handleMarkUnwatched,
      handleMarkAllWatched,
      handleMarkAllUnwatched,
      handleOpenSeasonRating,
      handleOpenSeasonNote,
      handleOpenSeasonAddToList,
      seasonListIdsByNumber,
      seasonActionOrder,
      seasonNotesByNumber,
      openingNoteSeasonNumber,
      episodeTracking,
      markWatched.isPending,
      markWatched.variables,
      markUnwatched.isPending,
      markUnwatched.variables,
      formatDate,
      ratings,
      preferences.autoAddToWatching,
      preferences.allowUnreleasedEpisodeWatches,
      preferences.markPreviousEpisodesWatched,
      listMembership,
      isPremium,
      currentListCount,
      bulkActionState,
      t,
      styles.seasonFullOverview,
      styles.seasonExpandedActionsRow,
      styles.seasonActionButton,
      styles.seasonActionButtonDisabled,
      styles.seasonActionButtonActive,
      styles.seasonActionButtonText,
      styles.seasonActionButtonTextActive,
      episodeRatingsById,
      seasonProgressBySeasonNumber,
      getProjectedSeasonProgress,
      isAnyBulkActionPending,
      preferences.allowUnreleasedEpisodeWatches,
      rewatchSession,
      rewatchCountedKeys,
      pendingRewatchKeys,
      handleLogEpisodeRewatch,
      handleUntickEpisodeRewatch,
      handleMarkSeasonRewatched,
      confirmStartRewatch,
      willFinishRewatch,
      getRewatchName,
    ]
  );

  if (!isReady || tvQuery.isLoading || seasonQueries.isLoading) {
    return <FullScreenLoading />;
  }

  if (tvQuery.isError || seasonQueries.isError || !show) {
    return (
      <AppErrorState
        error={tvQuery.error ?? seasonQueries.error}
        message={t('tvSeasons.failedToLoadSeasons')}
        onRetry={() => {
          void Promise.all([tvQuery.refetch(), seasonQueries.refetch()]);
        }}
        onSecondaryAction={() => router.back()}
        secondaryActionLabel={t('common.goBack')}
      />
    );
  }

  return (
    <View style={screenStyles.container}>
      <Stack.Screen options={{ headerShown: false }} />

      {isSearchActive ? (
        <SearchableHeader
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          onClose={deactivateSearch}
          placeholder={t('tvSeasons.searchPlaceholder')}
        />
      ) : (
        <SafeAreaView edges={['top']} style={styles.header}>
          <TouchableOpacity
            style={styles.headerButton}
            onPress={() => router.back()}
            activeOpacity={ACTIVE_OPACITY}
          >
            <AppIcon icon={ArrowLeft01Icon} size={24} color={COLORS.white} />
          </TouchableOpacity>
          <View style={styles.headerContent}>
            <TouchableOpacity
              onPress={handleShowTitlePress}
              activeOpacity={ACTIVE_OPACITY}
              accessibilityRole="link"
              accessibilityLabel={displayShowTitle}
              testID="header-show-title"
            >
              <Text style={styles.headerTitle} numberOfLines={1}>
                {displayShowTitle}
              </Text>
            </TouchableOpacity>
            <Text style={styles.headerSubtitle}>{t('media.seasonsAndEpisodes')}</Text>
          </View>
          {seasons.length > 1 ? (
            <Pressable
              style={({ pressed }) => [styles.headerActionButton, pressed && { opacity: 0.7 }]}
              onPress={activateSearch}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t('common.search')}
              testID="header-search-button"
            >
              <AppIcon icon={Search01Icon} size={22} color={COLORS.white} />
            </Pressable>
          ) : null}
          <Pressable
            style={({ pressed }) => [
              styles.headerActionButton,
              isHeaderTickDisabled && styles.headerActionButtonDisabled,
              pressed && !isHeaderTickDisabled && { opacity: 0.7 },
            ]}
            onPress={handleHeaderMarkAllPress}
            disabled={isHeaderTickDisabled}
            accessibilityState={{ disabled: isHeaderTickDisabled }}
            aria-disabled={isHeaderTickDisabled}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={
              offersShowRewatch ? t('rewatchSession.rewatchShow') : t('watched.markAll')
            }
            testID="header-mark-all-button"
          >
            <AppIcon
              icon={offersShowRewatch ? RepeatIcon : Tick02Icon}
              size={22}
              color={isHeaderTickDisabled ? COLORS.textSecondary : COLORS.white}
            />
          </Pressable>
        </SafeAreaView>
      )}

      <FlashList
        ref={listRef}
        data={seasonRows}
        renderItem={renderRow}
        keyExtractor={(item) => item.key}
        getItemType={(item) => item.type}
        drawDistance={600}
        contentContainerStyle={styles.seasonsListContent}
        showsVerticalScrollIndicator={false}
        onScroll={handleListScroll}
        scrollEventThrottle={16}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        ListEmptyComponent={isFiltering ? <SearchEmptyState /> : null}
        ListHeaderComponent={
          rewatchSession && rewatchProgress ? (
            <RewatchSessionBanner
              season={rewatchSession.season}
              done={rewatchProgress.done}
              total={rewatchProgress.total}
              onOptions={handleRewatchOptions}
            />
          ) : null
        }
      />
      <ListActionsModal
        ref={rewatchOptionsRef}
        title={t('rewatchSession.options')}
        actions={rewatchOptions}
      />
      {isRewatchStartDateVisible ? (
        <RewatchStartDateModal
          visible
          startedAt={rewatchSession?.startedAt}
          onSelect={handleRewatchStartDateSelect}
          onClose={() => setIsRewatchStartDateVisible(false)}
        />
      ) : null}

      <LoadingModal
        visible={isAnyBulkActionPending}
        message={
          showWideMarkState?.isPending
            ? showWideMarkState.isCancelling
              ? t('watched.cancelling')
              : `${t('watched.markAll')}...`
            : loadingModalMessage
        }
        progressText={
          showWideMarkState?.isPending
            ? t('watched.markAllShowEpisodesProgress', {
                current: showWideMarkState.current,
                total: showWideMarkState.total,
              })
            : undefined
        }
        onCancel={showWideMarkState?.isPending ? handleCancelShowWideMark : undefined}
        cancelText={t('common.cancel')}
        isCancelling={showWideMarkState?.isCancelling}
      />
      {show && selectedSeasonForRating ? (
        <RatingModal
          visible={true}
          onClose={() => setSelectedSeasonForRating(null)}
          seasonData={{
            tvShowId: tvId,
            seasonNumber: selectedSeasonForRating.season_number,
            seasonName:
              selectedSeasonForRating.name ||
              t('media.seasonNumber', { number: selectedSeasonForRating.season_number }),
            tvShowName: showName,
            posterPath: showPosterPath,
            airDate: selectedSeasonForRating.air_date ?? null,
          }}
          initialRating={
            seasonRatingsById.get(`season-${tvId}-${selectedSeasonForRating.season_number}`) || 0
          }
          onRatingSuccess={() => {}}
        />
      ) : null}
      <NoteModal ref={noteSheetRef} />
      <AddToListModal
        ref={addToListModalRef}
        mediaItem={seasonListItem}
        onShowToast={(message, action) => toastRef.current?.show(message, { action })}
        onDismiss={handleCloseSeasonAddToList}
      />
      <Toast ref={toastRef} />
    </View>
  );
}
