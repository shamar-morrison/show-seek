import { buildListItemKey } from '@/src/utils/listItemKeys';

export type NotInterestedMediaType = 'movie' | 'tv';

/**
 * A title the user doesn't want recommended. Holds what the Hidden titles screen shows, so that
 * screen needs no TMDB calls.
 */
export interface NotInterestedEntry {
  id: number;
  media_type: NotInterestedMediaType;
  title: string;
  poster_path: string | null;
  release_date: string;
  /** Milliseconds since the epoch. */
  hiddenAt: number;
}

/** Hidden titles keyed like list entries (`movie-603`, `tv-1396`). */
export type NotInterestedItems = Record<string, NotInterestedEntry>;

/**
 * Every hidden title lives in one document, which Firestore caps at about 1 MB. Entries are
 * well under 300 bytes, so this leaves plenty of room. firestore.rules enforces the same cap.
 */
export const NOT_INTERESTED_MAX_ENTRIES = 3000;

export const buildNotInterestedKey = (mediaType: NotInterestedMediaType, mediaId: number) =>
  buildListItemKey(mediaType, mediaId);

const isNotInterestedEntry = (value: unknown): value is NotInterestedEntry => {
  if (!value || typeof value !== 'object') return false;
  const entry = value as Partial<NotInterestedEntry>;
  return (
    typeof entry.id === 'number' &&
    Number.isInteger(entry.id) &&
    (entry.media_type === 'movie' || entry.media_type === 'tv')
  );
};

/** Keeps only well-formed entries stored under the key they belong to. */
export const sanitizeNotInterestedItems = (raw: unknown): NotInterestedItems => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};

  const items: NotInterestedItems = {};
  Object.entries(raw as Record<string, unknown>).forEach(([key, value]) => {
    if (!isNotInterestedEntry(value)) return;
    if (key !== buildNotInterestedKey(value.media_type, value.id)) return;
    items[key] = {
      id: value.id,
      media_type: value.media_type,
      title: typeof value.title === 'string' ? value.title : '',
      poster_path: typeof value.poster_path === 'string' ? value.poster_path : null,
      release_date: typeof value.release_date === 'string' ? value.release_date : '',
      hiddenAt: typeof value.hiddenAt === 'number' ? value.hiddenAt : 0,
    };
  });
  return items;
};
