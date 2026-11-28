import { useShowEpisodeTracking } from '@/src/hooks/useEpisodeTracking';
import { usePreferences } from '@/src/hooks/usePreferences';
import {
  buildEpisodeSpoilerKey,
  isEpisodeSpoiler,
  isSeasonSummarySpoiler,
} from '@/src/utils/episodeSpoilers';
import { useCallback, useState } from 'react';

/**
 * Whether Spoiler protection is on. It's stored as `blurPlotSpoilers`, the setting's name from
 * when it only covered plots. Like other Premium settings, a saved value keeps working; Premium
 * only locks turning it on.
 */
export const useSpoilerProtection = () => {
  const { preferences } = usePreferences();
  return { enabled: !!preferences?.blurPlotSpoilers };
};

/**
 * Spoiler checks for one show's episodes, from the tracking data the show's screens already load,
 * so they cost no extra reads.
 */
export const useEpisodeSpoilers = (tvId: number) => {
  const { enabled } = useSpoilerProtection();
  const { data: tracking } = useShowEpisodeTracking(tvId);
  const watchedEpisodes = tracking?.episodes;

  const isEpisodeHidden = useCallback(
    (seasonNumber: number, episodeNumber: number) =>
      isEpisodeSpoiler(enabled, watchedEpisodes, seasonNumber, episodeNumber),
    [enabled, watchedEpisodes]
  );

  const isSeasonSummaryHidden = useCallback(
    (seasonNumber: number, airedEpisodeNumbers: readonly number[]) =>
      isSeasonSummarySpoiler(enabled, watchedEpisodes, seasonNumber, airedEpisodeNumbers),
    [enabled, watchedEpisodes]
  );

  return { enabled, isEpisodeHidden, isSeasonSummaryHidden };
};

const EMPTY_REVEALED: ReadonlySet<string> = new Set();

/**
 * What the user tapped to reveal on this screen. It lives as long as the screen does, so leaving
 * and coming back hides everything again.
 */
export const useSpoilerReveal = () => {
  const [revealed, setRevealed] = useState<ReadonlySet<string>>(EMPTY_REVEALED);

  const isRevealed = useCallback((key: string) => revealed.has(key), [revealed]);

  const reveal = useCallback((key: string) => {
    setRevealed((current) => {
      if (current.has(key)) return current;
      const next = new Set(current);
      next.add(key);
      return next;
    });
  }, []);

  return { isRevealed, reveal };
};

export { buildEpisodeSpoilerKey };
