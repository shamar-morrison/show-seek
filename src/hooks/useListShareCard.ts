import type { ListAction } from '@/src/components/ListActionsModal';
import {
  LIST_SHARE_CARD_MAX_ITEMS,
  type ListShareCardItem,
} from '@/src/components/shareCard/shareCardTypes';
import { useOpenShareCard } from '@/src/hooks/useOpenShareCard';
import { usePosterOverrides } from '@/src/hooks/usePosterOverrides';
import type { ListMediaItem } from '@/src/services/ListService';
import { getListEntryDisplay, getListEntrySummary } from '@/src/utils/listEntryDisplay';
import { Image01Icon } from '@hugeicons/core-free-icons';
import type { TFunction } from 'i18next';
import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';

const FAN_POSTER_COUNT = 3;

/**
 * How a list entry appears on a shared list: on its grid tile (title and short label) and in
 * Share as text ("Alien (1979)", "S2E5 · Severance").
 */
export function toListShareCardItem(
  item: ListMediaItem,
  posterPath: string | null,
  t: TFunction
): ListShareCardItem {
  const part = getListEntryDisplay(item, t);
  if (part) {
    return {
      title: part.title,
      posterPath,
      label:
        item.media_type === 'episode'
          ? t('media.seasonEpisode', {
              season: item.season_number ?? 0,
              episode: item.episode_number ?? 0,
            })
          : part.label,
      textLine: getListEntrySummary(item, t),
    };
  }

  const title = item.title || item.name || '';
  const year = (item.release_date || item.first_air_date || '').slice(0, 4);
  return { title, posterPath, textLine: /^\d{4}$/.test(year) ? `${title} (${year})` : title };
}

/**
 * Opens the card for a list, showing the items in the order the screen shows them. `items` is
 * whatever the screen currently displays, so filters and sorting carry over.
 */
function useOpenListShareCard(listName: string, items: ListMediaItem[]) {
  const { t } = useTranslation();
  const { resolvePosterPath } = usePosterOverrides();
  const openShareCard = useOpenShareCard();

  return useCallback(() => {
    const posterOf = (item: ListMediaItem) =>
      resolvePosterPath(item.media_type, item.id, item.poster_path) ?? null;

    openShareCard([
      {
        kind: 'list',
        listName,
        itemCount: items.length,
        // Different items can share a custom poster, and the fan should show distinct ones.
        posterPaths: [
          ...new Set(items.map(posterOf).filter((path): path is string => !!path)),
        ].slice(0, FAN_POSTER_COUNT),
        // Every entry keeps its own place, even when it shares a poster with another.
        items: items
          .slice(0, LIST_SHARE_CARD_MAX_ITEMS)
          .map((item) => toListShareCardItem(item, posterOf(item), t)),
      },
    ]);
  }, [items, listName, openShareCard, resolvePosterPath, t]);
}

/** The action that shares a list as a card, for the list's "…" menu. */
export function useListShareCardAction(listName: string, items: ListMediaItem[]) {
  const { t } = useTranslation();
  const openListShareCard = useOpenListShareCard(listName, items);

  return useMemo<ListAction>(
    () => ({
      id: 'share-card',
      icon: Image01Icon,
      label: t('shareCard.title'),
      onPress: openListShareCard,
      disabled: items.length === 0,
    }),
    [items.length, openListShareCard, t]
  );
}
