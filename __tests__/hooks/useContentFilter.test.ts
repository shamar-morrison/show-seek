// Saved Premium settings apply (the user has Premium) unless a test says otherwise.
let mockPremiumSettingsActive = true;
jest.mock('@/src/hooks/usePremiumSettingsActive', () => ({
  usePremiumSettingsActive: () => mockPremiumSettingsActive,
}));

import {
  useContentFilter,
  useContentFilterWithDiagnostics,
} from '@/src/hooks/useContentFilter';
import { renderHook } from '@testing-library/react-native';

// Mock dependencies
const mockUseAuth = jest.fn();
const mockUsePreferences = jest.fn();
const mockUseLists = jest.fn();

jest.mock('@/src/context/auth', () => ({
  useAuth: () => mockUseAuth(),
}));

jest.mock('@/src/hooks/usePreferences', () => ({
  usePreferences: () => mockUsePreferences(),
}));

jest.mock('@/src/hooks/useLists', () => ({
  useLists: (...args: any[]) => mockUseLists(...args),
}));

let mockNotInterestedKeys: ReadonlySet<string> = new Set();
jest.mock('@/src/hooks/useNotInterested', () => ({
  useNotInterested: () => ({ hiddenKeys: mockNotInterestedKeys }),
}));

// Mock isReleased with actual implementation for predictable tests
jest.mock('@/src/utils/dateUtils', () => ({
  isReleased: (date: string | null | undefined) => {
    if (!date) return true; // fail-open
    // Use a fixed "today" for deterministic tests: 2025-06-15
    return date <= '2025-06-15';
  },
}));

