import { db } from '@/src/firebase/config';
import { EPISODE_REWATCHES_COLLECTION } from '@/src/types/episodeRewatches';
import { doc } from 'firebase/firestore';

/** A show's rewatch document: users/{uid}/episode_rewatches/{showId}. */
export const getEpisodeRewatchesRef = (userId: string, tvShowId: number | string) =>
  doc(db, 'users', userId, EPISODE_REWATCHES_COLLECTION, String(tvShowId));
