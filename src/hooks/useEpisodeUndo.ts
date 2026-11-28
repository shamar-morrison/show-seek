import {
  invalidateEpisodeTrackingQueries,
  invalidateListQueries,
} from '@/src/hooks/useEpisodeTracking';
import { auth } from '@/src/firebase/config';
import { episodeRewatchService } from '@/src/services/EpisodeRewatchService';
import { episodeTrackingService } from '@/src/services/EpisodeTrackingService';
import { listService } from '@/src/services/ListService';
import type { EpisodeUndoRecord } from '@/src/types/episodeUndo';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

/**
 * Puts a show back as it was before an episode action: episodes first (rewatches need their
 * episode watched), then the lists the action changed.
 */
export async function undoEpisodeChange(record: EpisodeUndoRecord): Promise<void> {
  const { tvShowId } = record;
  await episodeTrackingService.restoreEpisodes(tvShowId, {
    restore: record.restore,
    remove: record.remove,
    metadata: record.previousMetadata,
  });
  await episodeRewatchService.restoreRewatches(tvShowId, record.rewatches);

  if (record.addedToWatching) {
    await listService.removeFromList('currently-watching', { id: tvShowId, media_type: 'tv' });
  }
  for (const { addedAt, ...entry } of record.removedFromShouldWatch) {
    await listService.addToList('watchlist', entry, undefined, { addedAt });
  }
}

/** Undo for episode actions; the show's data is refetched afterwards, whether or not it worked. */
export const useUndoEpisodeChange = () => {
  const queryClient = useQueryClient();

  return useCallback(
    async (record: EpisodeUndoRecord) => {
      try {
        await undoEpisodeChange(record);
      } finally {
        const user = auth.currentUser;
        if (user && !user.isAnonymous) {
          await Promise.all([
            invalidateEpisodeTrackingQueries(queryClient, user.uid, record.tvShowId),
            invalidateListQueries(queryClient, user.uid),
          ]);
        }
      }
    },
    [queryClient]
  );
};
