import { tmdbApi, type Movie, type TVShow } from '@/src/api/tmdb';
import { EXCLUDED_TV_GENRE_IDS } from '@/src/constants/genres';
import { useRegion } from '@/src/context/RegionProvider';
import { isTalkOrAwardsShow } from '@/src/utils/nonScriptedFilter';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

/**
 * The movies and shows offered in onboarding, from the genres and streaming services picked in
 * earlier steps. Titles on those services come first. When they are too few to choose from (a
 * small service, a narrow genre) or can't be loaded, popular titles without the service filter
 * follow them.
 */

/** Five rows of three. Fewer than this on the chosen services gets topped up. */
export const MIN_ONBOARDING_TITLES = 15;

interface TitleFilters {
  genreIds?: number[];
  providerIds?: number[];
}

// TMDB reads "|" as "any of these".
const anyOf = (ids?: number[]): string | undefined =>
  ids && ids.length > 0 ? ids.join('|') : undefined;

const uniqueById = <T extends { id: number }>(items: T[]): T[] => {
  const seen = new Set<number>();
  return items.filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
};

const interleave = <T>(first: T[] = [], second: T[] = []): T[] => {
  const merged: T[] = [];
  for (let i = 0; i < Math.max(first.length, second.length); i++) {
    if (i < first.length) merged.push(first[i]);
    if (i < second.length) merged.push(second[i]);
  }
  return merged;
};

const useMoviesOfYear = (
  year: number,
  genre: string | undefined,
  providers: string | undefined,
  enabled: boolean
) => {
  const { region } = useRegion();
  return useQuery({
    queryKey: [
      'onboarding',
      'discoverMovies',
      year,
      genre,
      ...(providers ? [providers, region] : []),
    ],
    queryFn: () =>
      tmdbApi.discoverMovies({
        year,
        sortBy: 'popularity.desc',
        genre,
        ...(providers ? { withWatchProviders: providers, watchRegion: region } : {}),
      }),
    staleTime: 1000 * 60 * 30,
    enabled,
  });
};

export function useOnboardingMovies({ genreIds, providerIds }: TitleFilters) {
  const genre = anyOf(genreIds);
  const providers = anyOf(providerIds);
  const currentYear = new Date().getFullYear();

  const thisYear = useMoviesOfYear(currentYear, genre, providers, true);
  const lastYear = useMoviesOfYear(currentYear - 1, genre, providers, true);
  const isPrimaryLoading = thisYear.isLoading || lastYear.isLoading;
  const primary = useMemo(
    () => uniqueById(interleave<Movie>(thisYear.data?.results, lastYear.data?.results)),
    [lastYear.data, thisYear.data]
  );

  const needsMore = !!providers && !isPrimaryLoading && primary.length < MIN_ONBOARDING_TITLES;
  const moreThisYear = useMoviesOfYear(currentYear, genre, undefined, needsMore);
  const moreLastYear = useMoviesOfYear(currentYear - 1, genre, undefined, needsMore);

  const movies = useMemo(
    () =>
      needsMore
        ? uniqueById([
            ...primary,
            ...interleave<Movie>(moreThisYear.data?.results, moreLastYear.data?.results),
          ])
        : primary,
    [moreLastYear.data, moreThisYear.data, needsMore, primary]
  );

  return {
    movies,
    isLoading:
      isPrimaryLoading || (needsMore && (moreThisYear.isLoading || moreLastYear.isLoading)),
  };
}

const useShowsPage = (
  page: number,
  genre: string | undefined,
  providers: string | undefined,
  enabled: boolean
) => {
  const { region } = useRegion();
  const isDiscover = !!genre || !!providers;
  return useQuery({
    queryKey: [
      'onboarding',
      isDiscover ? 'discoverTV' : 'trendingTV',
      page,
      ...(isDiscover ? [genre] : []),
      ...(providers ? [providers, region] : []),
    ],
    queryFn: () =>
      isDiscover
        ? tmdbApi.discoverTV({
            page,
            sortBy: 'popularity.desc',
            genre,
            ...(providers ? { withWatchProviders: providers, watchRegion: region } : {}),
          })
        : tmdbApi.getTrendingTV('week', page),
    staleTime: 1000 * 60 * 30,
    enabled,
  });
};

// Leaves out reality, talk and awards shows. There is no saved preference to follow yet, so
// this always applies, with the same rule as the browse filter.
const isScripted = (show: TVShow): boolean =>
  !isTalkOrAwardsShow(show) &&
  !show.genre_ids.some((genreId) => EXCLUDED_TV_GENRE_IDS.includes(genreId));

export function useOnboardingShows({ genreIds, providerIds }: TitleFilters) {
  const genre = anyOf(genreIds);
  const providers = anyOf(providerIds);

  const page1 = useShowsPage(1, genre, providers, true);
  const page2 = useShowsPage(2, genre, providers, true);
  const isPrimaryLoading = page1.isLoading || page2.isLoading;
  const primary = useMemo(
    () =>
      uniqueById([...(page1.data?.results ?? []), ...(page2.data?.results ?? [])]).filter(
        isScripted
      ),
    [page1.data, page2.data]
  );

  const needsMore = !!providers && !isPrimaryLoading && primary.length < MIN_ONBOARDING_TITLES;
  const more1 = useShowsPage(1, genre, undefined, needsMore);
  const more2 = useShowsPage(2, genre, undefined, needsMore);

  const shows = useMemo(
    () =>
      needsMore
        ? uniqueById([
            ...primary,
            ...[...(more1.data?.results ?? []), ...(more2.data?.results ?? [])].filter(isScripted),
          ])
        : primary,
    [more1.data, more2.data, needsMore, primary]
  );

  // A failed service filter is covered by the popular titles, so it only counts as an error
  // when those fail too and there is nothing to show.
  const firstError = page1.error ?? page2.error ?? more1.error ?? more2.error;
  const error = providers && shows.length > 0 ? null : firstError;

  const refetch = () => {
    [page1, page2, more1, more2].forEach((query) => {
      if (query.error) {
        void query.refetch();
      }
    });
  };

  return {
    shows,
    isLoading: isPrimaryLoading || (needsMore && (more1.isLoading || more2.isLoading)),
    error,
    refetch,
  };
}
