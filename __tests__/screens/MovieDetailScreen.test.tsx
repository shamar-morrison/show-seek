import MovieDetailScreen from '@/src/screens/MovieDetailScreen';
import { act, fireEvent, render } from '@testing-library/react-native';
import React from 'react';

const mockPush = jest.fn();
const mockBack = jest.fn();
const mockUseQuery = jest.fn();
const mockIsAccountRequired = jest.fn(() => false);
const mockCanCreateReminder = jest.fn(async () => true);
let mockActionButtonsProps: any = {};
let mockReminderModalProps: any = {};
let mockMovieLoading = false;

const mockMovie = {
  id: 10,
  title: 'Loaded Movie',
  original_title: 'Loaded Movie',
  overview: 'Loaded Movie Overview',
  poster_path: '/movie.jpg',
  backdrop_path: '/movie-backdrop.jpg',
  vote_average: 8.4,
  runtime: 120,
  release_date: '2024-01-01',
  genres: [{ id: 18, name: 'Drama' }],
  belongs_to_collection: null,
  videos: { results: [] },
};

jest.mock('expo-router', () => {
  const React = require('react');
  const Stack = ({ children }: { children: React.ReactNode }) =>
    React.createElement(React.Fragment, null, children);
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
  useQueryClient: () => ({
    invalidateQueries: jest.fn(),
  }),
}));

jest.mock('expo-clipboard', () => ({
  setStringAsync: jest.fn(async () => undefined),
}));

jest.mock('react-native-safe-area-context', () => {
  const React = require('react');
  return {
    SafeAreaView: ({ children }: { children: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children),
  };
});

jest.mock('@/src/api/tmdb', () => ({
  getImageUrl: (path: string | null) => (path ? `https://image.tmdb.org/t/p${path}` : null),
  TMDB_IMAGE_SIZES: {
    backdrop: { medium: 'w780', large: 'w1280', original: 'original' },
    poster: { medium: 'w342' },
  },
  tmdbApi: {
    getMovieDetails: jest.fn(),
    getMovieCredits: jest.fn(),
    getMovieVideos: jest.fn(),
    getMovieWatchProviders: jest.fn(),
    getMovieImages: jest.fn(),
    getMovieReviews: jest.fn(),
    getRecommendedMovies: jest.fn(),
  },
}));

jest.mock('@/src/components/detail/detailStyles', () => ({
  useDetailStyles: () => ({}),
}));

jest.mock('@/src/context/auth', () => ({
  useAuth: () => ({
    user: { uid: 'user-1' },
  }),
}));

jest.mock('@/src/context/RegionProvider', () => ({
  useRegion: () => ({ region: 'US' }),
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
  useLists: () => ({ data: [] }),
}));

jest.mock('@/src/hooks/useNotes', () => ({
  useCanCreateNote: () => jest.fn(async () => true),
  useMediaNote: () => ({ note: null, hasNote: false, isLoading: false }),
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
    preferences: {
      showOriginalTitles: false,
      blurPlotSpoilers: false,
      quickMarkAsWatched: false,
      autoAddToAlreadyWatched: false,
    },
  }),
}));

jest.mock('@/src/hooks/useRatings', () => ({
  useMediaRating: () => ({ userRating: 0, isLoading: false }),
}));

jest.mock('@/src/hooks/useReminders', () => ({
  useCanCreateReminder: () => mockCanCreateReminder,
  useMediaReminder: () => ({ reminder: null, hasReminder: false, isLoading: false }),
  useCreateReminder: () => ({ mutateAsync: jest.fn() }),
  useCancelReminder: () => ({ mutateAsync: jest.fn() }),
  useUpdateReminder: () => ({ mutateAsync: jest.fn() }),
}));

jest.mock('@/src/hooks/useTraktReviews', () => ({
  useTraktReviews: () => ({ reviews: [], isLoading: false, isError: false }),
}));

const mockAddWatch = jest.fn();
const mockDeleteWatch = jest.fn();
const mockToastShow = jest.fn();
let mockMarkAsWatchedModalProps: any = null;

jest.mock('@/src/hooks/useWatchedMovies', () => ({
  createWatchId: () => 'watch-1',
  useWatchedMovies: () => ({ count: 0, isLoading: false }),
  useAddWatch: () => ({ mutateAsync: mockAddWatch }),
  useClearWatches: () => ({ mutateAsync: jest.fn() }),
  useDeleteWatch: () => ({ mutateAsync: mockDeleteWatch }),
}));

