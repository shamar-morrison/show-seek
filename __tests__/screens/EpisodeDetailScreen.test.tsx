import EpisodeDetailScreen from '@/src/screens/EpisodeDetailScreen';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import React from 'react';
import { Alert } from 'react-native';

const mockPush = jest.fn();
const mockBack = jest.fn();
let mockNavigationState: { index: number; routes: { name: string; params?: object }[] } = {
  index: 0,
  routes: [],
};
const mockUseQuery = jest.fn();
const mockIsAccountRequired = jest.fn(() => false);
const mockMarkEpisodeWatchedMutate = jest.fn();
const mockMarkEpisodeWatchedMutateAsync = jest.fn();
const mockMarkEpisodeUnwatchedMutate = jest.fn();
const mockEnsureNoteLoadedForEdit = jest.fn();
const mockNoteModalPresent = jest.fn();
const mockResolvePosterPath = jest.fn();
const mockToggleFavoriteEpisodeMutate = jest.fn();
const mockToggleFavoriteEpisodeMutateAsync = jest.fn();
const mockAddToListPresent = jest.fn();
const mockRefreshEpisodeListEntries = jest.fn();
let mockLists: { id: string; items: Record<string, unknown> }[] = [];
let mockIsWatched = false;
let mockWatchCount = 0;
const mockAddWatch = jest.fn();
const mockDeleteWatch = jest.fn();
const mockToastShow = jest.fn();
let mockMarkAsWatchedModalProps: any = null;
let mockCalendarButtonProps: any = null;
jest.mock('@/src/components/reminder/AddToCalendarButton', () => ({
  AddToCalendarButton: (props: any) => {
    mockCalendarButtonProps = props;
    return null;
  },
}));
const mockUndoEpisodeChange = jest.fn();
let mockPreferences: {
  showOriginalTitles: boolean;
  allowUnreleasedEpisodeWatches: boolean;
  blurPlotSpoilers?: boolean;
  quickMarkAsWatched?: boolean;
} = {
  showOriginalTitles: false,
  allowUnreleasedEpisodeWatches: false,
};
let mockStills: { file_path: string }[] = [];
let mockRelatedEpisodesProps: any = null;
let mockUseMediaNoteValue: any = {
  note: null,
  hasNote: false,
  isLoading: false,
  ensureNoteLoadedForEdit: mockEnsureNoteLoadedForEdit,
};
let mockUseIsEpisodeFavoritedValue = {
  isFavorited: false,
  isLoading: false,
};
let mockToggleFavoriteEpisodeValue = {
  mutate: mockToggleFavoriteEpisodeMutate,
  mutateAsync: mockToggleFavoriteEpisodeMutateAsync,
  isPending: false,
};

const mockTvShow = {
  id: 10,
  name: 'Loaded Show',
  original_name: 'Loaded Show',
  poster_path: '/show.jpg',
};

const mockEpisode = {
  id: 200,
  name: 'Pilot',
  overview: 'Episode overview',
  still_path: '/still.jpg',
  air_date: '2024-01-01',
  runtime: 42,
  vote_average: 8.3,
};

const mockSeason = {
  episodes: [],
};

const setMockQueries = (episodeOverrides: Partial<typeof mockEpisode> = {}) => {
  const episodeData = { ...mockEpisode, ...episodeOverrides };

  mockUseQuery.mockImplementation(({ queryKey }: { queryKey: unknown[] }) => {
    const lastKey = queryKey[queryKey.length - 1];

    if (queryKey[0] === 'tv' && queryKey.length === 2) {
      return {
        data: mockTvShow,
        isLoading: false,
        isError: false,
        error: null,
        refetch: jest.fn(),
      };
    }

    if (queryKey[0] === 'tv' && queryKey[2] === 'season' && queryKey.length === 4) {
      return {
        data: mockSeason,
        isLoading: false,
        isError: false,
        error: null,
        refetch: jest.fn(),
      };
    }

    if (lastKey === 'details') {
      return {
        data: episodeData,
        isLoading: false,
        isError: false,
        error: null,
        refetch: jest.fn(),
      };
    }

    if (lastKey === 'credits') {
      return {
        data: { guest_stars: [], crew: [] },
        isLoading: false,
        isError: false,
        error: null,
        refetch: jest.fn(),
      };
    }

    if (lastKey === 'videos') {
      return {
        data: [],
        isLoading: false,
        isError: false,
        error: null,
        refetch: jest.fn(),
      };
    }

    if (lastKey === 'images') {
      return {
        data: { stills: mockStills },
        isLoading: false,
        isError: false,
        error: null,
        refetch: jest.fn(),
      };
    }

    return {
      data: undefined,
      isLoading: false,
      isError: false,
      error: null,
      refetch: jest.fn(),
    };
  });
};

const mockOpenShareCard = jest.fn();
let mockSeasonProgress: { watchedCount: number; progressTotalCount: number } | null = null;
jest.mock('@/src/hooks/useOpenShareCard', () => ({
  useOpenShareCard: () => mockOpenShareCard,
}));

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
    useLocalSearchParams: () => ({ id: '10', seasonNum: '1', episodeNum: '2' }),
    useRouter: () => ({
      push: mockPush,
      back: mockBack,
    }),
    useNavigation: () => ({ getState: () => mockNavigationState }),
  };
});

