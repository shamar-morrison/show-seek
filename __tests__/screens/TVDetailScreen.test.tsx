import TVDetailScreen from '@/src/screens/TVDetailScreen';
import { computeFillWidthPx } from '@/src/components/detail/TVShowWatchButton';
import { tmdbApi } from '@/src/api/tmdb';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import React from 'react';
import { Alert, Animated } from 'react-native';

const mockPush = jest.fn();
const mockBack = jest.fn();
const mockUseQuery = jest.fn();
const mockFetchQuery = jest.fn();
const mockIsAccountRequired = jest.fn(() => false);
const mockSeasonsSectionProps = jest.fn();
const mockAddToListModalProps = jest.fn();
const mockAddToListPresent = jest.fn(async (_item: unknown) => {});
const mockEnsureNoteLoadedForEdit = jest.fn();
const mockNoteModalPresent = jest.fn();
let mockUseMediaNoteValue: any = {
  note: null,
  hasNote: false,
  isLoading: false,
  ensureNoteLoadedForEdit: mockEnsureNoteLoadedForEdit,
};
let mockTvLoading = false;
let mockPreferencesValue: any = {
  showOriginalTitles: false,
  blurPlotSpoilers: false,
  allowUnreleasedEpisodeWatches: false,
  autoAddToWatching: false,
};
let mockAllSeasons: any[] | undefined;
let mockAllSeasonsLoading = false;
let mockTrackingEpisodes: Record<string, any> = {};
let mockMarkPending = false;
const mockMarkShowAllWatchedMutate = jest.fn();
const mockMarkShowAllUnwatchedMutate = jest.fn();

const mockShow = {
  id: 10,
  name: 'Loaded Show',
  original_name: 'Loaded Show',
  overview: 'Loaded TV Overview',
  poster_path: '/show.jpg',
  backdrop_path: '/show-backdrop.jpg',
  first_air_date: '2024-01-01',
  vote_average: 8.2,
  genres: [{ id: 18, name: 'Drama' }],
  created_by: [],
  seasons: [],
  status: 'Ended',
};

jest.mock('expo-router', () => {
  const React = require('react');
  const Stack = ({ children }: { children: React.ReactNode }) =>
    React.createElement(React.Fragment, null, children);
  Stack.displayName = 'Stack';
  const StackScreen = () => null;
  StackScreen.displayName = 'StackScreen';
  Stack.Screen = StackScreen;

  return {
    Stack,
    useLocalSearchParams: () => ({ id: '10' }),
    useRouter: () => ({
      push: mockPush,
      back: mockBack,
    }),
  };
});

jest.mock('@tanstack/react-query', () => ({
  useQuery: (args: any) => mockUseQuery(args),
  useQueryClient: () => ({ fetchQuery: mockFetchQuery }),
}));

jest.mock('@/src/api/tmdb', () => ({
  getImageUrl: (path: string | null) => (path ? `https://image.tmdb.org/t/p${path}` : null),
  TMDB_IMAGE_SIZES: {
    backdrop: { medium: 'w780', large: 'w1280', original: 'original' },
    poster: { medium: 'w342' },
  },
  tmdbApi: {
    getTVShowDetails: jest.fn(),
    getSeasonDetails: jest.fn(),
    getTVCredits: jest.fn(),
    getTVVideos: jest.fn(),
    getTVWatchProviders: jest.fn(),
    getTVImages: jest.fn(),
    getTVReviews: jest.fn(),
    getRecommendedTV: jest.fn(),
  },
}));

jest.mock('@/src/components/detail/detailStyles', () => ({
  useDetailStyles: () => ({}),
}));

jest.mock('@/src/context/TabContext', () => ({
  useCurrentTab: () => 'discover',
}));

jest.mock('@/src/context/AccentColorProvider', () => ({
  useAccentColor: () => ({ accentColor: '#ff0000' }),
}));

jest.mock('@/src/context/PremiumContext', () => ({
  usePremium: () => ({ isPremium: true }),
}));

jest.mock('@/src/hooks/useAccountRequired', () => ({
  useAccountRequired: () => mockIsAccountRequired,
}));

jest.mock('@/src/hooks/useAnimatedScrollHeader', () => ({
  useAnimatedScrollHeader: () => ({
    scrollY: 0,
    scrollViewProps: {},
  }),
}));

jest.mock('@/src/hooks/useProgressiveRender', () => ({
  useProgressiveRender: () => ({ isReady: true }),
}));

jest.mock('@/src/hooks/useContentFilter', () => ({
  useContentFilter: (items: any[]) => items,
}));

jest.mock('@/src/hooks/useDetailLongPress', () => ({
  useDetailLongPress: () => ({
    handleLongPress: jest.fn(),
    addToListModalRef: { current: { present: jest.fn(), dismiss: jest.fn() } },
    selectedMediaItem: null,
  }),
}));

jest.mock('@/src/hooks/useExternalRatings', () => ({
  useExternalRatings: () => ({
    ratings: null,
    isLoading: false,
  }),
}));

jest.mock('@/src/hooks/useLists', () => ({
  useMediaLists: () => ({ membership: {}, isLoading: false }),
  useLists: () => ({ data: [], isLoading: false }),
}));

jest.mock('@/src/context/auth', () => ({
  useAuth: () => ({
    user: { uid: 'user-1' },
  }),
}));

jest.mock('@/src/hooks/useEpisodeTracking', () => ({
  useShowEpisodeTracking: () => ({ data: { episodes: mockTrackingEpisodes }, isLoading: false }),
  useMarkShowAllEpisodesWatched: () => ({
    mutate: mockMarkShowAllWatchedMutate,
    isPending: mockMarkPending,
  }),
  useMarkShowAllEpisodesUnwatched: () => ({
    mutate: mockMarkShowAllUnwatchedMutate,
    isPending: mockMarkPending,
  }),
}));

jest.mock('@/src/hooks/useNotes', () => ({
  useMediaNote: () => mockUseMediaNoteValue,
  useCanCreateNote: () => jest.fn(async () => true),
}));

jest.mock('@/src/hooks/useNotificationPermissions', () => ({
  useNotificationPermissions: () => ({ requestPermission: jest.fn(async () => true) }),
}));

jest.mock('@/src/hooks/usePosterOverrides', () => ({
  usePosterOverrides: () => ({
    resolvePosterPath: (
      _mediaType: 'movie' | 'tv',
      _mediaId: number,
      fallbackPosterPath: string | null
    ) => fallbackPosterPath,
  }),
}));

jest.mock('@/src/hooks/usePreferences', () => ({
  usePreferences: () => ({
    preferences: mockPreferencesValue,
  }),
}));

jest.mock('@/src/hooks/useRatings', () => ({
  useMediaRating: () => ({ userRating: 0, isLoading: false }),
}));

