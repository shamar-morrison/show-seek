import { useForYouRecommendations } from '@/src/hooks/useForYouRecommendations';
import { renderHook } from '@testing-library/react-native';

let mockNotInterestedKeys: ReadonlySet<string> = new Set();

jest.mock('@/src/context/auth', () => ({
  useAuth: () => ({ user: { uid: 'user-1', isAnonymous: false } }),
}));

// No ratings, so For You falls back to this week's trending movies and shows.
jest.mock('@/src/hooks/useRatings', () => ({
  useRatings: () => ({ data: [], isLoading: false }),
}));

jest.mock('@/src/hooks/useLists', () => ({
  useLists: () => ({ data: [], isLoading: false }),
}));

jest.mock('@/src/hooks/usePreferences', () => ({
  usePreferences: () => ({ preferences: { hideTalkShowsAndAwards: false } }),
}));

jest.mock('@/src/hooks/useNotInterested', () => ({
  useNotInterested: () => ({ hiddenKeys: mockNotInterestedKeys }),
}));

jest.mock('@tanstack/react-query', () => ({
  useQueries: () => [],
  useQuery: ({ queryKey }: { queryKey: unknown[] }) => {
    if (queryKey[0] === 'trending' && queryKey[1] === 'movies') {
      return {
        data: {
          results: [
            { id: 1, title: 'Kept' },
            { id: 2, title: 'Hidden' },
          ],
        },
        isLoading: false,
      };
    }
    if (queryKey[0] === 'trending' && queryKey[1] === 'tv') {
      return {
        data: { results: [{ id: 2, name: 'Same id as the hidden movie' }] },
        isLoading: false,
      };
    }
    return { data: undefined, isLoading: false };
  },
}));

describe('useForYouRecommendations and Not interested', () => {
  beforeEach(() => {
    mockNotInterestedKeys = new Set();
  });

  it('leaves hidden titles out of the trending fallback, matching by type', () => {
    mockNotInterestedKeys = new Set(['movie-2']);

    const { result } = renderHook(() => useForYouRecommendations());

    expect(result.current.trendingMovies.map((movie) => movie.id)).toEqual([1]);
    expect(result.current.trendingTV.map((show) => show.id)).toEqual([2]);
  });

  it('shows everything when nothing is hidden', () => {
    const { result } = renderHook(() => useForYouRecommendations());

    expect(result.current.trendingMovies.map((movie) => movie.id)).toEqual([1, 2]);
  });
});
