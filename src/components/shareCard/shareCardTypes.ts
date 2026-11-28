export type ShareCardFormat = 'portrait' | 'square' | 'landscape';

export const SHARE_CARD_FORMAT_KEYS: readonly ShareCardFormat[] = [
  'portrait',
  'square',
  'landscape',
];

export type ShareCardStyle = 'classic' | 'profileTop' | 'cinematic' | 'grid';

/** The styles every card offers. */
export const SHARE_CARD_STYLE_KEYS: readonly ShareCardStyle[] = [
  'classic',
  'profileTop',
  'cinematic',
];

/** List cards also offer Grid (posters in order), first. */
export const SHARE_CARD_LIST_STYLE_KEYS: readonly ShareCardStyle[] = [
  'grid',
  ...SHARE_CARD_STYLE_KEYS,
];

/** The styles a card of this kind offers. */
export const getShareCardStyleKeys = (kind: ShareCardData['kind']): readonly ShareCardStyle[] =>
  kind === 'list' ? SHARE_CARD_LIST_STYLE_KEYS : SHARE_CARD_STYLE_KEYS;

/** Entries a list card carries: enough for Share as text; the grid shows the first few. */
export const LIST_SHARE_CARD_MAX_ITEMS = 100;

/** Exported image size in pixels. Each card lays itself out at these dimensions. */
export const SHARE_CARD_DIMENSIONS: Record<ShareCardFormat, { width: number; height: number }> = {
  portrait: { width: 1080, height: 1920 },
  square: { width: 1080, height: 1080 },
  landscape: { width: 1920, height: 1080 },
};

export const SHARE_CARD_NOTE_MAX_LENGTH = 150;

/** Near-black base every card fades into. */
export const SHARE_CARD_BACKGROUND = '#0C0C0E';

export interface TitleShareCardData {
  kind: 'title';
  title: string;
  posterPath: string | null;
  backdropPath: string | null;
  releaseYear: string;
  genres: string[];
  /** 0 when the user has not rated the title. */
  userRating: number;
}

export interface EpisodeShareCardData {
  kind: 'episode';
  showTitle: string;
  episodeTitle: string;
  seasonNumber: number;
  episodeNumber: number;
  posterPath: string | null;
  stillPath: string | null;
  backdropPath: string | null;
  /** This episode's own length, not the season's. */
  runtimeMinutes: number | null;
  /** 0 when the user has not rated the episode. */
  userRating: number;
}

export interface ProgressShareCardData {
  kind: 'progress';
  showTitle: string;
  seasonTitle: string;
  seasonYear: string;
  watchedCount: number;
  totalCount: number;
  /** 0 when the user has not rated the season. */
  userRating: number;
  posterPath: string | null;
  backdropPath: string | null;
}

/** One entry of a shared list. */
export interface ListShareCardItem {
  /** The title, or the show's name for a season or episode. */
  title: string;
  posterPath: string | null;
  /** Which part of a show: "S2E5" or "Season 2". */
  label?: string;
  /** The line Share as text uses: "Alien (1979)", "S2E5 · Severance". */
  textLine: string;
}

export interface ListShareCardData {
  kind: 'list';
  listName: string;
  itemCount: number;
  /** The posters to show, first one in front. */
  posterPaths: string[];
  /** The entries in the order shown, at most LIST_SHARE_CARD_MAX_ITEMS. */
  items: ListShareCardItem[];
}

export interface CollectionShareCardData {
  kind: 'collection';
  collectionName: string;
  movieCount: number;
  /** "1977–2019", a single year, or empty when no movie has a date. */
  yearRange: string;
  /** Up to three posters in release order, first one in front. */
  posterPaths: string[];
  backdropPath: string | null;
  /** Only when the collection is being tracked. */
  progress?: { watched: number; total: number };
}

export type ShareCardData =
  | TitleShareCardData
  | EpisodeShareCardData
  | ProgressShareCardData
  | ListShareCardData
  | CollectionShareCardData;

/** Who the card credits. Deliberately has no email: cards are posted publicly. */
export interface ShareCardIdentity {
  displayName: string | null;
  photoUrl: string | null;
}
