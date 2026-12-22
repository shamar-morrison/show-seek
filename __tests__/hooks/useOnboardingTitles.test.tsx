import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react-native';
import React from 'react';

const mockDiscoverMovies = jest.fn();
const mockDiscoverTV = jest.fn();
const mockTrendingTV = jest.fn();

jest.mock('@/src/api/tmdb', () => ({
  tmdbApi: {
    discoverMovies: (...args: unknown[]) => mockDiscoverMovies(...args),
    discoverTV: (...args: unknown[]) => mockDiscoverTV(...args),
    getTrendingTV: (...args: unknown[]) => mockTrendingTV(...args),
  },
}));
jest.mock('@/src/context/RegionProvider', () => ({ useRegion: () => ({ region: 'CA' }) }));

import { useOnboardingMovies, useOnboardingShows } from '@/src/hooks/useOnboardingTitles';

const titles = (from: number, count: number) => ({
  results: Array.from({ length: count }, (_, index) => ({
    id: from + index,
    name: `Show ${from + index}`,
    genre_ids: [18],
  })),
});

const renderTitles = <T,>(useTitles: () => T) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return renderHook(useTitles, {
    wrapper: ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
};

describe('useOnboardingTitles', () => {
  beforeEach(() => jest.clearAllMocks());

  it('asks for movies on the picked services in the picked region', async () => {
    mockDiscoverMovies.mockImplementation(async ({ year }) => titles(year * 100, 10));
    const { result } = renderTitles(() =>
      useOnboardingMovies({ genreIds: [18], providerIds: [8, 337] })
    );

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.movies).toHaveLength(20);
    // Enough to choose from, so nothing else is loaded.
    expect(mockDiscoverMovies).toHaveBeenCalledTimes(2);
    expect(mockDiscoverMovies).toHaveBeenCalledWith(
      expect.objectContaining({ genre: '18', withWatchProviders: '8|337', watchRegion: 'CA' })
    );
  });

  it('puts popular titles after the few found on a small service', async () => {
    mockDiscoverMovies.mockImplementation(async ({ withWatchProviders, year }) =>
      withWatchProviders ? titles(year, 1) : titles(year * 100, 10)
    );
    const { result } = renderTitles(() => useOnboardingMovies({ providerIds: [8] }));

    await waitFor(() => expect(result.current.movies).toHaveLength(22));
    const year = new Date().getFullYear();
    expect(result.current.movies.slice(0, 2).map(({ id }) => id)).toEqual([year, year - 1]);
  });

  it('works as before without picked services', async () => {
    mockTrendingTV.mockResolvedValue(titles(1, 3));
    const { result } = renderTitles(() => useOnboardingShows({ providerIds: [] }));

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.shows).toHaveLength(3);
    expect(mockTrendingTV).toHaveBeenCalledTimes(2);
    expect(mockDiscoverTV).not.toHaveBeenCalled();
  });

  it('falls back to popular shows when the service filter fails', async () => {
    mockDiscoverTV.mockRejectedValue(new Error('filter failed'));
    mockTrendingTV.mockImplementation(async (_window, page) => titles(page * 100, 10));
    const { result } = renderTitles(() => useOnboardingShows({ providerIds: [8] }));

    await waitFor(() => expect(result.current.shows).toHaveLength(20));
    expect(result.current.error).toBeNull();
  });

  it('reports an error when nothing at all loads', async () => {
    mockDiscoverTV.mockRejectedValue(new Error('offline'));
    mockTrendingTV.mockRejectedValue(new Error('offline'));
    const { result } = renderTitles(() => useOnboardingShows({ providerIds: [8] }));

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.error).toBeTruthy();
    expect(result.current.shows).toHaveLength(0);
    expect(mockTrendingTV).toHaveBeenCalledTimes(2);
  });
});