jest.mock('@/src/services/CollectionTrackingService', () => ({
  collectionTrackingService: {
    addWatchedMovie: jest.fn(),
  },
}));

jest.mock('@/src/components/AddToListModal', () => {
  const React = require('react');
  const AddToListModal = React.forwardRef((_props: any, _ref: any) => null);
  AddToListModal.displayName = 'AddToListModal';
  return {
    __esModule: true,
    default: AddToListModal,
  };
});

jest.mock('@/src/components/MarkAsWatchedModal', () => (props: any) => {
  mockMarkAsWatchedModalProps = props;
  return null;
});
jest.mock('@/src/components/NotesModal', () => {
  const React = require('react');
  const NoteModal = React.forwardRef((_props: any, _ref: any) => null);
  NoteModal.displayName = 'NoteModal';
  return {
    __esModule: true,
    default: NoteModal,
  };
});
jest.mock('@/src/components/RatingModal', () => () => null);
jest.mock('@/src/components/ReminderModal', () => (props: any) => {
  mockReminderModalProps = props;
  return null;
});
jest.mock('@/src/hooks/useOpenShareCard', () => ({
  useOpenShareCard: () => jest.fn(),
}));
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

jest.mock('@/src/components/ui/MediaImage', () => ({
  MediaImage: () => null,
}));