jest.mock('@/src/hooks/useReminders', () => ({
  useCanCreateReminder: () => jest.fn(async () => true),
  useMediaReminder: () => ({ reminder: null, hasReminder: false, isLoading: false }),
  useCreateReminder: () => ({ mutateAsync: jest.fn() }),
  useCancelReminder: () => ({ mutateAsync: jest.fn() }),
  useUpdateReminder: () => ({ mutateAsync: jest.fn() }),
}));

jest.mock('@/src/hooks/useTraktReviews', () => ({
  useTraktReviews: () => ({ reviews: [], isLoading: false, isError: false }),
}));

jest.mock('@/src/hooks/useTVReminderLogic', () => ({
  useTVReminderLogic: () => ({
    nextEpisodeInfo: null,
    effectiveNextEpisode: null,
    nextSeasonAirDate: null,
    nextSeasonNumber: null,
    isUsingSubsequent: false,
    isLoadingSubsequent: false,
    handleSetReminder: jest.fn(),
    handleCancelReminder: jest.fn(),
  }),
}));

jest.mock('@/src/utils/premiumAlert', () => ({
  showPremiumAlert: jest.fn(),
}));

const mockSheetPresent = jest.fn();
const mockSheetDismiss = jest.fn();
let mockSheetProps: any = null;
jest.mock('@/src/components/WatchHistoryActionsModal', () => {
  const React = require('react');
  const WatchHistoryActionsModal = React.forwardRef((_props: any, ref: any) => {
    mockSheetProps = _props;
    React.useImperativeHandle(ref, () => ({
      present: mockSheetPresent,
      dismiss: mockSheetDismiss,
    }));
    return null;
  });
  WatchHistoryActionsModal.displayName = 'WatchHistoryActionsModal';
  return {
    __esModule: true,
    default: WatchHistoryActionsModal,
    WatchHistoryActionsModal,
  };
});

jest.mock('@/src/components/AddToListModal', () => {
  const React = require('react');
  const AddToListModal = React.forwardRef((props: any, ref: any) => {
    React.useImperativeHandle(ref, () => ({
      present: () => mockAddToListPresent(props.mediaItem),
      dismiss: jest.fn(),
    }));
    mockAddToListModalProps(props);
    return null;
  });
  AddToListModal.displayName = 'AddToListModal';
  return {
    __esModule: true,
    default: AddToListModal,
  };
});

jest.mock('@/src/components/NotesModal', () => {
  const React = require('react');
  const NoteModal = React.forwardRef((_props: any, ref: any) => {
    React.useImperativeHandle(ref, () => ({
      present: mockNoteModalPresent,
      dismiss: jest.fn(),
    }));
    return null;
  });
  NoteModal.displayName = 'NoteModal';
  return {
    __esModule: true,
    default: NoteModal,
  };
});

jest.mock('@/src/components/RatingModal', () => () => null);
jest.mock('@/src/components/ListActionsModal', () => {
  const React = require('react');
  const ListActionsModal = React.forwardRef((_props: any, _ref: any) => null);
  ListActionsModal.displayName = 'ListActionsModal';
  return {
    __esModule: true,
    default: ListActionsModal,
  };
});

jest.mock('@/src/hooks/usePersonFavoriteSheet', () => ({
  usePersonFavoriteSheet: () => ({
    sheetRef: { current: null },
    actions: [],
    selectedPerson: null,
    handlePersonLongPress: jest.fn(),
  }),
  toPersonFavoriteTarget: (person: any) => ({
    id: person.id,
    name: person.name,
    profile_path: person.profile_path ?? null,
    known_for_department: person.known_for_department ?? '',
  }),
}));
jest.mock('@/src/hooks/useOpenShareCard', () => ({
  useOpenShareCard: () => jest.fn(),
}));
jest.mock('@/src/components/TVReminderModal', () => () => null);
jest.mock('@/src/components/ImageLightbox', () => () => null);
jest.mock('@/src/components/VideoPlayerModal', () => () => null);
jest.mock('@/src/components/UserRating', () => () => null);

jest.mock('@/src/components/ui/AnimatedScrollHeader', () => ({
  AnimatedScrollHeader: () => null,
}));

jest.mock('@/src/components/ui/BlurredText', () => ({
  BlurredText: ({ text }: { text: string }) => {
    const React = require('react');
    const { Text } = require('react-native');
    return React.createElement(Text, null, text);
  },
}));

jest.mock('@/src/components/ui/ExpandableText', () => ({
  ExpandableText: ({ text }: { text: string }) => {
    const React = require('react');
    const { Text } = require('react-native');
    return React.createElement(Text, null, text);
  },
}));

jest.mock('@/src/components/ui/HeaderIconButton', () => ({
  HeaderIconButton: ({ children }: { children: React.ReactNode }) => {
    const React = require('react');
    const { View } = require('react-native');
    return React.createElement(View, null, children);
  },
}));

jest.mock('@/src/components/ui/SectionSeparator', () => ({
  SectionSeparator: () => null,
}));

jest.mock('@/src/components/ui/AppErrorState', () => {
  const React = require('react');
  const { Text } = require('react-native');
  const AppErrorState = ({ message }: { message: string }) =>
    React.createElement(Text, null, message);
  AppErrorState.displayName = 'AppErrorState';
  return AppErrorState;
});

jest.mock('@/src/components/ui/Toast', () => {
  const React = require('react');
  const Toast = React.forwardRef((_props: any, ref: any) => {
    React.useImperativeHandle(ref, () => ({ show: jest.fn() }));
    return null;
  });
  Toast.displayName = 'Toast';
  return { __esModule: true, default: Toast };
});

jest.mock('@/src/components/detail/DetailScreenSkeleton', () => ({
  DetailScreenSkeleton: () => {
    const React = require('react');
    const { Text } = require('react-native');
    return React.createElement(Text, { testID: 'detail-skeleton' }, 'loading');
  },
}));

jest.mock('@/src/components/detail/TVHeroSection', () => ({
  TVHeroSection: ({ onPosterPress }: { onPosterPress: () => void }) => {
    const React = require('react');
    const { TouchableOpacity } = require('react-native');
    return React.createElement(TouchableOpacity, {
      testID: 'tv-poster-touchable',
      onPress: onPosterPress,
    });
  },
}));