jest.mock('@tanstack/react-query', () => ({
  useQuery: (args: any) => mockUseQuery(args),
}));

jest.mock('react-native-safe-area-context', () => {
  const React = require('react');
  return {
    SafeAreaView: ({ children }: { children: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children),
  };
});

jest.mock('expo-linear-gradient', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    LinearGradient: ({ children }: { children?: React.ReactNode }) =>
      React.createElement(View, null, children),
  };
});

jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(),
  notificationAsync: jest.fn(),
  ImpactFeedbackStyle: {
    Light: 'light',
    Medium: 'medium',
  },
  NotificationFeedbackType: {
    Success: 'success',
    Error: 'error',
  },
}));

jest.mock('@/src/api/tmdb', () => ({
  getImageUrl: (path: string | null) => (path ? `https://image.tmdb.org/t/p${path}` : null),
  TMDB_IMAGE_SIZES: {
    backdrop: { large: 'w1280', original: 'original' },
  },
  tmdbApi: {
    getTVShowDetails: jest.fn(),
    getSeasonDetails: jest.fn(),
    getEpisodeDetails: jest.fn(),
    getEpisodeCredits: jest.fn(),
    getEpisodeVideos: jest.fn(),
    getEpisodeImages: jest.fn(),
  },
}));

jest.mock('@/src/components/detail/detailStyles', () => ({
  useDetailStyles: () => ({
    sectionTitle: {},
    readMore: {},
    episodeHeroContainer: {},
  }),
}));

jest.mock('@/src/context/AccentColorProvider', () => ({
  useAccentColor: () => ({ accentColor: '#ff0000' }),
}));

jest.mock('@/src/context/PremiumContext', () => ({
  usePremium: () => ({ isPremium: true }),
}));