jest.mock('@/src/components/ui/OpenWithButton', () => ({
  OpenWithButton: () => null,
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
    React.useImperativeHandle(ref, () => ({ show: mockToastShow }));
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

jest.mock('@/src/components/detail/CastSection', () => ({ CastSection: () => null }));
jest.mock('@/src/components/detail/CollectionSection', () => ({ CollectionSection: () => null }));
jest.mock('@/src/components/detail/DirectorsSection', () => ({ DirectorsSection: () => null }));
jest.mock('@/src/components/detail/ExternalRatingsSection', () => ({
  ExternalRatingsSection: () => null,
}));
jest.mock('@/src/components/detail/MarkAsWatchedButton', () => ({
  MarkAsWatchedButton: () => null,
}));
jest.mock('@/src/components/detail/MediaActionButtons', () => ({
  MediaActionButtons: (props: any) => {
    mockActionButtonsProps = props;
    return null;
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
jest.mock('@/src/components/detail/VideosSection', () => ({
  VideosSection: ({ onViewAll }: any) => {
    const { Pressable } = require('react-native');
    return onViewAll ? <Pressable testID="videos-see-all" onPress={onViewAll} /> : null;
  },
}));
jest.mock('@/src/components/detail/WatchProvidersSection', () => ({
  WatchProvidersSection: () => null,
}));

jest.mock('@/src/components/WatchHistoryActionsModal', () => {
  const React = require('react');
  const WatchHistoryActionsModal = React.forwardRef((_props: any, _ref: any) => null);
  WatchHistoryActionsModal.displayName = 'WatchHistoryActionsModal';
  return {
    WatchHistoryActionsModal,
  };
});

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

describe('MovieDetailScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockMovieLoading = false;

    mockUseQuery.mockImplementation(({ queryKey }: { queryKey: unknown[] }) => {
      const subKey = queryKey[2];

      if (queryKey[0] === 'movie' && queryKey.length === 2) {
        return {
          data: mockMovieLoading ? undefined : mockMovie,
          isLoading: mockMovieLoading,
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

      return { data: undefined, isLoading: false, isError: false, refetch: jest.fn() };
    });
  });

  it('does not throw when transitioning from loading to loaded state', () => {
    mockMovieLoading = true;

    const { getByTestId, getByText, rerender } = render(<MovieDetailScreen />);
    expect(getByTestId('detail-skeleton')).toBeTruthy();

    mockMovieLoading = false;

    expect(() => rerender(<MovieDetailScreen />)).not.toThrow();
    expect(getByText('Loaded Movie Overview')).toBeTruthy();
  });

  it('offers Undo after marking the movie watched, which deletes that watch', async () => {
    mockAddWatch.mockResolvedValue(undefined);
    mockDeleteWatch.mockResolvedValue(undefined);
    render(<MovieDetailScreen />);

    expect(mockMarkAsWatchedModalProps.successMessage).toBeNull();
    const watchedAt = new Date('2025-01-02T00:00:00Z');
    await act(async () => {
      await mockMarkAsWatchedModalProps.onMarkAsWatched(watchedAt);
    });

    expect(mockAddWatch).toHaveBeenCalledWith({ watchedAt, watchId: 'watch-1' });
    const [, options] = mockToastShow.mock.calls.at(-1);
    expect(options.action).toBeDefined();
    await act(async () => {
      options.action.onPress();
    });
    expect(mockDeleteWatch).toHaveBeenCalledWith('watch-1');
  });

  describe('reminder sheet', () => {
    afterEach(() => {
      mockMovie.release_date = '2024-01-01';
      mockIsAccountRequired.mockReturnValue(false);
      mockCanCreateReminder.mockResolvedValue(true);
    });

    it('opens for everyone, with the release as a calendar event', () => {
      mockMovie.release_date = '2099-05-01';
      mockIsAccountRequired.mockReturnValue(true);
      render(<MovieDetailScreen />);

      act(() => mockActionButtonsProps.onReminder());

      expect(mockReminderModalProps.visible).toBe(true);
      expect(mockIsAccountRequired).not.toHaveBeenCalled();
      expect(mockCanCreateReminder).not.toHaveBeenCalled();
      expect(mockReminderModalProps.calendarEvent).toEqual({
        title: 'Loaded Movie',
        date: '2099-05-01',
        notes: expect.any(String),
      });
    });

    it('asks a guest to sign in when a reminder is set, closing the sheet', async () => {
      mockMovie.release_date = '2099-05-01';
      mockIsAccountRequired.mockReturnValue(true);
      render(<MovieDetailScreen />);
      act(() => mockActionButtonsProps.onReminder());

      let allowed = true;
      await act(async () => {
        allowed = await mockReminderModalProps.onBeforeSet();
      });

      expect(allowed).toBe(false);
      expect(mockReminderModalProps.visible).toBe(false);
      expect(mockCanCreateReminder).not.toHaveBeenCalled();
    });

    it('checks the free reminder limit when a reminder is set', async () => {
      mockMovie.release_date = '2099-05-01';
      mockCanCreateReminder.mockResolvedValue(false);
      render(<MovieDetailScreen />);

      let allowed = true;
      await act(async () => {
        allowed = await mockReminderModalProps.onBeforeSet();
      });

      expect(allowed).toBe(false);
      expect(mockCanCreateReminder).toHaveBeenCalledWith({ mediaType: 'movie', mediaId: 10 });
    });
  });

  it('navigates to poster picker on poster press', () => {
    const { getByTestId } = render(<MovieDetailScreen />);

    fireEvent.press(getByTestId('movie-poster-touchable'));

    expect(mockPush).toHaveBeenCalledWith('/(tabs)/discover/movie/10/poster-picker');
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

    const { getByTestId, getByText } = render(<MovieDetailScreen />);

    expect(getByText('text')).toBeTruthy();
    fireEvent.press(getByTestId('photos-see-all'));

    expect(mockPush).toHaveBeenCalledWith(
      expect.stringMatching(/^\/\(tabs\)\/discover\/movie\/10\/photos\?title=/)
    );
  });

  it('opens all videos from See All on the Videos row', () => {
    const { getByTestId } = render(<MovieDetailScreen />);

    fireEvent.press(getByTestId('videos-see-all'));

    expect(mockPush).toHaveBeenCalledWith(
      expect.stringMatching(/^\/\(tabs\)\/discover\/movie\/10\/videos\?title=/)
    );
  });

  it('loads "More like this" and recommendations (once their row is reached) from the shared pages', () => {
    render(<MovieDetailScreen />);

    expect(mockUseMoreTitles).toHaveBeenCalledWith('similar', 'movie', 10);
    expect(mockUseMoreTitles).toHaveBeenCalledWith('recommendations', 'movie', 10, {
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
    const { getByTestId } = render(<MovieDetailScreen />);

    expect(getByTestId('similar-see-all').props.itemCount).toBe(10);
    fireEvent.press(getByTestId('similar-see-all'));
    fireEvent.press(getByTestId('recommendations-see-all'));

    expect(mockPush).toHaveBeenCalledWith(
      expect.stringMatching(/^\/\(tabs\)\/discover\/movie\/10\/similar\?title=/)
    );
    expect(mockPush).toHaveBeenCalledWith(
      expect.stringMatching(/^\/\(tabs\)\/discover\/movie\/10\/recommendations\?title=/)
    );
  });
});