jest.mock('@/src/components/detail/CastSection', () => ({ CastSection: () => null }));
jest.mock('@/src/components/detail/CreatorsSection', () => ({ CreatorsSection: () => null }));
jest.mock('@/src/components/detail/ExternalRatingsSection', () => ({
  ExternalRatingsSection: () => null,
}));
jest.mock('@/src/components/detail/MediaActionButtons', () => ({
  MediaActionButtons: ({ onNote }: { onNote?: () => void }) => {
    const React = require('react');
    const { TouchableOpacity } = require('react-native');
    return React.createElement(TouchableOpacity, {
      testID: 'media-action-note',
      onPress: onNote,
    });
  },
}));
jest.mock('@/src/components/detail/MediaDetailsInfo', () => ({ MediaDetailsInfo: () => null }));
jest.mock('@/src/components/detail/OpenWithDrawer', () => () => null);
jest.mock('@/src/components/detail/PhotosSection', () => ({
  PhotosSection: ({ onViewAll, viewAllStyle }: any) => {
    const { Pressable, Text } = require('react-native');
    return onViewAll ? (
      <Pressable testID="photos-see-all" onPress={onViewAll}>
        <Text>{viewAllStyle}</Text>
      </Pressable>
    ) : null;
  },
}));
jest.mock('@/src/components/detail/RecommendationsSection', () => ({
  RecommendationsSection: ({ onViewAll }: any) => {
    const { Pressable } = require('react-native');
    return onViewAll ? <Pressable testID="recommendations-see-all" onPress={onViewAll} /> : null;
  },
}));
jest.mock('@/src/components/detail/ReviewsSection', () => ({ ReviewsSection: () => null }));
jest.mock('@/src/components/detail/SeasonsSection', () => ({
  SeasonsSection: (props: any) => {
    mockSeasonsSectionProps(props);
    return null;
  },
}));

const mockUpNextSection = jest.fn();
jest.mock('@/src/components/detail/UpNextEpisodeSection', () => ({
  UpNextEpisodeSection: (props: any) => {
    mockUpNextSection(props);
    return null;
  },
}));
jest.mock('@/src/components/detail/SimilarMediaSection', () => ({
  SimilarMediaSection: ({ onViewAll, items }: any) => {
    const { Pressable } = require('react-native');
    return onViewAll ? (
      <Pressable testID="similar-see-all" onPress={onViewAll} itemCount={items.length} />
    ) : null;
  },
}));

const mockUseMoreTitles = jest.fn(
  (_kind: string, _mediaType: string, _id: number, _options?: any) => ({
    items: [] as unknown[],
    isLoading: false,
    isError: false,
    refetch: jest.fn(),
  })
);
jest.mock('@/src/hooks/useMoreTitles', () => ({
  useMoreTitles: (...args: [string, string, number, any?]) => mockUseMoreTitles(...args),
}));
jest.mock('@/src/components/detail/TraktReviewsSection', () => ({
  TraktReviewsSection: () => null,
}));
jest.mock('@/src/components/detail/TVMetaSection', () => ({ TVMetaSection: () => null }));
jest.mock('@/src/components/detail/VideosSection', () => ({
  VideosSection: ({ onViewAll }: any) => {
    const { Pressable } = require('react-native');
    return onViewAll ? <Pressable testID="videos-see-all" onPress={onViewAll} /> : null;
  },
}));
jest.mock('@/src/components/detail/WatchProvidersSection', () => ({
  WatchProvidersSection: () => null,
}));

