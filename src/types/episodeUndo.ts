import type { ListMediaItem } from '@/src/services/ListService';
import type { ShowRewatches } from '@/src/types/episodeRewatches';
import type { EpisodeTrackingMetadata, WatchedEpisode } from '@/src/types/episodeTracking';

/**
 * What an episode action changed, so Undo can put it back exactly. Built from the cache before
 * the action writes. See docs/undo-quick-actions-plan.md.
 */
export interface EpisodeUndoRecord {
  tvShowId: number;
  /** Entries the action removed or changed, as they were. */
  restore: Record<string, WatchedEpisode>;
  /** Episodes the action marked that weren't watched before. */
  remove: string[];
  /** Rewatches the action deleted, by episode key. */
  rewatches: ShowRewatches;
  /** The show's metadata before the action; null when the show wasn't tracked. */
  previousMetadata: EpisodeTrackingMetadata | null;
  /** The action added the show to Watching. */
  addedToWatching: boolean;
  /** Should Watch entries the action removed, as they were. */
  removedFromShouldWatch: ListMediaItem[];
}

/** How many episodes the action changed. */
export const countUndoEpisodes = (record: EpisodeUndoRecord): number =>
  record.remove.length + Object.keys(record.restore).length;

/**
 * Whether a single-episode tap did more than tapping again can undo: other episodes, lists, or
 * (for an unwatch) the watch date and rewatches that marking it again won't bring back.
 */
export const needsEpisodeUndo = (record: EpisodeUndoRecord): boolean =>
  Object.keys(record.restore).length > 0 ||
  countUndoEpisodes(record) > 1 ||
  record.addedToWatching ||
  record.removedFromShouldWatch.length > 0;
