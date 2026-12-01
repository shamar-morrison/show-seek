import type { RewatchSession } from '@/functions/src/shared/rewatchSession';

/**
 * Episode Tracking Types
 *
 * Type definitions for TV show season and episode tracking functionality.
 * Used for storing and managing user's watched episode progress in Firestore.
 */

/**
 * Represents a single watched episode record
 */
export interface WatchedEpisode {
  /** TMDB episode ID */
  episodeId: number;
  /** TMDB TV show ID */
  tvShowId: number;
  /** Season number (1-based) */
  seasonNumber: number;
  /** Episode number within the season (1-based) */
  episodeNumber: number;
  /** Timestamp when the episode was marked as watched */
  watchedAt: number;
  /** Episode name/title */
  episodeName: string;
  /** Original air date of the episode (ISO string) */
  episodeAirDate: string | null;
  /** Runtime in minutes, stamped at write time from TMDB (optional for legacy docs) */
  runtimeMinutes?: number;
}

/**
 * Metadata for a TV show's episode tracking
 */
export interface EpisodeTrackingMetadata {
  /** TV show name */
  tvShowName: string;
  /** Path to show poster image */
  posterPath: string | null;
  /** Timestamp of last update to tracking data */
  lastUpdated: number;
  /** Whether the show is hidden from the Watch Progress page (absent = visible) */
  hiddenFromProgress?: boolean;
  /**
   * Whether any episode was rewatched, so the show's rewatch document is worth reading. Stays
   * set after the last rewatch is removed. See src/types/episodeRewatches.ts.
   */
  hasRewatches?: boolean;
  /**
   * The show (or one season) being rewatched, followed by Watch Progress until every aired
   * episode in it is rewatched. See docs/season-rewatch-plan.md.
   */
  rewatchSession?: RewatchSession;
}

/**
 * Complete episode tracking document structure for a TV show
 * Stored at: users/{userId}/episode_tracking/{tvShowId}
 */
export interface TVShowEpisodeTracking {
  /** Map of watched episodes, keyed by "{seasonNumber}_{episodeNumber}" */
  episodes: Record<string, WatchedEpisode>;
  /** Show metadata for display purposes */
  metadata: EpisodeTrackingMetadata;
}

/**
 * Progress data for a single season
 */
export interface SeasonProgress {
  /** Season number */
  seasonNumber: number;
  /** Number of watched episodes used for progress */
  watchedCount: number;
  /** Total number of episodes in season */
  totalCount: number;
  /** Total number of aired episodes (excludes unaired/future episodes) */
  totalAiredCount: number;
  /** Denominator used for progress (aired-only unless the user has watched ahead) */
  progressTotalCount: number;
  /** Progress percentage (0-100) */
  percentage: number;
}

/**
 * Overall progress data for a TV show
 */
export interface ShowProgress {
  /** Total watched episodes used for progress across all seasons */
  totalWatched: number;
  /** Total episodes across all seasons */
  totalEpisodes: number;
  /** Total aired episodes across all seasons (excludes unaired/future episodes) */
  totalAiredEpisodes: number;
  /** Denominator used for progress (aired-only unless the user has watched ahead) */
  progressTotalEpisodes: number;
  /** Overall progress percentage (0-100) */
  percentage: number;
  /** Progress data for each season */
  seasonProgress: SeasonProgress[];
}

/**
 * Discriminated union representing the "next episode" state on the Watch Progress dashboard.
 *
 * - `unwatched` – There is at least one aired episode the user hasn't watched yet.
 * - `upcoming`  – The user is caught up on all aired episodes; the next episode hasn't aired yet.
 * - `complete`  – The show has ended and the user has watched everything.
 * - `null`      – Data is unavailable / still loading.
 */
export type NextEpisodeState =
  | { kind: 'unwatched'; season: number; episode: number; title: string }
  | { kind: 'upcoming'; season: number; episode: number; title: string }
  | { kind: 'complete' }
  | null;

/**
 * Data structure for the "Currently Watching" dashboard
 */
export interface InProgressShow {
  tvShowId: number;
  tvShowName: string;
  posterPath: string | null;
  backdropPath: string | null;
  lastUpdated: number;
  percentage: number;
  timeRemaining: number; // in minutes
  /** Whether the show is hidden from Watch Progress (mirrors metadata.hiddenFromProgress) */
  isHidden: boolean;
  /** Whether the show has ended (status is 'Ended' or 'Canceled' with no future episodes) */
  showEnded: boolean;
  /**
   * Aired episodes left unwatched before the furthest watched one. Only counted when Watch
   * Progress continues after the furthest episode; 0 otherwise (or for unavailable shows).
   */
  skippedCount?: number;
  /** Whether the show could not be found on TMDB (permanent 404) */
  isUnavailable?: boolean;
  lastWatchedEpisode: {
    season: number;
    episode: number;
    title: string;
  };
  nextEpisode: NextEpisodeState;
  /**
   * Set while the show (or one season) is being rewatched: `nextEpisode`, `percentage` and
   * `timeRemaining` then follow the rewatch.
   */
  rewatch?: {
    /** The season being rewatched; absent for the whole show. */
    season?: number;
    /** Aired episodes in the rewatch done so far. */
    done: number;
    /** Aired episodes in the rewatch. */
    total: number;
  };
}