describe('TVDetailScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockFetchQuery.mockReset();
    mockTvLoading = false;
    mockPreferencesValue = {
      showOriginalTitles: false,
      blurPlotSpoilers: false,
      allowUnreleasedEpisodeWatches: false,
      autoAddToWatching: false,
    };
    mockAllSeasons = undefined;
    mockAllSeasonsLoading = false;
    mockTrackingEpisodes = {};
    mockMarkPending = false;
    mockUseMediaNoteValue = {
      note: null,
      hasNote: false,
      isLoading: false,
      ensureNoteLoadedForEdit: mockEnsureNoteLoadedForEdit,
    };
    mockEnsureNoteLoadedForEdit.mockResolvedValue(null);

    mockUseQuery.mockImplementation(({ queryKey }: { queryKey: unknown[] }) => {
      const subKey = queryKey[2];

      if (queryKey[0] === 'tv' && queryKey.length === 2) {
        return {
          data: mockTvLoading ? undefined : mockShow,
          isLoading: mockTvLoading,
          isError: false,
          error: null,
          refetch: jest.fn(),
        };
      }

      if (subKey === 'credits') {
        return {
          data: { cast: [], crew: [] },
          isLoading: false,
          isError: false,
          refetch: jest.fn(),
        };
      }

      if (subKey === 'videos') {
        return { data: [], isLoading: false, isError: false, refetch: jest.fn() };
      }

      if (subKey === 'similar') {
        return { data: { results: [] }, isLoading: false, isError: false, refetch: jest.fn() };
      }

      if (subKey === 'watch-providers') {
        return { data: null, isLoading: false, isError: false, refetch: jest.fn() };
      }

      if (subKey === 'images') {
        return {
          data: { backdrops: [] },
          isLoading: false,
          isError: false,
          refetch: jest.fn(),
        };
      }

      if (subKey === 'reviews') {
        return {
          data: { results: [] },
          isLoading: false,
          isError: false,
          refetch: jest.fn(),
        };
      }

      if (subKey === 'recommendations') {
        return {
          data: { results: [] },
          isLoading: false,
          isError: false,
          refetch: jest.fn(),
        };
      }

      if (subKey === 'all-seasons') {
        return {
          data: mockAllSeasonsLoading ? undefined : mockAllSeasons,
          isLoading: mockAllSeasonsLoading,
          isError: false,
          refetch: jest.fn(),
        };
      }

      return { data: undefined, isLoading: false, isError: false, refetch: jest.fn() };
    });
  });

  it('does not throw when transitioning from loading to loaded state', () => {
    mockTvLoading = true;

    const { getByTestId, getByText, rerender } = render(<TVDetailScreen />);
    expect(getByTestId('detail-skeleton')).toBeTruthy();

    mockTvLoading = false;

    expect(() => rerender(<TVDetailScreen />)).not.toThrow();
    expect(getByText('Loaded TV Overview')).toBeTruthy();
  });

  describe('season card long-press', () => {
    const season = {
      id: 22,
      name: 'Season 2',
      season_number: 2,
      episode_count: 8,
      air_date: '2024-03-01',
      overview: '',
      poster_path: '/season-2.jpg',
      vote_average: 7.9,
    };
    const longPressSeason = () =>
      act(() => {
        mockSeasonsSectionProps.mock.lastCall?.[0].onSeasonLongPress(season);
      });

    beforeEach(() => {
      Object.assign(mockShow, { seasons: [season] });
    });

    afterEach(() => {
      Object.assign(mockShow, { seasons: [] });
    });

    it('opens Add to List with the season as a list entry', async () => {
      render(<TVDetailScreen />);

      await longPressSeason();

      await waitFor(() => expect(mockAddToListPresent).toHaveBeenCalledTimes(1));
      expect(mockAddToListPresent).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 10,
          media_type: 'season',
          season_number: 2,
          season_name: 'Season 2',
          show_name: 'Loaded Show',
          title: 'Loaded Show · Season 2',
          poster_path: '/season-2.jpg',
          genre_ids: [18],
        })
      );
    });

    it('asks a guest to sign in instead of opening Add to List', async () => {
      mockIsAccountRequired.mockReturnValue(true);
      render(<TVDetailScreen />);

      await longPressSeason();

      expect(mockIsAccountRequired).toHaveBeenCalled();
      expect(mockAddToListPresent).not.toHaveBeenCalled();
      mockIsAccountRequired.mockReturnValue(false);
    });
  });

  it('navigates to poster picker on poster press', () => {
    const { getByTestId } = render(<TVDetailScreen />);

    fireEvent.press(getByTestId('tv-poster-touchable'));

    expect(mockPush).toHaveBeenCalledWith('/(tabs)/discover/tv/10/poster-picker');
  });

  it('alerts and opens a blank note editor when preload fails for a new note', async () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    mockEnsureNoteLoadedForEdit.mockRejectedValueOnce(new Error('Failed to load note'));

    const { getByTestId } = render(<TVDetailScreen />);

    fireEvent.press(getByTestId('media-action-note'));

    await waitFor(() => {
      expect(alertSpy).toHaveBeenCalled();
      expect(mockNoteModalPresent).toHaveBeenCalledWith(
        expect.objectContaining({
          mediaType: 'tv',
          mediaId: 10,
          mediaTitle: 'Loaded Show',
          initialNote: '',
        })
      );
    });

    alertSpy.mockRestore();
  });

  it('alerts and does not open the note editor when a persisted note fails to load', async () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    mockUseMediaNoteValue = {
      note: null,
      hasNote: true,
      isLoading: false,
      ensureNoteLoadedForEdit: mockEnsureNoteLoadedForEdit,
    };
    mockEnsureNoteLoadedForEdit.mockRejectedValueOnce(new Error('Failed to load note'));

    const { getByTestId } = render(<TVDetailScreen />);

    fireEvent.press(getByTestId('media-action-note'));

    await waitFor(() => {
      expect(alertSpy).toHaveBeenCalled();
    });

    expect(mockNoteModalPresent).not.toHaveBeenCalled();
    alertSpy.mockRestore();
  });

  describe('Up Next episode card', () => {
    const nextEpisode = {
      id: 101,
      name: 'Freedom Day',
      overview: 'Overview',
      air_date: '2023-05-04',
      episode_number: 1,
      season_number: 1,
      still_path: '/still.jpg',
    };
    const regularSeasons = [
      {
        id: 11,
        name: 'Season 1',
        season_number: 1,
        episode_count: 10,
        air_date: '2023-01-01',
        overview: 'Overview 1',
        poster_path: '/season-1.jpg',
      },
    ];

    const setShowState = (overrides: Record<string, unknown>) => {
      Object.assign(mockShow, overrides);
    };

    const getUpNextProps = () => mockUpNextSection.mock.calls[0]?.[0];

    afterEach(() => {
      Object.assign(mockShow, { status: 'Ended', seasons: [] });
      delete (mockShow as Record<string, unknown>).next_episode_to_air;
    });

    it('renders the up next card above the seasons for a Returning Series show', () => {
      setShowState({
        status: 'Returning Series',
        seasons: regularSeasons,
        next_episode_to_air: nextEpisode,
      });

      render(<TVDetailScreen />);

      expect(mockUpNextSection).toHaveBeenCalledTimes(1);
      expect(getUpNextProps()).toEqual(expect.objectContaining({ episode: nextEpisode }));
      expect(typeof getUpNextProps().onEpisodePress).toBe('function');
    });

    it('navigates to the episode details screen when the up next episode is pressed', () => {
      setShowState({
        status: 'In Production',
        seasons: regularSeasons,
        next_episode_to_air: nextEpisode,
      });

      render(<TVDetailScreen />);

      getUpNextProps().onEpisodePress(1, 1);

      expect(mockPush).toHaveBeenCalledWith('/(tabs)/discover/tv/10/season/1/episode/1');
    });

    it('hides the up next episode under spoiler protection until it is revealed', () => {
      mockPreferencesValue = { ...mockPreferencesValue, blurPlotSpoilers: true };
      setShowState({
        status: 'Returning Series',
        seasons: regularSeasons,
        next_episode_to_air: nextEpisode,
      });

      render(<TVDetailScreen />);
      const latestProps = () => mockUpNextSection.mock.calls.at(-1)?.[0];
      expect(latestProps().isSpoilerHidden).toBe(true);

      act(() => latestProps().onRevealSpoiler());
      expect(latestProps().isSpoilerHidden).toBe(false);
    });

    it('shows the up next episode when it is already watched or protection is off', () => {
      setShowState({
        status: 'Returning Series',
        seasons: regularSeasons,
        next_episode_to_air: nextEpisode,
      });

      render(<TVDetailScreen />);
      expect(getUpNextProps().isSpoilerHidden).toBe(false);

      mockUpNextSection.mockClear();
      mockPreferencesValue = { ...mockPreferencesValue, blurPlotSpoilers: true };
      mockTrackingEpisodes = { '1_1': { episodeId: 101 } };
      render(<TVDetailScreen />);
      expect(getUpNextProps().isSpoilerHidden).toBe(false);
    });

    it('does not render the up next card when the show has ended', () => {
      setShowState({ status: 'Ended', seasons: regularSeasons, next_episode_to_air: nextEpisode });

      render(<TVDetailScreen />);

      expect(mockUpNextSection).not.toHaveBeenCalled();
    });

    it('does not render the up next card when there is no upcoming air date', () => {
      setShowState({ status: 'Returning Series', seasons: regularSeasons });

      render(<TVDetailScreen />);

      expect(mockUpNextSection).not.toHaveBeenCalled();
    });
  });

  describe('Show-wide Mark as Watched button', () => {
    const seasonOne = {
      season_number: 1,
      episodes: [
        { id: 101, name: 'S1 E1', episode_number: 1, season_number: 1, air_date: '2024-01-01' },
        { id: 102, name: 'S1 E2', episode_number: 2, season_number: 1, air_date: '2024-01-08' },
      ],
    };
    const seasonTwo = {
      season_number: 2,
      episodes: [
        { id: 201, name: 'S2 E1', episode_number: 1, season_number: 2, air_date: '2024-02-01' },
        { id: 202, name: 'S2 E2', episode_number: 2, season_number: 2, air_date: '2099-01-01' },
      ],
    };

    const pressConfirmButton = (alertSpy: jest.SpyInstance) => {
      const buttons = alertSpy.mock.calls[0][2];
      const confirmButton = buttons[1];
      confirmButton.onPress();
    };

    beforeEach(() => {
      mockAllSeasons = [seasonOne, seasonTwo];
    });

    it('renders nothing when season details are unavailable', () => {
      mockAllSeasons = undefined;

      const { queryByTestId } = render(<TVDetailScreen />);

      expect(queryByTestId('tv-show-watch-button')).toBeNull();
    });

    it('renders a disabled loading button while season details load, then the real button', () => {
      mockAllSeasonsLoading = true;

      const { getByTestId, queryByText, rerender } = render(<TVDetailScreen />);
      const loadingButton = getByTestId('tv-show-watch-button');
      expect(loadingButton).toBeTruthy();
      expect(loadingButton.props.disabled).toBe(true);
      // Disabled placeholder: no label yet, and pressing does nothing.
      expect(queryByText('Mark as Watched')).toBeNull();
      fireEvent.press(loadingButton);
      expect(mockMarkShowAllWatchedMutate).not.toHaveBeenCalled();
      expect(mockMarkShowAllUnwatchedMutate).not.toHaveBeenCalled();

      // Data resolves: loading placeholder is replaced by the real button.
      mockAllSeasonsLoading = false;
      mockAllSeasons = [seasonOne, seasonTwo];
      rerender(<TVDetailScreen />);
      expect(getByTestId('tv-show-watch-button')).toBeTruthy();
      expect(queryByText('Mark as Watched')).toBeTruthy();
    });

    it('includes season 0 (specials) when fetching per-season details, while the button still excludes them from counts', async () => {
      const originalSeasons = mockShow.seasons;
      mockShow.seasons = [{ season_number: 0 }, { season_number: 1 }, { season_number: 2 }] as any;
      mockAllSeasons = [
        {
          season_number: 0,
          episodes: [
            { id: 1, name: 'Special', episode_number: 1, season_number: 0, air_date: '2024-01-01' },
          ],
        },
        seasonOne,
        seasonTwo,
      ];
      const getSeasonDetailsMock = tmdbApi.getSeasonDetails as jest.Mock;
      getSeasonDetailsMock.mockImplementation((_tvId: number, seasonNumber: number) =>
        Promise.resolve({ season_number: seasonNumber, episodes: [] })
      );

      let allSeasonsQueryFn: (() => Promise<unknown>) | undefined;
      mockUseQuery.mockImplementation(({ queryKey, queryFn }: any) => {
        if (queryKey[0] === 'tv' && queryKey.length === 2) {
          return {
            data: mockShow,
            isLoading: false,
            isError: false,
            error: null,
            refetch: jest.fn(),
          };
        }
        if (queryKey[2] === 'all-seasons') {
          allSeasonsQueryFn = queryFn;
          return { data: mockAllSeasons, isLoading: false, isError: false, refetch: jest.fn() };
        }
        return { data: undefined, isLoading: false, isError: false, refetch: jest.fn() };
      });

      try {
        // Track the season 0 special alongside one aired regular episode.
        mockTrackingEpisodes = { '0_1': { episodeId: 1 }, '1_1': { episodeId: 101 } };
        const { getByText } = render(<TVDetailScreen />);

        expect(allSeasonsQueryFn).toBeDefined();
        await act(async () => {
          await allSeasonsQueryFn?.();
        });

        // The shared all-seasons cache key is populated including season 0...
        expect(getSeasonDetailsMock).toHaveBeenCalledWith(10, 0);
        expect(getSeasonDetailsMock).toHaveBeenCalledWith(10, 1);
        expect(getSeasonDetailsMock).toHaveBeenCalledWith(10, 2);

        // ...but the button counts only eligible regular episodes: the tracked
        // special must not inflate the numerator (2/4) or denominator (1/3).
        expect(getByText('1/3 Episodes Watched')).toBeTruthy();
      } finally {
        mockShow.seasons = originalSeasons;
      }
    });

    describe('long-press Clear Watch History', () => {
      it('does not present the sheet when nothing is watched', () => {
        const { getByTestId } = render(<TVDetailScreen />);

        fireEvent(getByTestId('tv-show-watch-button'), 'onLongPress');

        expect(mockSheetPresent).not.toHaveBeenCalled();
      });

      it('presents the single-action sheet when episodes are watched', () => {
        mockTrackingEpisodes = { '1_1': { episodeId: 101 } };
        const { getByTestId } = render(<TVDetailScreen />);

        fireEvent(getByTestId('tv-show-watch-button'), 'onLongPress');

        expect(mockSheetPresent).toHaveBeenCalledTimes(1);
        expect(mockSheetProps.showViewHistoryAction).toBe(false);
      });

      it('clears tracked non-markable episodes while progress counts only markable ones', () => {
        // A future episode tracked while the unreleased preference was on, then
        // the preference turned off: it is no longer markable, but Clear Watch
        // History must still be able to unmark it.
        mockTrackingEpisodes = { '1_1': { episodeId: 101 }, '2_2': { episodeId: 202 } };
        const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
        const { getByTestId, getByText } = render(<TVDetailScreen />);

        // Progress numerator/denominator stay markable-only (the future episode
        // is tracked but not counted), so the partial label is exactly 1/3.
        expect(getByText('1/3 Episodes Watched')).toBeTruthy();

        fireEvent(getByTestId('tv-show-watch-button'), 'onLongPress');
        act(() => {
          mockSheetProps.onClearHistory();
        });

        expect(alertSpy).toHaveBeenCalledWith(
          'Clear all watched episodes?',
          'This will unmark all 2 watched episodes across all seasons. This action cannot be undone.',
          expect.anything()
        );
        const buttons = alertSpy.mock.calls[0][2] as any;
        act(() => {
          buttons[1].onPress();
        });

        // The unmark set includes the tracked future episode even though it is
        // excluded from the markable progress sets.
        expect(mockMarkShowAllUnwatchedMutate).toHaveBeenCalledTimes(1);
        expect(mockMarkShowAllUnwatchedMutate.mock.calls[0][0].episodesToUnmark).toEqual([
          { seasonNumber: 1, episode: seasonOne.episodes[0] },
          { seasonNumber: 2, episode: seasonTwo.episodes[1] },
        ]);

        alertSpy.mockRestore();
      });

      it('renders and stays clearable when every tracked episode is non-markable (null air dates)', () => {
        // Regression: with nothing markable, the button used to return null and
        // the whole control (including Clear Watch History) disappeared, even
        // though tracked watched episodes existed.
        const undatedSeason = {
          season_number: 1,
          episodes: [
            { id: 111, name: 'S1 E1', episode_number: 1, season_number: 1, air_date: null },
            { id: 112, name: 'S1 E2', episode_number: 2, season_number: 1, air_date: null },
          ],
        };
        mockAllSeasons = [undatedSeason];
        mockTrackingEpisodes = { '1_1': { episodeId: 111 }, '1_2': { episodeId: 112 } };
        const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
        const { getByTestId, getByText } = render(<TVDetailScreen />);

        // Nothing is markable, but the tracked episodes keep the button (and
        // long-press clear history) reachable; no numeric progress is shown.
        expect(getByTestId('tv-show-watch-button')).toBeTruthy();
        expect(getByText('Mark as Unwatched')).toBeTruthy();

        fireEvent(getByTestId('tv-show-watch-button'), 'onLongPress');
        expect(mockSheetPresent).toHaveBeenCalledTimes(1);

        act(() => {
          mockSheetProps.onClearHistory();
        });

        expect(alertSpy).toHaveBeenCalledWith(
          'Clear all watched episodes?',
          'This will unmark all 2 watched episodes across all seasons. This action cannot be undone.',
          expect.anything()
        );
        const buttons = alertSpy.mock.calls[0][2] as any;
        act(() => {
          buttons[1].onPress();
        });

        expect(mockMarkShowAllUnwatchedMutate).toHaveBeenCalledTimes(1);
        expect(mockMarkShowAllUnwatchedMutate.mock.calls[0][0].episodesToUnmark).toEqual([
          { seasonNumber: 1, episode: undatedSeason.episodes[0] },
          { seasonNumber: 1, episode: undatedSeason.episodes[1] },
        ]);

        alertSpy.mockRestore();
      });

      it('clears currently-watched episodes from a partial state via destructive confirm', () => {
        mockTrackingEpisodes = { '1_1': { episodeId: 101 } };
        const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
        render(<TVDetailScreen />);

        act(() => {
          mockSheetProps.onClearHistory();
        });

        expect(alertSpy).toHaveBeenCalledWith(
          'Clear all watched episodes?',
          expect.stringContaining('1'),
          expect.anything()
        );
        const buttons = alertSpy.mock.calls[0][2] as any;
        expect(buttons[1].style).toBe('destructive');
        act(() => {
          buttons[1].onPress();
        });

        // Same mutation + flat currently-watched list as the tap-to-unwatch path.
        expect(mockMarkShowAllUnwatchedMutate).toHaveBeenCalledTimes(1);
        const params = mockMarkShowAllUnwatchedMutate.mock.calls[0][0];
        expect(params.tvShowId).toBe(10);
        expect(params.episodesToUnmark).toEqual([
          { seasonNumber: 1, episode: seasonOne.episodes[0] },
        ]);
        expect(params.options).toEqual(
          expect.objectContaining({
            batchSize: 10,
            delayMs: 300,
          })
        );

        alertSpy.mockRestore();
      });

      it('clears from a fully-watched state without requiring tap-path preconditions', () => {
        mockTrackingEpisodes = {
          '1_1': { episodeId: 101 },
          '1_2': { episodeId: 102 },
          '2_1': { episodeId: 201 },
        };
        const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
        render(<TVDetailScreen />);

        act(() => {
          mockSheetProps.onClearHistory();
        });

        const buttons = alertSpy.mock.calls[0][2] as any;
        act(() => {
          buttons[1].onPress();
        });

        expect(mockMarkShowAllUnwatchedMutate).toHaveBeenCalledTimes(1);
        expect(mockMarkShowAllUnwatchedMutate.mock.calls[0][0].episodesToUnmark).toHaveLength(3);

        alertSpy.mockRestore();
      });
    });

    it('toggles between no-season-data and season-data without a hooks violation', () => {
      // Simulates navigating between shows where one hits the button's early
      // return (no regular/markable seasons) and the other does not. Every hook
      // must run unconditionally or React throws "Rendered more/fewer hooks".
      mockAllSeasons = undefined;
      const { queryByTestId, rerender } = render(<TVDetailScreen />);
      expect(queryByTestId('tv-show-watch-button')).toBeNull();

      mockAllSeasons = [seasonOne, seasonTwo];
      expect(() => rerender(<TVDetailScreen />)).not.toThrow();
      expect(queryByTestId('tv-show-watch-button')).toBeTruthy();

      mockAllSeasons = undefined;
      expect(() => rerender(<TVDetailScreen />)).not.toThrow();
      expect(queryByTestId('tv-show-watch-button')).toBeNull();
    });

    it('shows Mark as Watched at 0% and marks aired episodes across seasons after confirm', () => {
      const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
      const { getByTestId, queryByTestId, queryByText } = render(<TVDetailScreen />);

      expect(getByTestId('tv-show-watch-button')).toBeTruthy();
      expect(queryByText(/Episodes Watched/)).toBeNull();
      expect(queryByTestId('tv-show-watch-fill')).toBeNull();

      fireEvent.press(getByTestId('tv-show-watch-button'));

      expect(alertSpy).toHaveBeenCalledWith(
        expect.anything(),
        expect.stringContaining('3'),
        expect.anything()
      );
      pressConfirmButton(alertSpy);

      expect(mockMarkShowAllWatchedMutate).toHaveBeenCalledTimes(1);
      const params = mockMarkShowAllWatchedMutate.mock.calls[0][0];
      expect(params.tvShowId).toBe(10);
      expect(params.episodesToMark).toHaveLength(3);
      expect(params.episodesToMark.map((e: any) => e.episode.id).sort()).toEqual([101, 102, 201]);

      alertSpy.mockRestore();
    });

    it('includes unaired episodes when the unreleased preference is on', () => {
      mockPreferencesValue = { ...mockPreferencesValue, allowUnreleasedEpisodeWatches: true };
      const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
      const { getByTestId } = render(<TVDetailScreen />);

      fireEvent.press(getByTestId('tv-show-watch-button'));

      expect(alertSpy).toHaveBeenCalledWith(
        expect.anything(),
        expect.stringContaining("haven't aired yet"),
        expect.anything()
      );
      pressConfirmButton(alertSpy);

      const params = mockMarkShowAllWatchedMutate.mock.calls[0][0];
      expect(params.episodesToMark).toHaveLength(4);

      alertSpy.mockRestore();
    });

    it('shows progress count when partially watched and marks only the remainder', () => {
      mockTrackingEpisodes = { '1_1': { episodeId: 101 } };
      const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
      const { getByTestId, getByText } = render(<TVDetailScreen />);

      expect(getByText('1/3 Episodes Watched')).toBeTruthy();
      // Fill width is an Animated.Value driven by measured pixels (see
      // computeFillWidthPx tests below for the math); here we verify the
      // layout plumbing renders the fill node and accepts measurement.
      expect(getByTestId('tv-show-watch-fill')).toBeTruthy();
      fireEvent(getByTestId('tv-show-watch-button'), 'onLayout', {
        nativeEvent: { layout: { width: 300, height: 50, x: 0, y: 0 } },
      });
      expect(getByTestId('tv-show-watch-fill')).toBeTruthy();

      fireEvent.press(getByTestId('tv-show-watch-button'));
      pressConfirmButton(alertSpy);

      const params = mockMarkShowAllWatchedMutate.mock.calls[0][0];
      expect(params.episodesToMark.map((e: any) => e.episode.id).sort()).toEqual([102, 201]);

      alertSpy.mockRestore();
    });

    it('flips to Mark as Unwatched when fully watched and clears per-season groups', () => {
      mockTrackingEpisodes = {
        '1_1': { episodeId: 101 },
        '1_2': { episodeId: 102 },
        '2_1': { episodeId: 201 },
      };
      const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
      const { getByTestId, getByText, queryByText } = render(<TVDetailScreen />);

      expect(getByText('Mark as Unwatched')).toBeTruthy();
      expect(queryByText(/Episodes Watched/)).toBeNull();

      fireEvent.press(getByTestId('tv-show-watch-button'));

      expect(alertSpy).toHaveBeenCalledWith(
        expect.anything(),
        expect.stringContaining('3'),
        expect.anything()
      );
      pressConfirmButton(alertSpy);

      expect(mockMarkShowAllUnwatchedMutate).toHaveBeenCalledTimes(1);
      const params = mockMarkShowAllUnwatchedMutate.mock.calls[0][0];
      expect(params.tvShowId).toBe(10);
      expect(params.episodesToUnmark).toEqual([
        { seasonNumber: 1, episode: seasonOne.episodes[0] },
        { seasonNumber: 1, episode: seasonOne.episodes[1] },
        { seasonNumber: 2, episode: seasonTwo.episodes[0] },
      ]);

      alertSpy.mockRestore();
    });

    it('counts and clears only eligible episodes on a fully-watched show with specials, undated and unaired episodes', () => {
      // Realistic completed-show shape: tracked Season 0 specials (excluded from
      // progress), an episode with no air date (never markable), a future-dated
      // episode with the unreleased preference off (excluded), and a stale
      // tracked key for an episode no longer in the TMDB listing (ignored).
      mockAllSeasons = [
        {
          season_number: 0,
          episodes: [
            { id: 1, name: 'Special', episode_number: 1, season_number: 0, air_date: '2024-01-01' },
          ],
        },
        {
          season_number: 1,
          episodes: [
            ...seasonOne.episodes,
            { id: 103, name: 'S1 E3', episode_number: 3, season_number: 1, air_date: null },
          ],
        },
        seasonTwo,
      ];
      const fullTracking = {
        '0_1': { episodeId: 1 },
        '1_1': { episodeId: 101 },
        '1_2': { episodeId: 102 },
        '1_99': { episodeId: 199 },
        '2_1': { episodeId: 201 },
      };
      const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
      const { getByTestId, getByText, queryByText, rerender } = render(<TVDetailScreen />);

      // Eligible watched/total is exactly 3/3. Dropping one tracked eligible
      // episode must surface "2/3" — not count the tracked special (0_1), the
      // stale key (1_99), the undated S1 E3 or the future S2 E2.
      mockTrackingEpisodes = { '1_2': { episodeId: 102 }, '2_1': { episodeId: 201 } };
      rerender(<TVDetailScreen />);
      expect(getByText('2/3 Episodes Watched')).toBeTruthy();

      mockTrackingEpisodes = fullTracking;
      rerender(<TVDetailScreen />);
      expect(getByText('Mark as Unwatched')).toBeTruthy();
      expect(queryByText(/Episodes Watched/)).toBeNull();
      expect(getByTestId('tv-show-watch-fill')).toBeTruthy();

      // Clear set is exactly the 3 eligible episodes, so specials/stale/undated/
      // future are never included in the unmark payload.
      fireEvent.press(getByTestId('tv-show-watch-button'));
      expect(alertSpy).toHaveBeenCalledWith(
        'Unmark all?',
        'Unmark all 3 episodes across all seasons as unwatched?',
        expect.anything()
      );
      pressConfirmButton(alertSpy);

      expect(mockMarkShowAllUnwatchedMutate).toHaveBeenCalledTimes(1);
      expect(mockMarkShowAllUnwatchedMutate.mock.calls[0][0].episodesToUnmark).toEqual([
        { seasonNumber: 1, episode: seasonOne.episodes[0] },
        { seasonNumber: 1, episode: seasonOne.episodes[1] },
        { seasonNumber: 2, episode: seasonTwo.episodes[0] },
      ]);

      alertSpy.mockRestore();
    });

    it('updates fill width live when tracking transitions from partial to full without remount', () => {
      // Faithful to React Query: each fetch yields a new object identity.
      mockTrackingEpisodes = { '1_1': { episodeId: 101 } };
      const { getByTestId, getByText, rerender } = render(<TVDetailScreen />);

      expect(getByText('1/3 Episodes Watched')).toBeTruthy();
      expect(getByTestId('tv-show-watch-fill')).toBeTruthy();

      mockTrackingEpisodes = {
        '1_1': { episodeId: 101 },
        '1_2': { episodeId: 102 },
        '2_1': { episodeId: 201 },
      };
      rerender(<TVDetailScreen />);

      expect(getByText('Mark as Unwatched')).toBeTruthy();
      expect(getByTestId('tv-show-watch-fill')).toBeTruthy();
    });

    describe('computeFillWidthPx', () => {
      it('returns 0 when the button has not been measured yet', () => {
        expect(computeFillWidthPx(0, 1)).toBe(0);
        expect(computeFillWidthPx(0, 0)).toBe(0);
      });

      it('returns full measured width at a ratio of 1', () => {
        expect(computeFillWidthPx(390, 1)).toBe(390);
      });

      it('scales measured width proportionally to the ratio', () => {
        expect(computeFillWidthPx(300, 1 / 3)).toBe(100);
        expect(computeFillWidthPx(360, 0.5)).toBe(180);
        expect(computeFillWidthPx(400, 0)).toBe(0);
      });
    });

    it('skips the confirm dialog when only one season is affected', () => {
      mockAllSeasons = [seasonOne];
      const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
      const { getByTestId } = render(<TVDetailScreen />);

      fireEvent.press(getByTestId('tv-show-watch-button'));

      expect(alertSpy).not.toHaveBeenCalled();
      expect(mockMarkShowAllWatchedMutate).toHaveBeenCalledTimes(1);

      alertSpy.mockRestore();
    });

    it('does nothing while a bulk write is pending', () => {
      mockMarkPending = true;
      const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
      const { getByTestId } = render(<TVDetailScreen />);

      fireEvent.press(getByTestId('tv-show-watch-button'));

      expect(alertSpy).not.toHaveBeenCalled();
      expect(mockMarkShowAllWatchedMutate).not.toHaveBeenCalled();
      expect(mockMarkShowAllUnwatchedMutate).not.toHaveBeenCalled();

      alertSpy.mockRestore();
    });

    it('advances modal progress text during the mark flow', () => {
      mockMarkShowAllWatchedMutate.mockImplementationOnce((params: any) => {
        params.options.onProgress(2, 3);
      });
      const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
      const { getByTestId } = render(<TVDetailScreen />);

      fireEvent.press(getByTestId('tv-show-watch-button'));
      act(() => {
        pressConfirmButton(alertSpy);
      });

      expect(getByTestId('loading-modal-progress').props.children).toContain('2/3 marked');

      alertSpy.mockRestore();
    });

    it('advances modal progress text during the unmark flow', () => {
      mockTrackingEpisodes = {
        '1_1': { episodeId: 101 },
        '1_2': { episodeId: 102 },
        '2_1': { episodeId: 201 },
      };
      mockMarkShowAllUnwatchedMutate.mockImplementationOnce((params: any) => {
        params.options.onProgress(1, 3);
      });
      const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
      const { getByTestId } = render(<TVDetailScreen />);

      fireEvent.press(getByTestId('tv-show-watch-button'));
      act(() => {
        pressConfirmButton(alertSpy);
      });

      expect(getByTestId('loading-modal-progress').props.children).toContain('1/3 unmarked');

      alertSpy.mockRestore();
    });

    it('switches the modal to cancelling when cancel is pressed mid-flow', () => {
      const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
      const { getByTestId } = render(<TVDetailScreen />);

      fireEvent.press(getByTestId('tv-show-watch-button'));
      act(() => {
        pressConfirmButton(alertSpy);
      });

      fireEvent.press(getByTestId('loading-modal-cancel-button'));

      expect(getByTestId('loading-modal-message').props.children).toBe('Cancelling');

      alertSpy.mockRestore();
    });
  });

  describe('pull-to-refresh season details', () => {
    it('fetches season details from the post-refresh season list, not the stale render closure', async () => {
      // Stale list present at initial render: seasons 1 and 2. The backend list
      // returned by the refresh drops season 2 and adds season 3.
      const originalSeasons = mockShow.seasons;
      mockShow.seasons = [{ season_number: 1 }, { season_number: 2 }] as any;
      const refreshedShow = {
        ...mockShow,
        seasons: [{ season_number: 1 }, { season_number: 3 }],
      };
      const refetch = jest.fn().mockResolvedValue({
        data: refreshedShow,
        isLoading: false,
        isError: false,
        error: null,
      });

      mockUseQuery.mockImplementation(({ queryKey }: any) => {
        if (queryKey[0] === 'tv' && queryKey.length === 2) {
          return {
            data: mockShow,
            isLoading: false,
            isError: false,
            error: null,
            refetch,
          };
        }
        if (queryKey[2] === 'all-seasons') {
          return { data: [], isLoading: false, isError: false, refetch: jest.fn() };
        }
        return { data: undefined, isLoading: false, isError: false, refetch: jest.fn() };
      });

      const getSeasonDetailsMock = tmdbApi.getSeasonDetails as jest.Mock;
      getSeasonDetailsMock.mockReset();
      getSeasonDetailsMock.mockResolvedValue({ season_number: 0, episodes: [] });
      mockFetchQuery.mockImplementation(({ queryFn }: any) => queryFn());

      try {
        const { UNSAFE_getByType } = render(<TVDetailScreen />);

        const scrollView = UNSAFE_getByType(Animated.ScrollView);
        await act(async () => {
          await scrollView.props.refreshControl.props.onRefresh();
        });

        expect(refetch).toHaveBeenCalledTimes(1);
        expect(mockFetchQuery).toHaveBeenCalledWith(
          expect.objectContaining({
            queryKey: ['tv', 10, 'all-seasons'],
            staleTime: 0,
          })
        );

        // The added season 3 must be fetched; the removed season 2 must not, or
        // else the refresh raced against the pre-refresh closure's season list.
        const fetchedSeasonNumbers = getSeasonDetailsMock.mock.calls.map((call) => call[1]);
        expect(fetchedSeasonNumbers).toEqual([1, 3]);
      } finally {
        mockShow.seasons = originalSeasons;
      }
    });
  });

  it('opens all photos from See All on the Photos row', () => {
    const defaultQuery = mockUseQuery.getMockImplementation()!;
    mockUseQuery.mockImplementation((args: { queryKey: unknown[] }) =>
      args.queryKey[2] === 'images'
        ? {
            data: { backdrops: [{ file_path: '/b.jpg' }], posters: [] },
            isLoading: false,
            isError: false,
            refetch: jest.fn(),
          }
        : defaultQuery(args)
    );

    const { getByTestId, getByText } = render(<TVDetailScreen />);

    expect(getByText('text')).toBeTruthy();
    fireEvent.press(getByTestId('photos-see-all'));

    expect(mockPush).toHaveBeenCalledWith(
      expect.stringMatching(/^\/\(tabs\)\/discover\/tv\/10\/photos\?title=/)
    );
  });

  it('opens all videos from See All on the Videos row', () => {
    const { getByTestId } = render(<TVDetailScreen />);

    fireEvent.press(getByTestId('videos-see-all'));

    expect(mockPush).toHaveBeenCalledWith(
      expect.stringMatching(/^\/\(tabs\)\/discover\/tv\/10\/videos\?title=/)
    );
  });

  it('loads "More like this" and recommendations (once their row is reached) from the shared pages', () => {
    render(<TVDetailScreen />);

    expect(mockUseMoreTitles).toHaveBeenCalledWith('similar', 'tv', 10);
    expect(mockUseMoreTitles).toHaveBeenCalledWith('recommendations', 'tv', 10, {
      enabled: false,
    });
  });

  it('shows the first 10 similar titles and opens See All for each row', () => {
    mockUseMoreTitles.mockImplementation((kind: string) => ({
      items: kind === 'similar' ? Array.from({ length: 15 }, (_, i) => ({ id: 100 + i })) : [],
      isLoading: false,
      isError: false,
      refetch: jest.fn(),
    }));
    const { getByTestId } = render(<TVDetailScreen />);

    expect(getByTestId('similar-see-all').props.itemCount).toBe(10);
    fireEvent.press(getByTestId('similar-see-all'));
    fireEvent.press(getByTestId('recommendations-see-all'));

    expect(mockPush).toHaveBeenCalledWith(
      expect.stringMatching(/^\/\(tabs\)\/discover\/tv\/10\/similar\?title=/)
    );
    expect(mockPush).toHaveBeenCalledWith(
      expect.stringMatching(/^\/\(tabs\)\/discover\/tv\/10\/recommendations\?title=/)
    );
  });
});
