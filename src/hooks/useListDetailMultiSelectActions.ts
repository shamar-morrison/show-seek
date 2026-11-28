import { DEFAULT_MULTI_SELECT_ACTION_BAR_HEIGHT } from '@/src/components/library/MultiSelectActionBar';
import { useTrakt } from '@/src/context/TraktContext';
import { usePreferences } from '@/src/hooks/usePreferences';
import type { ToastAction } from '@/src/components/ui/Toast';
import { ListMediaItem } from '@/src/services/ListService';
import { toListItemRef, type ListItemRef } from '@/src/utils/listItemKeys';
import { maybeWarnTraktManagedListEdit } from '@/src/utils/traktManagedEdits';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from 'react-native';

interface UseListDetailMultiSelectActionsParams {
  sourceListId?: string;
  sourceListName: string;
  selectedMediaItems: Array<
    Pick<ListMediaItem, 'id' | 'media_type' | 'season_number' | 'episode_number'>
  >;
  selectedCount: number;
  isSelectionMode: boolean;
  isRemoving: boolean;
  clearSelection: () => void;
  showToast: (message: string, action?: ToastAction) => void;
  removeItemFromSource: (item: ListItemRef) => Promise<unknown>;
  /**
   * The selected entries as stored (with their added dates) and how to put removed ones back.
   * With both, removing offers Undo.
   */
  selectedListEntries?: ListMediaItem[];
  restoreItemsToSource?: (entries: ListMediaItem[]) => Promise<unknown>;
  isSearchActive: boolean;
  deactivateSearch: () => void;
  dismissListActionsModal: () => void;
  insetsBottom: number;
}

/** Whether two list entries are the same title, season or episode. */
const isSameListEntry = (
  a: Pick<ListMediaItem, 'id' | 'media_type' | 'season_number' | 'episode_number'>,
  b: Pick<ListMediaItem, 'id' | 'media_type' | 'season_number' | 'episode_number'>
) =>
  a.id === b.id &&
  a.media_type === b.media_type &&
  (a.season_number ?? null) === (b.season_number ?? null) &&
  (a.episode_number ?? null) === (b.episode_number ?? null);

export interface BulkRemoveProgress {
  processed: number;
  total: number;
}

export function useListDetailMultiSelectActions({
  sourceListId,
  sourceListName,
  selectedMediaItems,
  selectedCount,
  isSelectionMode,
  isRemoving,
  clearSelection,
  showToast,
  removeItemFromSource,
  selectedListEntries,
  restoreItemsToSource,
  isSearchActive,
  deactivateSearch,
  dismissListActionsModal,
  insetsBottom,
}: UseListDetailMultiSelectActionsParams) {
  const { preferences } = usePreferences();
  const { isConnected: isTraktConnected } = useTrakt();
  const { t } = useTranslation();
  const [actionBarHeight, setActionBarHeight] = useState<number | null>(null);
  const [bulkRemoveProgress, setBulkRemoveProgress] = useState<BulkRemoveProgress | null>(null);
  const [isBulkRemoving, setIsBulkRemoving] = useState(false);

  const bulkAddMode = preferences.copyInsteadOfMove ? ('copy' as const) : ('move' as const);
  const bulkPrimaryLabel =
    bulkAddMode === 'copy' ? t('library.copyToLists') : t('library.moveToLists');

  const handleActionBarHeightChange = useCallback((height: number) => {
    setActionBarHeight((prevHeight) => (prevHeight === height ? prevHeight : height));
  }, []);

  const selectionContentBottomPadding = isSelectionMode
    ? (actionBarHeight ?? (DEFAULT_MULTI_SELECT_ACTION_BAR_HEIGHT + insetsBottom))
    : 0;

  useEffect(() => {
    if (isSelectionMode && isSearchActive) {
      deactivateSearch();
    }
  }, [deactivateSearch, isSearchActive, isSelectionMode]);

  useEffect(() => {
    if (isSelectionMode) {
      dismissListActionsModal();
    }
  }, [dismissListActionsModal, isSelectionMode]);

  const handleRemoveSelectedItems = useCallback(() => {
    if (!sourceListId || selectedMediaItems.length === 0 || isRemoving || isBulkRemoving) return;

    Alert.alert(
      t('library.removeItems'),
      t('library.removeItemsConfirm', { count: selectedCount, listName: sourceListName }),
      [
        {
          text: t('common.cancel'),
          style: 'cancel',
        },
        {
          text: t('library.removeItems'),
          style: 'destructive',
          onPress: async () => {
            const total = selectedMediaItems.length;
            let failed = 0;
            let processed = 0;

            maybeWarnTraktManagedListEdit(
              isTraktConnected,
              [sourceListId],
              showToast,
              t('trakt.localListEditWarning')
            );

            setIsBulkRemoving(true);
            setBulkRemoveProgress({ processed: 0, total });

            // The stored entries of the removed items, so Undo puts them back as they were.
            const removedEntries: ListMediaItem[] = [];
            try {
              for (const item of selectedMediaItems) {
                try {
                  await removeItemFromSource(toListItemRef(item));
                  const entry = selectedListEntries?.find((candidate) =>
                    isSameListEntry(candidate, item)
                  );
                  if (entry) removedEntries.push(entry);
                } catch {
                  failed += 1;
                } finally {
                  processed += 1;
                  setBulkRemoveProgress({ processed, total });
                }
              }

              if (failed === 0) {
                const canUndo = !!restoreItemsToSource && removedEntries.length === total;
                showToast(
                  t('library.itemsRemoved', { count: total }),
                  canUndo
                    ? {
                        label: t('common.undo'),
                        onPress: () => {
                          restoreItemsToSource(removedEntries).catch((error) => {
                            console.error('[useListDetailMultiSelectActions] Undo failed', error);
                            showToast(t('common.undoFailed'));
                          });
                        },
                      }
                    : undefined
                );
              } else {
                showToast(t('library.changesFailedToSave', { failed, total }));
              }
            } finally {
              clearSelection();
              setIsBulkRemoving(false);
              setBulkRemoveProgress(null);
            }
          },
        },
      ]
    );
  }, [
    clearSelection,
    isBulkRemoving,
    isTraktConnected,
    isRemoving,
    removeItemFromSource,
    restoreItemsToSource,
    selectedCount,
    selectedListEntries,
    selectedMediaItems,
    showToast,
    sourceListId,
    sourceListName,
    t,
  ]);

  return {
    bulkAddMode,
    bulkPrimaryLabel,
    selectionContentBottomPadding,
    handleActionBarHeightChange,
    handleRemoveSelectedItems,
    bulkRemoveProgress,
    isBulkRemoving,
  };
}
