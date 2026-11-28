import type { TFunction } from 'i18next';

import { ListShareCardData, ShareCardData } from './shareCardTypes';

/** What a card says, independent of how each size lays it out. */
export interface ShareCardContent {
  /** Small capitalized line above the headline. */
  eyebrow?: string;
  headline: string;
  meta: string;
  /** 0 when the user has not rated it. */
  userRating: number;
  progress?: { current: number; total: number };
}

function formatRuntime(minutes: number, t: TFunction): string {
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;

  if (hours === 0) return t('mediaDetails.runtimeMinutes', { count: remainder });
  if (remainder === 0) return t('mediaDetails.runtimeHours', { count: hours });
  return t('mediaDetails.runtimeHoursMinutes', { hours, minutes: remainder });
}

export function getShareCardContent(data: ShareCardData, t: TFunction): ShareCardContent {
  if (data.kind === 'episode') {
    const episodeNumber = t('shareCard.episodeNumber', {
      season: String(data.seasonNumber).padStart(2, '0'),
      episode: data.episodeNumber,
    });

    return {
      eyebrow: data.showTitle,
      headline: data.episodeTitle,
      meta: data.runtimeMinutes
        ? `${episodeNumber} · ${formatRuntime(data.runtimeMinutes, t)}`
        : episodeNumber,
      userRating: data.userRating,
    };
  }

  if (data.kind === 'progress') {
    return {
      eyebrow: data.showTitle,
      headline: data.seasonTitle,
      meta: data.seasonYear,
      userRating: data.userRating,
      progress: { current: data.watchedCount, total: data.totalCount },
    };
  }

  if (data.kind === 'collection') {
    return {
      headline: data.collectionName,
      meta: [t('collection.moviesCount', { count: data.movieCount }), data.yearRange]
        .filter(Boolean)
        .join(' • '),
      userRating: 0,
      progress: data.progress
        ? { current: data.progress.watched, total: data.progress.total }
        : undefined,
    };
  }

  if (data.kind === 'list') {
    return {
      headline: data.listName,
      meta: `${data.itemCount} ${t('common.item', { count: data.itemCount })}`,
      userRating: 0,
    };
  }

  return {
    headline: data.title,
    meta: [data.releaseYear, data.genres.slice(0, 2).join(', ')].filter(Boolean).join(' • '),
    userRating: data.userRating,
  };
}

/**
 * A list as text for Share as text: its name, the numbered entries the card carries (at most
 * LIST_SHARE_CARD_MAX_ITEMS), how many more there are, and a ShowSeek line.
 */
export function buildListShareText(data: ListShareCardData, t: TFunction): string {
  const lines = data.items.map((item, index) => `${index + 1}. ${item.textLine}`);
  const remaining = data.itemCount - data.items.length;
  return [
    data.listName,
    '',
    ...lines,
    ...(remaining > 0 ? [t('shareCard.andMore', { count: remaining })] : []),
    '',
    t('shareCard.caption'),
  ].join('\n');
}