jest.mock('@/src/context/TabContext', () => ({
  useCurrentTab: () => 'discover',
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

jest.mock('@/src/hooks/useEpisodeTracking', () => ({
  useShowEpisodeTracking: () => ({ data: null }),
  useIsEpisodeWatched: () => ({ isWatched: mockIsWatched }),
  useSeasonProgress: () => ({ progress: mockSeasonProgress }),
  useMarkEpisodeWatched: () => ({
    mutate: mockMarkEpisodeWatchedMutate,
    mutateAsync: mockMarkEpisodeWatchedMutateAsync,
    isPending: false,
  }),
  useMarkEpisodeUnwatched: () => ({ mutate: mockMarkEpisodeUnwatchedMutate, isPending: false }),
}));

jest.mock('@/src/hooks/useEpisodeRewatches', () => {
  class EpisodeRewatchLimitError extends Error {}
  return {
    EpisodeRewatchLimitError,
    useEpisodeWatches: () => ({ watches: [], count: mockWatchCount, isLoading: false }),
    useEpisodeWatchActions: () => ({
      addWatch: mockAddWatch,
      deleteWatch: mockDeleteWatch,
      isPending: false,
    }),
  };
});

jest.mock('@/src/hooks/useEpisodeUndo', () => ({
  useUndoEpisodeChange: () => mockUndoEpisodeChange,
}));

jest.mock('@/src/components/MarkAsWatchedModal', () => ({
  __esModule: true,
  default: (props: any) => {
    mockMarkAsWatchedModalProps = props;
    return null;
  },
}));

jest.mock('@/src/hooks/useFavoriteEpisodes', () => ({
  useIsEpisodeFavorited: () => mockUseIsEpisodeFavoritedValue,
  useToggleFavoriteEpisode: () => mockToggleFavoriteEpisodeValue,
}));

jest.mock('@/src/hooks/useLists', () => ({
  useMediaLists: () => ({ membership: {} }),
  useLists: () => ({ data: mockLists }),
}));

jest.mock('@/src/hooks/useNotes', () => ({
  useCanCreateNote: () => jest.fn(async () => true),
  useMediaNote: () => mockUseMediaNoteValue,
}));

jest.mock('@/src/hooks/usePosterOverrides', () => ({
  usePosterOverrides: () => ({
    resolvePosterPath: (...args: unknown[]) => mockResolvePosterPath(...args),
  }),
}));

jest.mock('@/src/hooks/usePreferences', () => ({
  usePreferences: () => ({
    preferences: mockPreferences,
  }),
}));

jest.mock('@/src/hooks/useProgressiveRender', () => ({
  useProgressiveRender: () => ({ isReady: true }),
}));

jest.mock('@/src/hooks/useRatings', () => ({
  useEpisodeRating: () => ({ userRating: 0, isLoading: false }),
  useSeasonRating: () => ({ userRating: 7, isLoading: false }),
}));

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

jest.mock('@/src/hooks/useRefreshEpisodeListEntries', () => ({
  useRefreshEpisodeListEntries: (args: unknown) => mockRefreshEpisodeListEntries(args),
}));

jest.mock('@/src/components/AddToListModal', () => {
  const React = require('react');
  const MockAddToListModal = React.forwardRef((props: any, ref: any) => {
    React.useImperativeHandle(ref, () => ({
      present: () => mockAddToListPresent(props.mediaItem),
      dismiss: jest.fn().mockResolvedValue(undefined),
    }));
    return null;
  });
  MockAddToListModal.displayName = 'MockAddToListModal';
  return { __esModule: true, default: MockAddToListModal };
});

jest.mock('@/src/components/RatingButton', () => () => null);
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
jest.mock('@/src/components/ImageLightbox', () => () => null);
jest.mock('@/src/components/VideoPlayerModal', () => () => null);
jest.mock('@/src/components/UserRating', () => () => null);

jest.mock('@/src/components/ui/AnimatedScrollHeader', () => ({
  AnimatedScrollHeader: () => null,
}));

jest.mock('@/src/components/ui/AppErrorState', () => {
  const React = require('react');
  const { Text } = require('react-native');
  const { TouchableOpacity } = require('react-native');
  const AppErrorState = ({
    message,
    onRetry,
    retryLabel,
    retryTestID,
  }: {
    message: string;
    onRetry?: () => void;
    retryLabel?: string;
    retryTestID?: string;
  }) =>
    React.createElement(
      React.Fragment,
      null,
      React.createElement(Text, null, message),
      onRetry
        ? React.createElement(
            TouchableOpacity,
            { onPress: onRetry, testID: retryTestID },
            React.createElement(Text, null, retryLabel ?? 'Retry')
          )
        : null
    );
  AppErrorState.displayName = 'AppErrorState';
  return AppErrorState;
});

jest.mock('@/src/components/ui/ExpandableText', () => ({
  ExpandableText: ({ text }: { text: string }) => {
    const React = require('react');
    const { Text } = require('react-native');
    return React.createElement(Text, null, text);
  },
}));

jest.mock('@/src/components/ui/FullScreenLoading', () => ({
  FullScreenLoading: () => {
    const React = require('react');
    const { Text } = require('react-native');
    return React.createElement(Text, null, 'loading');
  },
}));

jest.mock('@/src/components/ui/MediaImage', () => ({
  MediaImage: (props: any) => {
    const React = require('react');
    return React.createElement('Image', props);
  },
}));

jest.mock('@/src/components/ui/SectionSeparator', () => ({
  SectionSeparator: () => null,
}));

jest.mock('@/src/components/ui/Toast', () => {
  const React = require('react');
  const Toast = React.forwardRef((_props: any, ref: any) => {
    React.useImperativeHandle(ref, () => ({ show: mockToastShow }));
    return null;
  });
  Toast.displayName = 'Toast';
  return { __esModule: true, default: Toast };
});

jest.mock('@/src/components/detail/CastSection', () => ({ CastSection: () => null }));
jest.mock('@/src/components/detail/CrewSection', () => ({ CrewSection: () => null }));
jest.mock('@/src/components/detail/PhotosSection', () => ({ PhotosSection: () => null }));
jest.mock('@/src/components/detail/RelatedEpisodesSection', () => ({
  RelatedEpisodesSection: (props: any) => {
    mockRelatedEpisodesProps = props;
    return null;
  },
}));
jest.mock('@/src/components/detail/VideosSection', () => ({ VideosSection: () => null }));

describe('EpisodeDetailScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockNavigationState = { index: 0, routes: [] };
    mockIsWatched = false;
    mockWatchCount = 0;
    mockMarkAsWatchedModalProps = null;
    mockCalendarButtonProps = null;
    mockAddWatch.mockResolvedValue('new-watch');
    mockDeleteWatch.mockResolvedValue(undefined);
    mockSeasonProgress = null;
    mockStills = [];
    mockRelatedEpisodesProps = null;
    mockLists = [{ id: 'currently-watching', items: {} }];
    mockPreferences = {
      showOriginalTitles: false,
      allowUnreleasedEpisodeWatches: false,
    };
    mockResolvePosterPath.mockReturnValue('/resolved-show.jpg');
    mockUseIsEpisodeFavoritedValue = {
      isFavorited: false,
      isLoading: false,
    };
    mockToggleFavoriteEpisodeValue = {
      mutate: mockToggleFavoriteEpisodeMutate,
      mutateAsync: mockToggleFavoriteEpisodeMutateAsync,
      isPending: false,
    };
    mockUseMediaNoteValue = {
      note: null,
      hasNote: false,
      isLoading: false,
      ensureNoteLoadedForEdit: mockEnsureNoteLoadedForEdit,
    };
    mockEnsureNoteLoadedForEdit.mockResolvedValue(null);

    setMockQueries();
  });

  it('puts Add to List first in the action row and opens it with the episode entry', () => {
    const { getByTestId, UNSAFE_root } = render(<EpisodeDetailScreen />);

    const actionIds = UNSAFE_root.findAll(
      (node: { type: unknown; props: { testID?: unknown } }) =>
        typeof node.type === 'string' &&
        typeof node.props.testID === 'string' &&
        /^episode-.+-action$/.test(node.props.testID)
    ).map((node: { props: { testID?: unknown } }) => node.props.testID);
    expect(actionIds[0]).toBe('episode-add-to-list-action');
    expect(actionIds).toContain('episode-favorite-action');

    const button = getByTestId('episode-add-to-list-action');
    expect(button.props.accessibilityState).toEqual({ selected: false });
    fireEvent.press(button);

    expect(mockAddToListPresent).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 10,
        media_type: 'episode',
        season_number: 1,
        episode_number: 2,
        episode_name: 'Pilot',
        show_name: 'Loaded Show',
        title: 'Loaded Show · S1E2 · Pilot',
        poster_path: '/show.jpg',
        still_path: '/still.jpg',
        release_date: '2024-01-01',
        episodeRuntimeMinutes: 42,
      })
    );
  });

  it('highlights Add to List when the episode is in a list', () => {
    mockLists = [
      {
        id: 'watchlist',
        items: {
          'episode-10-1-2': { id: 10, media_type: 'episode', season_number: 1, episode_number: 2 },
        },
      },
    ];

    const { getByTestId } = render(<EpisodeDetailScreen />);

    expect(getByTestId('episode-add-to-list-action').props.accessibilityState).toEqual({
      selected: true,
    });
  });

  it("shows the list's own icon for one list and the multiple-lists icon only for several", () => {
    const { Bookmark02Icon, CheckListIcon, Folder01Icon, PlusSignIcon } = jest.requireActual(
      '@hugeicons/core-free-icons'
    );
    const buttonIcon = (screen: ReturnType<typeof render>) =>
      screen
        .getByTestId('episode-add-to-list-action')
        .findAll((node: any) => node.props?.icon !== undefined)[0].props.icon;
    const entry = { id: 10, media_type: 'episode', season_number: 1, episode_number: 2 };

    mockLists = [{ id: 'watchlist', items: {} }];
    const screen = render(<EpisodeDetailScreen />);
    expect(buttonIcon(screen)).toBe(PlusSignIcon);

    mockLists = [{ id: 'watchlist', items: { 'episode-10-1-2': entry } }];
    screen.rerender(<EpisodeDetailScreen />);
    expect(buttonIcon(screen)).toBe(Bookmark02Icon);
    // The button is tinted with the list's color, as on movie and show pages.
    const { hexToRGBA } = jest.requireActual('@/src/constants/theme');
    const { StyleSheet } = jest.requireActual('react-native');
    expect(
      StyleSheet.flatten(screen.getByTestId('episode-add-to-list-action').props.style)
    ).toMatchObject({
      backgroundColor: hexToRGBA('#3b82f6', 0.15),
      borderColor: hexToRGBA('#3b82f6', 0.5),
    });

    mockLists = [{ id: 'my-list', items: { 'episode-10-1-2': entry } }];
    screen.rerender(<EpisodeDetailScreen />);
    expect(buttonIcon(screen)).toBe(Folder01Icon);

    mockLists = [
      { id: 'watchlist', items: { 'episode-10-1-2': entry } },
      { id: 'my-list', items: { 'episode-10-1-2': entry } },
    ];
    screen.rerender(<EpisodeDetailScreen />);
    expect(buttonIcon(screen)).toBe(CheckListIcon);
  });

  it("offers the show instead of a retry when TMDB doesn't have the episode anymore", () => {
    const fallback = mockUseQuery.getMockImplementation()!;
    mockUseQuery.mockImplementation((args: { queryKey: unknown[] }) =>
      args.queryKey[args.queryKey.length - 1] === 'details'
        ? {
            data: undefined,
            isLoading: false,
            isError: true,
            error: { status: 404, message: 'The resource you requested could not be found.' },
            refetch: jest.fn(),
          }
        : fallback(args)
    );

    const { getByText, getByTestId, queryByText } = render(<EpisodeDetailScreen />);

    expect(
      getByText("TMDB doesn't have this episode anymore. It may have been removed or renumbered.")
    ).toBeTruthy();
    expect(queryByText('Failed to load episode details')).toBeNull();
    fireEvent.press(getByTestId('episode-missing-go-to-show'));
    expect(mockPush).toHaveBeenCalledWith('/(tabs)/discover/tv/10');
  });

  it('opens the seasons list on this season from the breadcrumb when not opened from it', () => {
    mockNavigationState = {
      index: 1,
      routes: [
        { name: 'calendar' },
        { name: 'tv/[id]/season/[seasonNum]/episode/[episodeNum]/index' },
      ],
    };

    const { getByTestId } = render(<EpisodeDetailScreen />);
    fireEvent.press(getByTestId('episode-breadcrumb-season'));

    expect(mockPush).toHaveBeenCalledWith('/(tabs)/discover/tv/10/seasons?season=1');
    expect(mockBack).not.toHaveBeenCalled();
  });

  it("goes back from the breadcrumb when the previous screen is this show's seasons list", () => {
    mockNavigationState = {
      index: 1,
      routes: [
        { name: 'tv/[id]/seasons', params: { id: '10' } },
        { name: 'tv/[id]/season/[seasonNum]/episode/[episodeNum]/index' },
      ],
    };

    const { getByTestId } = render(<EpisodeDetailScreen />);
    fireEvent.press(getByTestId('episode-breadcrumb-season'));

    expect(mockBack).toHaveBeenCalled();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('keeps the usual retry for other errors', () => {
    const fallback = mockUseQuery.getMockImplementation()!;
    mockUseQuery.mockImplementation((args: { queryKey: unknown[] }) =>
      args.queryKey[args.queryKey.length - 1] === 'details'
        ? {
            data: undefined,
            isLoading: false,
            isError: true,
            error: { status: 500, message: 'TMDB request failed' },
            refetch: jest.fn(),
          }
        : fallback(args)
    );

    const { getByText, queryByTestId } = render(<EpisodeDetailScreen />);

    expect(getByText('Failed to load episode details')).toBeTruthy();
    expect(queryByTestId('episode-missing-go-to-show')).toBeNull();
  });

  it('asks a guest to sign in instead of opening Add to List', () => {
    mockIsAccountRequired.mockReturnValueOnce(true);
    const { getByTestId } = render(<EpisodeDetailScreen />);

    fireEvent.press(getByTestId('episode-add-to-list-action'));

    expect(mockAddToListPresent).not.toHaveBeenCalled();
  });

  it('refreshes saved entries of this episode with its loaded details', () => {
    render(<EpisodeDetailScreen />);

    expect(mockRefreshEpisodeListEntries).toHaveBeenCalledWith(
      expect.objectContaining({
        tvId: 10,
        seasonNumber: 1,
        episodeNumber: 2,
        episode: expect.objectContaining({ name: 'Pilot' }),
        lists: mockLists,
      })
    );
  });

  it('shows a spinner and disables the favorite button while the favorite mutation is pending', () => {
    mockToggleFavoriteEpisodeValue = {
      mutate: mockToggleFavoriteEpisodeMutate,
      mutateAsync: mockToggleFavoriteEpisodeMutateAsync,
      isPending: true,
    };

    const { getByTestId, queryByTestId } = render(<EpisodeDetailScreen />);

    expect(getByTestId('episode-favorite-action').props.disabled).toBe(true);
    expect(getByTestId('episode-favorite-action-spinner')).toBeTruthy();
    expect(queryByTestId('episode-favorite-action-icon')).toBeNull();
  });

  it('renders the heart icon when the favorite action is idle', () => {
    const { getByTestId, queryByTestId } = render(<EpisodeDetailScreen />);

    expect(getByTestId('episode-favorite-action').props.disabled).toBe(false);
    expect(getByTestId('episode-favorite-action-icon')).toBeTruthy();
    expect(queryByTestId('episode-favorite-action-spinner')).toBeNull();
  });

  describe('Add to calendar', () => {
    it('offers the air date of an episode that has not aired', () => {
      setMockQueries({ air_date: '2999-01-01' });
      render(<EpisodeDetailScreen />);

      expect(mockCalendarButtonProps.event).toEqual({
        title: 'Loaded Show S1E2 · Pilot',
        date: '2999-01-01',
        notes: 'Added from ShowSeek',
      });
    });

    it("leaves the episode's name out under spoiler protection", () => {
      mockPreferences = { ...mockPreferences, blurPlotSpoilers: true };
      setMockQueries({ air_date: '2999-01-01' });
      render(<EpisodeDetailScreen />);

      expect(mockCalendarButtonProps.event.title).toBe('Loaded Show S1E2');
    });

    it('is not offered once the episode has aired, or when it is watched', () => {
      setMockQueries();
      render(<EpisodeDetailScreen />);
      expect(mockCalendarButtonProps).toBeNull();

      mockIsWatched = true;
      setMockQueries({ air_date: '2999-01-01' });
      render(<EpisodeDetailScreen />);
      expect(mockCalendarButtonProps).toBeNull();
    });
  });

  it('keeps a future episode locked when the unreleased watch preference is off', () => {
    setMockQueries({ air_date: '2999-01-01' });

    const { getByText } = render(<EpisodeDetailScreen />);

    fireEvent.press(getByText('Not yet aired'));
    expect(mockMarkEpisodeWatchedMutate).not.toHaveBeenCalled();
  });

  it('allows marking a future episode watched when the unreleased watch preference is on', () => {
    mockPreferences = {
      showOriginalTitles: false,
      allowUnreleasedEpisodeWatches: true,
      quickMarkAsWatched: true,
    };
    setMockQueries({ air_date: '2999-01-01' });

    const { getByText } = render(<EpisodeDetailScreen />);

    fireEvent.press(getByText('Mark as Watched'));
    expect(mockMarkEpisodeWatchedMutate).toHaveBeenCalledTimes(1);
  });

  it('allows unwatching a future episode even when the unreleased watch preference is off', () => {
    mockIsWatched = true;
    setMockQueries({ air_date: '2999-01-01' });

    const { getByText } = render(<EpisodeDetailScreen />);

    fireEvent.press(getByText('Mark as Unwatched'));
    expect(mockMarkEpisodeUnwatchedMutate).toHaveBeenCalledTimes(1);
  });

  describe('undo', () => {
    const record = (overrides: Record<string, unknown> = {}) => ({
      tvShowId: 10,
      restore: {},
      remove: ['1_2'],
      rewatches: {},
      previousMetadata: null,
      addedToWatching: false,
      removedFromShouldWatch: [],
      ...overrides,
    });
    const lastToast = () => mockToastShow.mock.calls.at(-1);

    beforeEach(() => {
      mockUndoEpisodeChange.mockResolvedValue(undefined);
    });

    it('offers Undo after unwatching, which puts the episode back', async () => {
      mockIsWatched = true;
      mockWatchCount = 1;
      const unwatched = record({ remove: [], restore: { '1_2': { watchedAt: 5 } } });
      mockMarkEpisodeUnwatchedMutate.mockImplementation((_params, options) =>
        options?.onSuccess?.(unwatched)
      );
      const { getByText } = render(<EpisodeDetailScreen />);

      fireEvent.press(getByText('Mark as Unwatched'));

      const [message, options] = lastToast();
      expect(message).toBe('Marked as unwatched');
      options.action.onPress();
      expect(mockUndoEpisodeChange).toHaveBeenCalledWith(unwatched);
    });

    it('offers Undo when a quick mark also marked earlier episodes', () => {
      mockPreferences = { ...mockPreferences, quickMarkAsWatched: true };
      mockMarkEpisodeWatchedMutate.mockImplementation((_params, options) =>
        options?.onSuccess?.(record({ remove: ['1_2', '1_1'] }))
      );
      const { getByText } = render(<EpisodeDetailScreen />);

      fireEvent.press(getByText('Mark as Watched'));

      const [message, options] = lastToast();
      expect(message).toBe('Marked 2 episodes as watched');
      expect(options.action.label).toBe('Undo');
    });

    it('stays quiet after a plain quick mark, which tapping again undoes', () => {
      mockPreferences = { ...mockPreferences, quickMarkAsWatched: true };
      mockMarkEpisodeWatchedMutate.mockImplementation((_params, options) =>
        options?.onSuccess?.(record())
      );
      const { getByText } = render(<EpisodeDetailScreen />);

      fireEvent.press(getByText('Mark as Watched'));

      expect(mockToastShow).not.toHaveBeenCalled();
    });

    it('confirms a date-sheet mark itself: plainly, or with Undo when it did more', async () => {
      const { getByText } = render(<EpisodeDetailScreen />);
      fireEvent.press(getByText('Mark as Watched'));
      expect(mockMarkAsWatchedModalProps.successMessage).toBeNull();

      mockMarkEpisodeWatchedMutateAsync.mockResolvedValueOnce(record());
      await act(async () => {
        await mockMarkAsWatchedModalProps.onMarkAsWatched(new Date());
      });
      expect(lastToast()).toEqual(['Marked as watched']);

      mockMarkEpisodeWatchedMutateAsync.mockResolvedValueOnce(record({ addedToWatching: true }));
      await act(async () => {
        await mockMarkAsWatchedModalProps.onMarkAsWatched(new Date());
      });
      expect(lastToast()[0]).toBe('Marked as watched');
      expect(lastToast()[1].action.label).toBe('Undo');
    });
  });

  describe('first watch date', () => {
    it('asks when the episode was watched, offering the air date', async () => {
      const { getByText } = render(<EpisodeDetailScreen />);

      fireEvent.press(getByText('Mark as Watched'));

      expect(mockMarkEpisodeWatchedMutate).not.toHaveBeenCalled();
      expect(mockMarkAsWatchedModalProps.visible).toBe(true);
      expect(mockMarkAsWatchedModalProps.releaseDateLabel).toBe('Air date');
      // The page shows its own toast (with Undo when the mark did more).
      expect(mockMarkAsWatchedModalProps.successMessage).toBeNull();

      const date = new Date('2025-06-02T20:00:00Z');
      await act(async () => {
        await mockMarkAsWatchedModalProps.onMarkAsWatched(date);
      });
      expect(mockMarkEpisodeWatchedMutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({
          tvShowId: 10,
          seasonNumber: 1,
          episodeNumber: 2,
          watchedAt: date.getTime(),
        })
      );
    });

    it('marks it watched now, without asking, with Quick Mark as Watched', () => {
      mockPreferences = { ...mockPreferences, quickMarkAsWatched: true };
      const { getByText } = render(<EpisodeDetailScreen />);

      fireEvent.press(getByText('Mark as Watched'));

      expect(mockMarkAsWatchedModalProps.visible).toBe(false);
      expect(mockMarkEpisodeWatchedMutate).toHaveBeenCalledTimes(1);
      expect(mockMarkEpisodeWatchedMutate.mock.calls[0][0]).not.toHaveProperty('watchedAt');
    });
  });

  describe('rewatches', () => {
    beforeEach(() => {
      mockIsWatched = true;
      mockWatchCount = 2;
    });

    it('shows the watch count and Watch again only once the episode is watched', () => {
      mockIsWatched = false;
      mockWatchCount = 0;
      const { queryByTestId, rerender } = render(<EpisodeDetailScreen />);
      expect(queryByTestId('episode-watch-again-action')).toBeNull();

      mockIsWatched = true;
      mockWatchCount = 2;
      rerender(<EpisodeDetailScreen />);
      expect(queryByTestId('episode-watch-again-action')).toBeTruthy();
      expect(queryByTestId('episode-watch-history-action')).toBeTruthy();
    });

    it("opens the episode's watch history under the show and episode code", () => {
      const { getByTestId } = render(<EpisodeDetailScreen />);

      fireEvent.press(getByTestId('episode-watch-history-action'));

      expect(mockPush).toHaveBeenCalledWith(
        expect.stringMatching(
          /^\/\(tabs\)\/discover\/tv\/10\/season\/1\/episode\/2\/watch-history\?title=/
        )
      );
    });

    it('asks when to date a rewatch, offering the air date', async () => {
      const { getByTestId } = render(<EpisodeDetailScreen />);

      fireEvent.press(getByTestId('episode-watch-again-action'));

      expect(mockMarkAsWatchedModalProps.visible).toBe(true);
      expect(mockMarkAsWatchedModalProps.releaseDateLabel).toBe('Air date');
      expect(mockMarkAsWatchedModalProps.onClearAll).toBeUndefined();
      const date = new Date('2026-01-02T00:00:00Z');
      await mockMarkAsWatchedModalProps.onMarkAsWatched(date);
      expect(mockAddWatch).toHaveBeenCalledWith(date);
    });

    it('adds a rewatch right away with Quick Mark as Watched', async () => {
      mockPreferences = { ...mockPreferences, quickMarkAsWatched: true };
      const { getByTestId } = render(<EpisodeDetailScreen />);

      fireEvent.press(getByTestId('episode-watch-again-action'));

      await waitFor(() =>
        expect(mockToastShow).toHaveBeenCalledWith('Rewatch added', expect.any(Object))
      );
      expect(mockAddWatch).toHaveBeenCalledWith(expect.any(Date));
      expect(mockMarkAsWatchedModalProps.visible).toBe(false);

      // Undo deletes exactly the watch just added.
      mockToastShow.mock.calls.at(-1)[1].action.onPress();
      expect(mockDeleteWatch).toHaveBeenCalledWith('new-watch');
    });

    it('asks before unwatching an episode watched more than once', () => {
      const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
      const { getByText } = render(<EpisodeDetailScreen />);

      fireEvent.press(getByText('Mark as Unwatched'));

      expect(mockMarkEpisodeUnwatchedMutate).not.toHaveBeenCalled();
      expect(alertSpy.mock.calls[0][1]).toContain('2 times');
      const buttons = alertSpy.mock.calls[0][2] as { style?: string; onPress?: () => void }[];
      buttons.find((button) => button.style === 'destructive')?.onPress?.();
      expect(mockMarkEpisodeUnwatchedMutate).toHaveBeenCalledTimes(1);
      alertSpy.mockRestore();
    });

    it('unwatches an episode watched once without asking', () => {
      mockWatchCount = 1;
      const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
      const { getByText } = render(<EpisodeDetailScreen />);

      fireEvent.press(getByText('Mark as Unwatched'));

      expect(alertSpy).not.toHaveBeenCalled();
      expect(mockMarkEpisodeUnwatchedMutate).toHaveBeenCalledTimes(1);
      alertSpy.mockRestore();
    });
  });

  it('opens the note editor with preloaded note content', async () => {
    mockEnsureNoteLoadedForEdit.mockResolvedValueOnce({
      id: 'episode-10-1-2',
      userId: 'test-user-id',
      mediaType: 'episode',
      mediaId: 10,
      content: 'Loaded episode note',
      posterPath: '/show.jpg',
      mediaTitle: 'Pilot',
      createdAt: new Date(),
      updatedAt: new Date(),
      seasonNumber: 1,
      episodeNumber: 2,
      showId: 10,
    });

    const { getByTestId } = render(<EpisodeDetailScreen />);

    fireEvent.press(getByTestId('episode-note-action'));

    await waitFor(() => {
      expect(mockNoteModalPresent).toHaveBeenCalledWith(
        expect.objectContaining({
          mediaType: 'episode',
          mediaId: 10,
          seasonNumber: 1,
          episodeNumber: 2,
          posterPath: '/resolved-show.jpg',
          mediaTitle: 'Pilot',
          initialNote: 'Loaded episode note',
          showId: 10,
        })
      );
    });
  });

  it('opens the share card editor with the episode from the action row', () => {
    const { getByTestId } = render(<EpisodeDetailScreen />);
    expect(mockOpenShareCard).not.toHaveBeenCalled();

    fireEvent.press(getByTestId('episode-share-card-action'));

    expect(mockOpenShareCard).toHaveBeenLastCalledWith([
      expect.objectContaining({
        kind: 'episode',
        showTitle: mockTvShow.name,
        episodeTitle: mockEpisode.name,
        seasonNumber: 1,
        episodeNumber: 2,
        stillPath: mockEpisode.still_path,
        runtimeMinutes: mockEpisode.runtime,
        userRating: expect.any(Number),
      }),
    ]);
  });

  it('also offers the progress card once the season has been started', () => {
    mockSeasonProgress = { watchedCount: 3, progressTotalCount: 10 };
    const { getByTestId } = render(<EpisodeDetailScreen />);

    fireEvent.press(getByTestId('episode-share-card-action'));

    expect(mockOpenShareCard).toHaveBeenLastCalledWith([
      expect.objectContaining({ kind: 'episode' }),
      expect.objectContaining({
        kind: 'progress',
        showTitle: mockTvShow.name,
        watchedCount: 3,
        totalCount: 10,
        userRating: 7,
      }),
    ]);
  });

  it('does not offer the progress card when nothing in the season is watched', () => {
    mockSeasonProgress = { watchedCount: 0, progressTotalCount: 10 };
    const { getByTestId } = render(<EpisodeDetailScreen />);

    fireEvent.press(getByTestId('episode-share-card-action'));

    const [cards] = mockOpenShareCard.mock.lastCall as [{ kind: string }[]];
    expect(cards.map((card) => card.kind)).toEqual(['episode']);
  });

  it('alerts and opens a blank note editor when preload fails for a new note', async () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    mockEnsureNoteLoadedForEdit.mockRejectedValueOnce(new Error('Failed to load note'));

    const { getByTestId } = render(<EpisodeDetailScreen />);

    fireEvent.press(getByTestId('episode-note-action'));

    await waitFor(() => {
      expect(alertSpy).toHaveBeenCalled();
      expect(mockNoteModalPresent).toHaveBeenCalledWith(
        expect.objectContaining({
          mediaType: 'episode',
          mediaId: 10,
          seasonNumber: 1,
          episodeNumber: 2,
          mediaTitle: 'Pilot',
          initialNote: '',
          showId: 10,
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

    const { getByTestId } = render(<EpisodeDetailScreen />);

    fireEvent.press(getByTestId('episode-note-action'));

    await waitFor(() => {
      expect(alertSpy).toHaveBeenCalled();
    });

    expect(mockNoteModalPresent).not.toHaveBeenCalled();
    alertSpy.mockRestore();
  });

  describe('spoiler protection', () => {
    beforeEach(() => {
      mockPreferences = { ...mockPreferences, blurPlotSpoilers: true };
      mockStills = [{ file_path: '/still-a.jpg' }];
    });

    // The hero still is the first image on the page.
    const heroImage = (root: any) => root.findAll((node: any) => node.type === 'Image')[0];

    it('hides an unwatched episode until any part of the page is tapped', () => {
      const { getByTestId, queryByText, getByText, queryByTestId, UNSAFE_root } = render(
        <EpisodeDetailScreen />
      );

      expect(queryByText('Pilot')).toBeNull();
      expect(getByTestId('episode-title-reveal')).toBeTruthy();
      expect(heroImage(UNSAFE_root).props.blurRadius).toBe(40);
      expect(getByTestId('episode-photos-reveal')).toBeTruthy();
      expect(getByTestId('episode-overview')).toBeTruthy();
      expect(mockRelatedEpisodesProps).toMatchObject({
        spoilerProtection: true,
        isCurrentRevealed: false,
      });

      fireEvent.press(getByTestId('episode-title-reveal'));

      expect(getByText('Pilot')).toBeTruthy();
      expect(heroImage(UNSAFE_root).props.blurRadius).toBeUndefined();
      expect(queryByTestId('episode-photos-reveal')).toBeNull();
      expect(queryByTestId('episode-hero-still-reveal')).toBeNull();
      expect(mockRelatedEpisodesProps.isCurrentRevealed).toBe(true);
    });

    it('reveals the page from the blurred still too', () => {
      const { getByTestId, getByText } = render(<EpisodeDetailScreen />);

      fireEvent.press(getByTestId('episode-hero-still-reveal'));

      expect(getByText('Pilot')).toBeTruthy();
    });

    it('shows a watched episode normally', () => {
      mockIsWatched = true;
      const { getByText, queryByTestId } = render(<EpisodeDetailScreen />);

      expect(getByText('Pilot')).toBeTruthy();
      expect(queryByTestId('episode-title-reveal')).toBeNull();
      expect(queryByTestId('episode-photos-reveal')).toBeNull();
    });

    it('hides nothing when protection is off', () => {
      mockPreferences = { ...mockPreferences, blurPlotSpoilers: false };
      const { getByText, queryByTestId } = render(<EpisodeDetailScreen />);

      expect(getByText('Pilot')).toBeTruthy();
      expect(queryByTestId('episode-hero-still-reveal')).toBeNull();
      expect(mockRelatedEpisodesProps.spoilerProtection).toBe(false);
    });
  });
});