describe('useContentFilter', () => {
  const mockMovies = [
    { id: 1, title: 'Released Movie', release_date: '2025-01-15' },
    { id: 2, title: 'Upcoming Movie', release_date: '2025-12-25' },
    { id: 3, title: 'No Date Movie' },
    { id: 4, title: 'Another Released', release_date: '2024-05-01' },
  ];

  const mockTVShows = [
    { id: 10, name: 'Released Show', first_air_date: '2025-03-01' },
    { id: 11, name: 'Upcoming Show', first_air_date: '2026-01-01' },
    { id: 12, name: 'No Date Show' },
  ];

  const mockWatchedList = {
    id: 'already-watched',
    items: { 'movie-1': { addedAt: 123 }, 'movie-4': { addedAt: 456 } },
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockUseAuth.mockReturnValue({ user: { uid: 'test-user' } });
    mockUsePreferences.mockReturnValue({ preferences: {} });
    mockUseLists.mockReturnValue({ data: [mockWatchedList] });
    mockNotInterestedKeys = new Set();
    mockPremiumSettingsActive = true;
  });

  describe('when user is not authenticated', () => {
    it('returns all items without filtering', () => {
      mockUseAuth.mockReturnValue({ user: null });
      mockUsePreferences.mockReturnValue({
        preferences: { hideUnreleasedContent: true, hideWatchedContent: true },
      });

      const { result } = renderHook(() => useContentFilter(mockMovies));

      expect(result.current).toEqual(mockMovies);
      expect(result.current).toHaveLength(4);
      expect(mockUseLists).toHaveBeenCalledWith({ enabled: false });
    });
  });

  describe('when no preferences are enabled', () => {
    it('returns all items', () => {
      mockUsePreferences.mockReturnValue({
        preferences: { hideUnreleasedContent: false, hideWatchedContent: false },
      });

      const { result } = renderHook(() => useContentFilter(mockMovies));

      expect(result.current).toEqual(mockMovies);
    });

    it('disables list subscription when hideWatchedContent is false', () => {
      mockUsePreferences.mockReturnValue({
        preferences: { hideUnreleasedContent: false, hideWatchedContent: false },
      });

      renderHook(() => useContentFilter(mockMovies));

      expect(mockUseLists).toHaveBeenCalledWith({ enabled: false });
    });
  });

  describe('hideUnreleasedContent', () => {
    beforeEach(() => {
      mockUsePreferences.mockReturnValue({
        preferences: { hideUnreleasedContent: true, hideWatchedContent: false },
      });
    });

    it('filters unreleased movies by release_date', () => {
      const { result } = renderHook(() => useContentFilter(mockMovies));

      expect(result.current).toHaveLength(3);
      expect(result.current.map((m) => m.id)).toEqual([1, 3, 4]);
      expect(result.current.find((m) => m.id === 2)).toBeUndefined();
    });

    it('filters unreleased TV shows by first_air_date', () => {
      const { result } = renderHook(() => useContentFilter(mockTVShows));

      expect(result.current).toHaveLength(2);
      expect(result.current.map((s) => s.id)).toEqual([10, 12]);
      expect(result.current.find((s) => s.id === 11)).toBeUndefined();
    });

    it('keeps items with no date (fail-open behavior)', () => {
      const { result } = renderHook(() => useContentFilter(mockMovies));

      const noDateItem = result.current.find((m) => m.id === 3);
      expect(noDateItem).toBeDefined();
      expect(noDateItem?.title).toBe('No Date Movie');
    });

    it('reports diagnostics when unreleased filtering removes all items', () => {
      const futureOnlyShows = [{ id: 11, name: 'Upcoming Show', first_air_date: '2026-01-01' }];

      const { result } = renderHook(() => useContentFilterWithDiagnostics(futureOnlyShows));

      expect(result.current.filteredItems).toEqual([]);
      expect(result.current.diagnostics).toEqual({
        allItemsRemovedByPreferences: true,
        removedByPreferences: true,
        removedByUnreleasedContent: true,
        removedByWatchedContent: false,
        removedByTalkShowsAndAwards: false,
        removedByNotInterested: false,
      });
    });
  });

  describe('hideWatchedContent', () => {
    beforeEach(() => {
      mockUsePreferences.mockReturnValue({
        preferences: { hideUnreleasedContent: false, hideWatchedContent: true },
      });
    });

    it('stops hiding watched titles when Premium ends', () => {
      mockPremiumSettingsActive = false;

      const { result } = renderHook(() => useContentFilter(mockMovies));

      expect(result.current).toEqual(mockMovies);
      expect(mockUseLists).toHaveBeenCalledWith({ enabled: false });
    });

    it('still honours alwaysHideWatched after Premium ends', () => {
      mockPremiumSettingsActive = false;

      const { result } = renderHook(() =>
        useContentFilter(mockMovies, { alwaysHideWatched: true })
      );

      expect(result.current.map((m) => m.id)).toEqual([2, 3]);
    });

    it('enables list subscription when hideWatchedContent is true', () => {
      renderHook(() => useContentFilter(mockMovies));
      expect(mockUseLists).toHaveBeenCalledWith({ enabled: true });
    });

    it('filters watched movies', () => {
      const { result } = renderHook(() => useContentFilter(mockMovies));

      expect(result.current).toHaveLength(2);
      expect(result.current.map((m) => m.id)).toEqual([2, 3]);
    });

    it('filters watched TV shows with normalized keys', () => {
      mockUseLists.mockReturnValue({
        data: [{ id: 'already-watched', items: { 'tv-10': { addedAt: 123 } } }],
      });

      const { result } = renderHook(() => useContentFilter(mockTVShows));

      expect(result.current).toHaveLength(2);
      expect(result.current.map((show) => show.id)).toEqual([11, 12]);
    });

    it('filters only the matching media type when movie and tv share the same id', () => {
      mockUseLists.mockReturnValue({
        data: [{ id: 'already-watched', items: { 'tv-42': { addedAt: 123 } } }],
      });

      const mixedItems = [
        { id: 42, title: 'Shared Movie', release_date: '2025-01-15' },
        { id: 42, name: 'Shared Show', first_air_date: '2025-03-01' },
      ];

      const { result } = renderHook(() => useContentFilter(mixedItems));

      expect(result.current).toEqual([{ id: 42, title: 'Shared Movie', release_date: '2025-01-15' }]);
    });

    it('still supports legacy numeric keys', () => {
      mockUseLists.mockReturnValue({
        data: [{ id: 'already-watched', items: { 1: { addedAt: 123 }, 4: { addedAt: 456 } } }],
      });

      const { result } = renderHook(() => useContentFilter(mockMovies));

      expect(result.current).toHaveLength(2);
      expect(result.current.map((m) => m.id)).toEqual([2, 3]);
    });

    it('returns all items when watched list is empty', () => {
      mockUseLists.mockReturnValue({ data: [{ id: 'already-watched', items: {} }] });

      const { result } = renderHook(() => useContentFilter(mockMovies));

      expect(result.current).toEqual(mockMovies);
    });

    it('reports diagnostics when watched filtering removes all items', () => {
      mockUseLists.mockReturnValue({
        data: [
          {
            id: 'already-watched',
            items: {
              'movie-1': { addedAt: 123 },
              'movie-4': { addedAt: 456 },
            },
          },
        ],
      });

      const watchedOnlyMovies = [
        { id: 1, title: 'Released Movie', release_date: '2025-01-15' },
        { id: 4, title: 'Another Released', release_date: '2024-05-01' },
      ];

      const { result } = renderHook(() => useContentFilterWithDiagnostics(watchedOnlyMovies));

      expect(result.current.filteredItems).toEqual([]);
      expect(result.current.diagnostics).toEqual({
        allItemsRemovedByPreferences: true,
        removedByPreferences: true,
        removedByUnreleasedContent: false,
        removedByWatchedContent: true,
        removedByTalkShowsAndAwards: false,
        removedByNotInterested: false,
      });
    });
  });

  describe('alwaysHideWatched option', () => {
    beforeEach(() => {
      mockUsePreferences.mockReturnValue({
        preferences: { hideUnreleasedContent: false, hideWatchedContent: false },
      });
    });

    it('filters watched movies even when the hideWatchedContent preference is off', () => {
      const { result } = renderHook(() =>
        useContentFilter(mockMovies, { alwaysHideWatched: true })
      );

      expect(result.current).toHaveLength(2);
      expect(result.current.map((m) => m.id)).toEqual([2, 3]);
    });

    it('filters watched TV shows even when the hideWatchedContent preference is off', () => {
      mockUseLists.mockReturnValue({
        data: [{ id: 'already-watched', items: { 'tv-10': { addedAt: 123 } } }],
      });

      const { result } = renderHook(() =>
        useContentFilter(mockTVShows, { alwaysHideWatched: true })
      );

      expect(result.current).toHaveLength(2);
      expect(result.current.map((show) => show.id)).toEqual([11, 12]);
    });

    it('enables the list subscription even when the preference is off', () => {
      renderHook(() => useContentFilter(mockMovies, { alwaysHideWatched: true }));

      expect(mockUseLists).toHaveBeenCalledWith({ enabled: true });
    });

    it('does not filter watched items when the option is omitted', () => {
      const { result } = renderHook(() => useContentFilter(mockMovies));

      expect(result.current).toEqual(mockMovies);
      expect(mockUseLists).toHaveBeenCalledWith({ enabled: false });
    });
  });

  describe('both preferences enabled', () => {
    it('applies both filters (watched AND unreleased)', () => {
      mockUsePreferences.mockReturnValue({
        preferences: { hideUnreleasedContent: true, hideWatchedContent: true },
      });

      const { result } = renderHook(() => useContentFilter(mockMovies));

      // Movies: 1 (watched, released), 2 (upcoming), 3 (no date), 4 (watched, released)
      // After hideWatched: 2, 3
      // After hideUnreleased: 3 (2 is upcoming, 3 has no date so kept)
      expect(result.current).toHaveLength(1);
      expect(result.current[0].id).toBe(3);
    });
  });

  describe('hideTalkShowsAndAwards', () => {
    const talkShow = { id: 100, name: 'The Tonight Show Starring Jimmy Fallon', genre_ids: [10767] };
    const awardsShow = { id: 101, name: 'The 96th Academy Awards', genre_ids: [10764] };
    const scriptedShow = { id: 102, name: 'Breaking Bad', genre_ids: [18] };

    beforeEach(() => {
      mockUsePreferences.mockReturnValue({
        preferences: {
          hideUnreleasedContent: false,
          hideWatchedContent: false,
          hideTalkShowsAndAwards: true,
        },
      });
    });

    it('removes talk and awards shows while keeping scripted shows', () => {
      const { result } = renderHook(() =>
        useContentFilter([talkShow, awardsShow, scriptedShow])
      );

      expect(result.current).toEqual([scriptedShow]);
    });

    it('keeps everything when the preference is off', () => {
      mockUsePreferences.mockReturnValue({
        preferences: {
          hideUnreleasedContent: false,
          hideWatchedContent: false,
          hideTalkShowsAndAwards: false,
        },
      });

      const items = [talkShow, awardsShow, scriptedShow];
      const { result } = renderHook(() => useContentFilter(items));

      expect(result.current).toBe(items);
    });

    it('still filters for logged-out users (no auth, no lists needed)', () => {
      mockUseAuth.mockReturnValue({ user: null });

      const { result } = renderHook(() =>
        useContentFilterWithDiagnostics([talkShow, scriptedShow])
      );

      expect(result.current.filteredItems).toEqual([scriptedShow]);
      expect(result.current.diagnostics.removedByTalkShowsAndAwards).toBe(true);
      expect(result.current.diagnostics.removedByPreferences).toBe(true);
      expect(mockUseLists).toHaveBeenCalledWith({ enabled: false });
    });

    it('reports diagnostics when talk filtering removes all items', () => {
      const { result } = renderHook(() => useContentFilterWithDiagnostics([talkShow]));

      expect(result.current.filteredItems).toEqual([]);
      expect(result.current.diagnostics).toEqual({
        allItemsRemovedByPreferences: true,
        removedByPreferences: true,
        removedByUnreleasedContent: false,
        removedByWatchedContent: false,
        removedByTalkShowsAndAwards: true,
        removedByNotInterested: false,
      });
    });

    it('never removes movies, even award-titled ones', () => {
      const movies = [
        { id: 200, title: 'Oscar', release_date: '1991-04-26' },
        { id: 201, title: 'Released Movie', release_date: '2025-01-15' },
      ];

      const { result } = renderHook(() => useContentFilter(movies));

      expect(result.current).toEqual(movies);
    });
  });

  describe('Not interested', () => {
    beforeEach(() => {
      mockUsePreferences.mockReturnValue({ preferences: {} });
    });

    it('removes hidden titles by type, with no preference needed', () => {
      mockNotInterestedKeys = new Set(['movie-1', 'tv-10']);

      const { result } = renderHook(() =>
        useContentFilterWithDiagnostics([...mockMovies, ...mockTVShows])
      );

      expect(result.current.filteredItems.map((item) => item.id)).toEqual([2, 3, 4, 11, 12]);
      expect(result.current.diagnostics.removedByNotInterested).toBe(true);
      expect(result.current.diagnostics.removedByPreferences).toBe(true);
    });

    it('keeps a show that shares its id with a hidden movie', () => {
      mockNotInterestedKeys = new Set(['movie-10']);

      const { result } = renderHook(() => useContentFilter(mockTVShows));

      expect(result.current).toEqual(mockTVShows);
    });

    it('uses media_type when results mix movies and shows', () => {
      mockNotInterestedKeys = new Set(['tv-5']);
      const mixed = [
        { id: 5, media_type: 'movie' as const, title: 'Movie Five' },
        { id: 5, media_type: 'tv' as const, name: 'Show Five' },
      ];

      const { result } = renderHook(() => useContentFilter(mixed));

      expect(result.current).toEqual([mixed[0]]);
    });

    it('keeps hidden titles when includeNotInterested is set (Search)', () => {
      mockNotInterestedKeys = new Set(['movie-1']);

      const { result } = renderHook(() =>
        useContentFilterWithDiagnostics(mockMovies, { includeNotInterested: true })
      );

      expect(result.current.filteredItems).toEqual(mockMovies);
      expect(result.current.diagnostics.removedByNotInterested).toBe(false);
    });

    it('reports when hidden titles empty the whole list', () => {
      mockNotInterestedKeys = new Set(['movie-1', 'movie-4']);
      const watched = mockMovies.filter((movie) => movie.id === 1 || movie.id === 4);

      const { result } = renderHook(() => useContentFilterWithDiagnostics(watched));

      expect(result.current.filteredItems).toEqual([]);
      expect(result.current.diagnostics.allItemsRemovedByPreferences).toBe(true);
    });

    it('does not filter for a signed-out user', () => {
      mockUseAuth.mockReturnValue({ user: null });
      mockNotInterestedKeys = new Set(['movie-1']);

      const { result } = renderHook(() => useContentFilter(mockMovies));

      expect(result.current).toEqual(mockMovies);
    });
  });

  describe('edge cases', () => {
    it('returns empty array when items is undefined', () => {
      const { result } = renderHook(() => useContentFilter(undefined));

      expect(result.current).toEqual([]);
    });

    it('returns empty array when items is empty', () => {
      const { result } = renderHook(() => useContentFilter([]));

      expect(result.current).toEqual([]);
    });

    it('handles null preferences gracefully', () => {
      mockUsePreferences.mockReturnValue({ preferences: null });

      const { result } = renderHook(() => useContentFilter(mockMovies));

      expect(result.current).toEqual(mockMovies);
    });

    it('leaves diagnostics clear when no filtering is applied', () => {
      mockUsePreferences.mockReturnValue({
        preferences: { hideUnreleasedContent: false, hideWatchedContent: false },
      });

      const { result } = renderHook(() => useContentFilterWithDiagnostics(mockMovies));

      expect(result.current.filteredItems).toEqual(mockMovies);
      expect(result.current.diagnostics).toEqual({
        allItemsRemovedByPreferences: false,
        removedByPreferences: false,
        removedByUnreleasedContent: false,
        removedByWatchedContent: false,
        removedByTalkShowsAndAwards: false,
        removedByNotInterested: false,
      });
    });
  });
});
