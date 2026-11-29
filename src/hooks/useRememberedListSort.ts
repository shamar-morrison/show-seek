import {
  CUSTOM_ORDER_SORT_STATE,
  DEFAULT_SORT_STATE,
  type SortOption,
  type SortState,
} from '@/src/components/MediaSortModal';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';

const getStorageKey = (listId: string) => `listSort:${listId}`;

const isSortState = (value: unknown, allowed: readonly SortOption[]): value is SortState =>
  !!value &&
  typeof value === 'object' &&
  allowed.includes((value as SortState).option) &&
  ((value as SortState).direction === 'asc' || (value as SortState).direction === 'desc');

/** Saves a list's sort on this device, e.g. Custom order after the list is reordered. */
export async function rememberListSort(listId: string, sortState: SortState): Promise<void> {
  try {
    await AsyncStorage.setItem(getStorageKey(listId), JSON.stringify(sortState));
  } catch (error) {
    console.warn('[useRememberedListSort] Failed to save sort:', error);
  }
}

/**
 * A list's sort, remembered on this device. A list that has never had a sort chosen opens in
 * Custom order once it has been ordered by hand, otherwise newest first. `defaultSortState` is
 * that fallback, which the screen treats as "no sort applied".
 */
export function useRememberedListSort(
  listId: string | undefined,
  allowedOptions: readonly SortOption[],
  hasManualOrder: boolean
) {
  const [saved, setSaved] = useState<SortState | null>(null);
  const defaultSortState =
    hasManualOrder && allowedOptions.includes('customOrder')
      ? CUSTOM_ORDER_SORT_STATE
      : DEFAULT_SORT_STATE;

  useEffect(() => {
    setSaved(null);
    if (!listId) return;
    let cancelled = false;
    AsyncStorage.getItem(getStorageKey(listId))
      .then((raw) => {
        if (cancelled || !raw) return;
        const parsed: unknown = JSON.parse(raw);
        if (isSortState(parsed, allowedOptions)) setSaved(parsed);
      })
      .catch((error) => {
        console.warn('[useRememberedListSort] Failed to load sort:', error);
      });
    return () => {
      cancelled = true;
    };
    // allowedOptions is a constant per screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listId]);

  const setSortState = useCallback(
    (sortState: SortState) => {
      setSaved(sortState);
      if (listId) void rememberListSort(listId, sortState);
    },
    [listId]
  );

  return { sortState: saved ?? defaultSortState, setSortState, defaultSortState };
}
