import { AddToListModalRef } from '@/src/components/AddToListModal';
import { ToastRef, type ToastAction } from '@/src/components/ui/Toast';
import { useCurrentTab } from '@/src/context/TabContext';
import { ListMediaItem } from '@/src/services/ListService';
import { getListItemUiKey } from '@/src/utils/listItemKeys';
import { getListItemRoute } from '@/src/utils/listItemRoutes';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';

/**
 * Custom hook that provides shared handlers for media grid interactions.
 * Encapsulates tab-aware navigation, modal management, and toast notifications.
 *
 * @param isLoading - Whether the parent component is in a loading state
 * @returns Object containing handlers and state for media grid interactions
 */
export function useMediaGridHandlers(isLoading: boolean) {
  const router = useRouter();
  const currentTab = useCurrentTab();
  const [selectedItems, setSelectedItems] = useState<Record<string, ListMediaItem>>({});
  const toastRef = useRef<ToastRef>(null);
  const addToListModalRef = useRef<AddToListModalRef>(null);

  const getItemKey = useCallback(
    (item: Pick<ListMediaItem, 'id' | 'media_type' | 'season_number' | 'episode_number'>) =>
      getListItemUiKey(item),
    []
  );

  const toggleSelection = useCallback(
    (item: ListMediaItem) => {
      const itemKey = getItemKey(item);

      setSelectedItems((prev) => {
        const next = { ...prev };

        if (next[itemKey]) {
          delete next[itemKey];
          return next;
        }

        next[itemKey] = item;
        return next;
      });
    },
    [getItemKey]
  );

  const isSelectionMode = Object.keys(selectedItems).length > 0;

  const handleItemPress = useCallback(
    (item: ListMediaItem) => {
      if (isSelectionMode) {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        toggleSelection(item);
        return;
      }

      if (!currentTab) {
        console.warn('Cannot navigate: currentTab is null');
        return;
      }

      router.push(getListItemRoute(`/(tabs)/${currentTab}`, item) as any);
    },
    [currentTab, isSelectionMode, router, toggleSelection]
  );

  const handleLongPress = useCallback(
    (item: ListMediaItem) => {
      if (isLoading) return;

      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      toggleSelection(item);
    },
    [isLoading, toggleSelection]
  );

  const selectedMediaItems = useMemo(
    () =>
      Object.values(selectedItems).map((item) => {
        const { addedAt: _addedAt, ...mediaItem } = item;
        return mediaItem;
      }),
    [selectedItems]
  );

  /** The selected entries as stored, added dates included (for Undo after removing them). */
  const selectedListEntries = useMemo(() => Object.values(selectedItems), [selectedItems]);
  const selectedCount = selectedMediaItems.length;

  const isItemSelected = useCallback(
    (item: ListMediaItem) => {
      const itemKey = getItemKey(item);
      return !!selectedItems[itemKey];
    },
    [getItemKey, selectedItems]
  );

  const clearSelection = useCallback(() => {
    setSelectedItems({});
  }, []);

  const handleShowToast = useCallback((message: string, action?: ToastAction) => {
    toastRef.current?.show(message, { action });
  }, []);

  return {
    handleItemPress,
    handleLongPress,
    handleShowToast,
    addToListModalRef,
    selectedMediaItems,
    selectedListEntries,
    selectedCount,
    isSelectionMode,
    isItemSelected,
    clearSelection,
    toastRef,
  };
}
