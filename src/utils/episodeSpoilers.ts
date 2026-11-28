import type { TFunction } from 'i18next';

/**
 * Spoiler protection hides the title, still and summary of every episode the user hasn't
 * marked watched. These helpers hold the rules so every screen agrees.
 */

/** How strongly a hidden episode's still is blurred: enough that faces and text are unreadable. */
export const SPOILER_IMAGE_BLUR_RADIUS = 40;

/** The key episode tracking stores watched episodes under (`2_5` for S2E5). */
export const buildEpisodeSpoilerKey = (seasonNumber: number, episodeNumber: number) =>
  `${seasonNumber}_${episodeNumber}`;

type WatchedEpisodes = Record<string, unknown> | null | undefined;

/**
 * True when an episode's details should be hidden. Watched data that hasn't loaded yet counts as
 * nothing watched, so details never flash in and then vanish.
 */
export const isEpisodeSpoiler = (
  enabled: boolean,
  watchedEpisodes: WatchedEpisodes,
  seasonNumber: number,
  episodeNumber: number
): boolean => enabled && !watchedEpisodes?.[buildEpisodeSpoilerKey(seasonNumber, episodeNumber)];

/**
 * A season's summary usually spoils the season before it, so it stays hidden until every episode
 * that has aired is watched. A season with nothing aired yet stays hidden.
 */
export const isSeasonSummarySpoiler = (
  enabled: boolean,
  watchedEpisodes: WatchedEpisodes,
  seasonNumber: number,
  airedEpisodeNumbers: readonly number[]
): boolean => {
  if (!enabled) return false;
  if (airedEpisodeNumbers.length === 0) return true;
  return airedEpisodeNumbers.some(
    (episodeNumber) => !watchedEpisodes?.[buildEpisodeSpoilerKey(seasonNumber, episodeNumber)]
  );
};

/** "Episode 5" in place of a hidden title; the real name otherwise (or "Episode 5" if it has none). */
export const getSpoilerSafeEpisodeTitle = (
  name: string | null | undefined,
  episodeNumber: number,
  hidden: boolean,
  t: TFunction
): string => {
  if (hidden || !name) {
    return t('media.episodeNumber', { number: episodeNumber });
  }
  return name;
};
