import { getImageUrl, TMDB_IMAGE_SIZES } from '@/src/api/tmdb';
import { getGridPosterUrl, getGridTiles } from './listGrid';
import {
  ShareCardData,
  ShareCardFormat,
  ShareCardIdentity,
  ShareCardStyle,
} from './shareCardTypes';

/** Tracking key for the bundled logo, which has no URL of its own. */
export const SHARE_CARD_LOGO_KEY = 'share-card-logo';

/**
 * The background often uses the same URL as a sharper image on top, but each view loads on its own,
 * so it needs its own key or the first to finish would count for both.
 */
export const getBackgroundImageKey = (url: string) => `background:${url}`;

export interface ShareCardImages {
  /** Blurred behind everything else. */
  backgroundUrl: string | null;
  /** Sharp image with rounded corners. */
  foregroundUrl: string | null;
  /** True when a format that wants a backdrop has to use the poster instead. */
  foregroundIsPosterFallback: boolean;
  /** Several overlapping posters, shown in place of the foreground image. */
  fanUrls: string[];
  /** Sharp, full-width art behind the cinematic style. It replaces the other images. */
  heroUrl: string | null;
  /** The posters of a list's Grid style, in order (entries without one have no URL here). */
  gridUrls: string[];
}

/** Portrait stretches its art across the card, so it needs more detail than a framed poster. */
function resolveHeroUrl(data: ShareCardData, format: ShareCardFormat): string | null {
  if (data.kind === 'list') {
    return getImageUrl(data.posterPaths[0] ?? null, TMDB_IMAGE_SIZES.poster.original);
  }

  if (data.kind === 'collection') {
    const poster = getImageUrl(data.posterPaths[0] ?? null, TMDB_IMAGE_SIZES.poster.original);
    const backdrop = getImageUrl(data.backdropPath, TMDB_IMAGE_SIZES.backdrop.original);
    return format === 'portrait' ? (poster ?? backdrop) : (backdrop ?? poster);
  }

  const poster = getImageUrl(data.posterPath, TMDB_IMAGE_SIZES.poster.original);
  const backdrop = getImageUrl(
    (data.kind === 'episode' ? data.stillPath : null) ?? data.backdropPath,
    TMDB_IMAGE_SIZES.backdrop.original
  );

  return format === 'portrait' ? (poster ?? backdrop) : (backdrop ?? poster);
}

export function resolveShareCardImages(
  data: ShareCardData,
  format: ShareCardFormat,
  style: ShareCardStyle = 'classic'
): ShareCardImages {
  if (style === 'grid' && data.kind === 'list') {
    return {
      backgroundUrl: getImageUrl(data.posterPaths[0] ?? null, TMDB_IMAGE_SIZES.poster.large),
      foregroundUrl: null,
      foregroundIsPosterFallback: false,
      fanUrls: [],
      heroUrl: null,
      gridUrls: getGridTiles(data, format)
        .tiles.map(getGridPosterUrl)
        .filter((url): url is string => !!url),
    };
  }

  if (style === 'cinematic') {
    return {
      backgroundUrl: null,
      foregroundUrl: null,
      foregroundIsPosterFallback: false,
      fanUrls: [],
      heroUrl: resolveHeroUrl(data, format),
      gridUrls: [],
    };
  }

  if (data.kind === 'collection') {
    // Like a list: the posters fanned out in front, but over the collection's own backdrop.
    const urls = data.posterPaths
      .map((path) => getImageUrl(path, TMDB_IMAGE_SIZES.poster.large))
      .filter((url): url is string => !!url);
    const backdrop = getImageUrl(data.backdropPath, TMDB_IMAGE_SIZES.backdrop.large);

    return {
      backgroundUrl: backdrop ?? urls[0] ?? null,
      foregroundUrl: urls.length === 1 ? urls[0] : null,
      foregroundIsPosterFallback: false,
      fanUrls: urls.length > 1 ? urls : [],
      heroUrl: null,
      gridUrls: [],
    };
  }

  if (data.kind === 'list') {
    const urls = data.posterPaths
      .map((path) => getImageUrl(path, TMDB_IMAGE_SIZES.poster.large))
      .filter((url): url is string => !!url);

    return {
      backgroundUrl: urls[0] ?? null,
      foregroundUrl: urls.length === 1 ? urls[0] : null,
      foregroundIsPosterFallback: false,
      fanUrls: urls.length > 1 ? urls : [],
      heroUrl: null,
      gridUrls: [],
    };
  }

  const poster = getImageUrl(data.posterPath, TMDB_IMAGE_SIZES.poster.large);
  // An episode's own still suits its card better than the show's backdrop.
  const backdrop = getImageUrl(
    (data.kind === 'episode' ? data.stillPath : null) ?? data.backdropPath,
    TMDB_IMAGE_SIZES.backdrop.large
  );

  switch (format) {
    case 'portrait':
      return {
        backgroundUrl: poster ?? backdrop,
        foregroundUrl: poster,
        foregroundIsPosterFallback: false,
        fanUrls: [],
        heroUrl: null,
        gridUrls: [],
      };
    case 'square':
      return {
        backgroundUrl: backdrop ?? poster,
        foregroundUrl: backdrop ?? poster,
        foregroundIsPosterFallback: !backdrop && !!poster,
        fanUrls: [],
        heroUrl: null,
        gridUrls: [],
      };
    case 'landscape':
      return {
        backgroundUrl: backdrop ?? poster,
        foregroundUrl: poster,
        foregroundIsPosterFallback: false,
        fanUrls: [],
        heroUrl: null,
        gridUrls: [],
      };
  }
}

/** Every image a card has to finish loading before it is safe to capture. */
export function getShareCardImageKeys(
  data: ShareCardData,
  format: ShareCardFormat,
  identity: ShareCardIdentity | null,
  style: ShareCardStyle = 'classic'
): string[] {
  const { backgroundUrl, foregroundUrl, fanUrls, heroUrl, gridUrls } = resolveShareCardImages(
    data,
    format,
    style
  );

  return [
    ...new Set(
      [
        SHARE_CARD_LOGO_KEY,
        backgroundUrl && getBackgroundImageKey(backgroundUrl),
        foregroundUrl,
        heroUrl,
        ...fanUrls,
        ...gridUrls,
        identity?.photoUrl,
      ].filter((key): key is string => !!key)
    ),
  ];
}
