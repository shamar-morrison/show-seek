import { db } from '@/src/firebase/config';
import { auditedGetDoc } from '@/src/services/firestoreReadAudit';
import {
  getSignedInUser,
  requireSignedInUser,
  rethrowFirestoreError,
} from '@/src/services/serviceSupport';
import {
  buildNotInterestedKey,
  sanitizeNotInterestedItems,
  type NotInterestedEntry,
  type NotInterestedItems,
  type NotInterestedMediaType,
} from '@/src/types/notInterested';
import { raceWithTimeout } from '@/src/utils/timeout';
import { deleteField, doc, serverTimestamp, setDoc } from 'firebase/firestore';

/** The one document holding every hidden title: users/{uid}/not_interested/titles. */
export const NOT_INTERESTED_COLLECTION = 'not_interested';
export const NOT_INTERESTED_DOC_ID = 'titles';

class NotInterestedService {
  private getDocRef(userId: string) {
    return doc(db, 'users', userId, NOT_INTERESTED_COLLECTION, NOT_INTERESTED_DOC_ID);
  }

  async getNotInterested(userId: string): Promise<NotInterestedItems> {
    const user = getSignedInUser();
    if (!user || user.uid !== userId) {
      return {};
    }

    try {
      const snapshot = await raceWithTimeout(
        auditedGetDoc(this.getDocRef(userId), {
          path: `users/${userId}/${NOT_INTERESTED_COLLECTION}/${NOT_INTERESTED_DOC_ID}`,
          queryKey: 'notInterested',
          callsite: 'NotInterestedService.getNotInterested',
        })
      );
      if (!snapshot.exists()) {
        return {};
      }
      return sanitizeNotInterestedItems(snapshot.data()?.items);
    } catch (error) {
      return rethrowFirestoreError('NotInterestedService.getNotInterested', error);
    }
  }

  /** Writes only this title's key, so nothing is read first and devices can't overwrite each other. */
  async hide(entry: NotInterestedEntry): Promise<void> {
    try {
      const user = requireSignedInUser();
      const key = buildNotInterestedKey(entry.media_type, entry.id);
      await raceWithTimeout(
        setDoc(
          this.getDocRef(user.uid),
          { items: { [key]: entry }, updatedAt: serverTimestamp() },
          { merge: true }
        )
      );
    } catch (error) {
      rethrowFirestoreError('NotInterestedService.hide', error);
    }
  }

  async unhide(mediaType: NotInterestedMediaType, mediaId: number): Promise<void> {
    try {
      const user = requireSignedInUser();
      const key = buildNotInterestedKey(mediaType, mediaId);
      await raceWithTimeout(
        setDoc(
          this.getDocRef(user.uid),
          { items: { [key]: deleteField() }, updatedAt: serverTimestamp() },
          { merge: true }
        )
      );
    } catch (error) {
      rethrowFirestoreError('NotInterestedService.unhide', error);
    }
  }
}

export const notInterestedService = new NotInterestedService();
