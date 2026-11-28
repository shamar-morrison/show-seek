import CreateListModal, { CreateListModalRef } from '@/src/components/CreateListModal';
import { AnimatedCheck } from '@/src/components/ui/AnimatedCheck';
import { LIST_MEMBERSHIP_INDEX_QUERY_KEY } from '@/src/constants/queryKeys';
import { findListItemByRef, hasListItemByRef, toListItemRef } from '@/src/utils/listItemKeys';
import { maybeWarnTraktManagedListEdit } from '@/src/utils/traktManagedEdits';
import { canListHoldEntry, isDefaultList } from '@/src/constants/lists';
import { BORDER_RADIUS, COLORS, FONT_FAMILY, FONT_SIZE, SPACING } from '@/src/constants/theme';
import { useAccentColor } from '@/src/context/AccentColorProvider';
import { useAuth } from '@/src/context/auth';
import { useGuestAccess } from '@/src/context/GuestAccessContext';
import { useTrakt } from '@/src/context/TraktContext';
import { modalHeaderStyles, modalSheetStyles } from '@/src/styles/modalStyles';
import { useAddToList, useDeleteList, useLists, useRemoveFromList } from '@/src/hooks/useLists';
import { useSheetListHeight } from '@/src/hooks/useSheetListHeight';
import {
  NotInterestedLimitError,
  useHideTitle,
  useNotInterested,
  useUnhideTitle,
} from '@/src/hooks/useNotInterested';
import type { ToastAction } from '@/src/components/ui/Toast';
import { NOT_INTERESTED_MAX_ENTRIES } from '@/src/types/notInterested';
import { ListMediaItem, listService, UserList } from '@/src/services/ListService';
import { getListEntrySummary } from '@/src/utils/listEntryDisplay';
import { getListIconComponent } from '@/src/utils/listIcons';
import { TrueSheet } from '@lodev09/react-native-true-sheet';
import { useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { AppIcon } from '@/src/components/ui/AppIcon';
import {
  Cancel01Icon,
  PlusSignIcon,
  Search01Icon,
  Settings02Icon,
  Tick02Icon,
  ViewIcon,
  ViewOffSlashIcon,
} from '@hugeicons/core-free-icons';
import React, {
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { GestureHandlerRootView, Pressable } from 'react-native-gesture-handler';

export interface AddToListModalRef {
  present: () => Promise<void>;
  dismiss: () => Promise<void>;
}

interface AddToListModalProps {
  mediaItem?: Omit<ListMediaItem, 'addedAt'>;
  mediaItems?: Omit<ListMediaItem, 'addedAt'>[];
  sourceListId?: string;
  bulkAddMode?: 'move' | 'copy';
  /** A screen that shows toasts with a button (such as Undo) passes the action through. */
  onShowToast?: (message: string, action?: ToastAction) => void;
  onDismiss?: () => void;
  onComplete?: () => void;
  /**
   * Offer "Not interested" for a single movie or show. Browse screens turn this on; library
   * screens leave it off, since the title is already saved there.
   */
  showNotInterested?: boolean;
}

// Pre-computed list item with cached item count
interface ListWithCount extends UserList {
  itemCount: number;
}

// Memoized list item row component to prevent re-renders
const ListItemRow = memo<{
  list: ListWithCount;
  isSelected: boolean;
  isSaving: boolean;
  isDeleting: boolean;
  onToggle: (listId: string) => void;
  onDelete: (listId: string, listName: string) => void;
  allowDelete?: boolean;
}>(
  ({ list, isSelected, isSaving, isDeleting, onToggle, onDelete, allowDelete = true }) => {
    const { t } = useTranslation();
    const { accentColor } = useAccentColor();
    const handlePress = useCallback(() => onToggle(list.id), [list.id, onToggle]);
    const handleLongPress = useCallback(() => {
      if (!allowDelete) return;
      onDelete(list.id, list.name);
    }, [allowDelete, list.id, list.name, onDelete]);

    const ListIcon = getListIconComponent(list.id);

    return (
      <Pressable
        style={[styles.listItem, isDeleting && styles.listItemDeleting]}
        onPress={handlePress}
        onLongPress={handleLongPress}
        disabled={isSaving || isDeleting}
        accessibilityState={{ busy: isDeleting, disabled: isSaving || isDeleting }}
        testID={`add-to-list-row-${list.id}`}
      >
        <View
          style={[
            styles.checkbox,
            isSelected && { backgroundColor: accentColor, borderColor: accentColor },
          ]}
        >
          <AnimatedCheck visible={isSelected} />
        </View>
        <View style={styles.listIcon}>
          <AppIcon icon={ListIcon} size={20} color={COLORS.textSecondary} />
        </View>
        <Text style={styles.listName}>{list.name}</Text>
        {isDeleting ? (
          <ActivityIndicator
            size="small"
            color={COLORS.error}
            testID={`add-to-list-row-deleting-${list.id}`}
          />
        ) : (
          <Text style={styles.itemCount}>
            {list.itemCount} {t('common.item', { count: list.itemCount })}
          </Text>
        )}
      </Pressable>
    );
  },
  (prev, next) =>
    prev.list.id === next.list.id &&
    prev.list.itemCount === next.list.itemCount &&
    prev.isSelected === next.isSelected &&
    prev.isSaving === next.isSaving &&
    prev.isDeleting === next.isDeleting &&
    prev.allowDelete === next.allowDelete
);

ListItemRow.displayName = 'ListItemRow';

const AddToListModal = forwardRef<AddToListModalRef, AddToListModalProps>(
  (
    {
      mediaItem,
      mediaItems,
      sourceListId,
      bulkAddMode = 'move',
      onShowToast,
      onDismiss,
      onComplete,
      showNotInterested = false,
    },
    ref
  ) => {
    const router = useRouter();
    const { t } = useTranslation();
    const { accentColor } = useAccentColor();
    const { user, isGuest } = useAuth();
    const { isConnected: isTraktConnected } = useTrakt();
    const { requireAccount } = useGuestAccess();
    const userId = user?.uid;
    const queryClient = useQueryClient();
    const sheetRef = useRef<TrueSheet>(null);
    const listRef = useRef<FlatList<ListWithCount>>(null);
    const createListModalRef = useRef<CreateListModalRef>(null);
    const { width } = useWindowDimensions();
    const { listStyle, onContentLayout, onListLayout, onListContentSizeChange, resetListHeight } =
      useSheetListHeight();
    const [operationError, setOperationError] = useState<string | null>(null);
    const [successMessage, setSuccessMessage] = useState<string | null>(null);
    const [isSaving, setIsSaving] = useState(false);
    const [deletingListId, setDeletingListId] = useState<string | null>(null);
    // Rows are memoized and keep a stale onDelete, so guard re-entry with a ref
    const deletingListIdRef = useRef<string | null>(null);
    const [searchQuery, setSearchQuery] = useState('');

    const bulkMediaItems = mediaItems ?? [];
    const isBulkMode = !!sourceListId && bulkMediaItems.length > 0;
    const bulkHeaderTitle =
      isBulkMode && bulkAddMode === 'copy'
        ? t('library.copyToLists')
        : isBulkMode
          ? t('library.moveToLists')
          : t('media.addToList');
    // What's being added, under the title: "Inception", "Season 2 · Show" or "S2E5 · Show".
    const entrySummary = !isBulkMode && mediaItem ? getListEntrySummary(mediaItem, t) : '';

    // Local state to track pending selections (toggled independently of Firebase)
    const [pendingSelections, setPendingSelections] = useState<Record<string, boolean>>({});
    // Stable snapshot of membership at modal open time (not reactive)
    const initialMembershipRef = useRef<Record<string, boolean>>({});
    // Flag to preserve state when temporarily dismissing for create list flow
    const isTransitioningToCreateRef = useRef(false);
    // Track lifecycle semantics across a modal session
    const wasBulkSessionRef = useRef(false);
    const didCompleteRef = useRef(false);

    useEffect(() => {
      if (operationError) {
        const timer = setTimeout(() => {
          setOperationError(null);
        }, 5000);
        return () => clearTimeout(timer);
      }
    }, [operationError]);

    useEffect(() => {
      if (successMessage) {
        const timer = setTimeout(() => {
          setSuccessMessage(null);
        }, 3000);
        return () => clearTimeout(timer);
      }
    }, [successMessage]);

    const { data: lists, isLoading: isLoadingLists, error: listsError } = useLists();

    // Not interested: only for one movie or show, and only for a signed-in user.
    const notInterestedTarget = useMemo(
      () =>
        showNotInterested &&
        !isBulkMode &&
        !!user &&
        !isGuest &&
        mediaItem &&
        (mediaItem.media_type === 'movie' || mediaItem.media_type === 'tv')
          ? { ...mediaItem, media_type: mediaItem.media_type }
          : null,
      [isBulkMode, isGuest, mediaItem, showNotInterested, user]
    );
    const { isHidden } = useNotInterested();
    const hideTitle = useHideTitle();
    const unhideTitle = useUnhideTitle();
    const isTargetHidden = notInterestedTarget
      ? isHidden(notInterestedTarget.media_type, notInterestedTarget.id)
      : false;

    const addMutation = useAddToList();
    const removeMutation = useRemoveFromList();
    const deleteMutation = useDeleteList();

    const reconcileListQueries = useCallback(async () => {
      if (!userId) return;

      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ['lists', userId],
          refetchType: 'active',
        }),
        queryClient.invalidateQueries({
          queryKey: [LIST_MEMBERSHIP_INDEX_QUERY_KEY, userId],
          refetchType: 'active',
        }),
      ]);
    }, [queryClient, userId]);

    const singleMembership = useMemo<Record<string, boolean>>(() => {
      if (isBulkMode || !mediaItem || !lists) return {};

      const membership: Record<string, boolean> = {};
      lists.forEach((list) => {
        if (hasListItemByRef(list.items, mediaItem)) {
          membership[list.id] = true;
        }
      });

      return membership;
    }, [isBulkMode, lists, mediaItem]);

    // Pre-compute item counts once when lists change (not on every render)
    const listsWithCounts = useMemo<ListWithCount[]>(() => {
      if (!lists) return [];

      const filteredLists =
        isBulkMode && sourceListId
          ? lists.filter((list) => list.id !== sourceListId)
          : mediaItem
            ? // Only lists that can take this entry (episodes: Should Watch and custom lists),
              // plus any list already holding it, so it can still be taken out of that one.
              lists.filter(
                (list) =>
                  canListHoldEntry(list.id, mediaItem.media_type) || singleMembership[list.id]
              )
            : lists;

      return filteredLists.map((list) => ({
        ...list,
        itemCount: list.items ? Object.keys(list.items).length : 0,
      }));
    }, [isBulkMode, lists, mediaItem, singleMembership, sourceListId]);

    const filteredListsWithCounts = useMemo<ListWithCount[]>(() => {
      const normalizedQuery = searchQuery.trim().toLowerCase();
      if (!normalizedQuery) return listsWithCounts;

      return listsWithCounts.filter((list) => list.name.toLowerCase().includes(normalizedQuery));
    }, [listsWithCounts, searchQuery]);

    // Tick02Icon if there are unsaved changes
    const hasChanges = useMemo(() => {
      if (isBulkMode) {
        return Object.values(pendingSelections).some(Boolean);
      }

      return Object.keys(pendingSelections).some((listId) => {
        const originalMembership = !!initialMembershipRef.current[listId];
        return pendingSelections[listId] !== originalMembership;
      });
    }, [isBulkMode, pendingSelections]);
    const isSaveDisabled = !hasChanges || isSaving || !!deletingListId;

    useImperativeHandle(ref, () => ({
      present: async () => {
        wasBulkSessionRef.current = isBulkMode;
        didCompleteRef.current = false;

        if (isBulkMode) {
          initialMembershipRef.current = {};
          setPendingSelections({});
        } else {
          initialMembershipRef.current = { ...singleMembership };
          setPendingSelections({ ...singleMembership });
        }

        setSuccessMessage(null);
        setOperationError(null);
        setIsSaving(false);
        setSearchQuery('');
        resetListHeight();
        await sheetRef.current?.present();
      },
      dismiss: async () => {
        await sheetRef.current?.dismiss();
      },
    }));

    const handleNotInterestedPress = useCallback(() => {
      if (!notInterestedTarget) return;

      const mediaType = notInterestedTarget.media_type;
      const mediaId = notInterestedTarget.id;
      const entry = {
        id: mediaId,
        media_type: mediaType,
        title: notInterestedTarget.title || notInterestedTarget.name || '',
        poster_path: notInterestedTarget.poster_path ?? null,
        release_date: notInterestedTarget.release_date || notInterestedTarget.first_air_date || '',
      };
      const showError = (error: Error) =>
        onShowToast?.(
          error instanceof NotInterestedLimitError
            ? t('notInterested.limitReached', { count: NOT_INTERESTED_MAX_ENTRIES })
            : t('notInterested.saveFailed')
        );
      // Screens may unmount the sheet once it closes, and React Query skips per-call callbacks
      // after unmount, so catch the promise to always report a failure.
      const hide = () => {
        hideTitle.mutateAsync(entry).catch(showError);
      };
      const unhide = () => {
        unhideTitle.mutateAsync({ mediaType, mediaId }).catch(showError);
      };

      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      void sheetRef.current?.dismiss();

      if (isTargetHidden) {
        unhide();
        onShowToast?.(t('notInterested.unhiddenToast'), {
          label: t('notInterested.undo'),
          onPress: hide,
        });
      } else {
        hide();
        onShowToast?.(t('notInterested.hiddenToast'), {
          label: t('notInterested.undo'),
          onPress: unhide,
        });
      }
    }, [hideTitle, isTargetHidden, notInterestedTarget, onShowToast, t, unhideTitle]);

    const handleDismiss = useCallback(() => {
      // Don't reset state if we're transitioning to the create list modal
      if (isTransitioningToCreateRef.current) {
        isTransitioningToCreateRef.current = false;
        return;
      }
      // Reset pending selections on dismiss (discard changes silently)
      setPendingSelections({});
      initialMembershipRef.current = {};
      setOperationError(null);
      setIsSaving(false);
      setSearchQuery('');
      onDismiss?.();

      // For bulk mode sessions, dismissing the modal is treated as ending the selection flow.
      // For non-bulk sessions, only fire completion callback after successful save.
      if (didCompleteRef.current || wasBulkSessionRef.current) {
        onComplete?.();
      }

      didCompleteRef.current = false;
      wasBulkSessionRef.current = false;
    }, [onComplete, onDismiss]);

    // Error handler for mutations
    const handleMutationError = useCallback(
      (error: Error) => {
        console.error('List operation failed:', error);

        if (error.message.includes('LimitReached')) {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
          Alert.alert(
            t('library.limitReachedTitle'),
            `${error.message}\n\n${t('library.limitReachedUpgradeMessage')}`,
            [
              { text: t('common.cancel'), style: 'cancel' },
              {
                text: t('profile.upgradeToPremium'),
                style: 'default',
                onPress: () => {
                  sheetRef.current?.dismiss();
                  router.push('/premium');
                },
              },
            ]
          );
          // Don't set operation error text if we show alert, to avoid clutter
          return;
        }

        setOperationError(error.message || t('errors.saveFailed'));
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      },
      [router, t]
    );

    // Toggle local state only (no Firebase operations)
    const handleToggleList = (listId: string) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      setOperationError(null);

      setPendingSelections((prev) => ({
        ...prev,
        [listId]: !prev[listId],
      }));
    };

    const handleSingleSave = useCallback(async () => {
      if (!mediaItem || !listsWithCounts.length) return;

      const changedLists = listsWithCounts.filter((list) => {
        const wasInList = !!initialMembershipRef.current[list.id];
        const isNowInList = !!pendingSelections[list.id];
        return wasInList !== isNowInList;
      });

      if (changedLists.length === 0) {
        await sheetRef.current?.dismiss();
        return;
      }

      maybeWarnTraktManagedListEdit(
        isTraktConnected,
        changedLists.map((list) => list.id),
        onShowToast,
        t('trakt.localListEditWarning')
      );

      setIsSaving(true);
      setOperationError(null);

      let totalOperations = 0;
      let failedOperations = 0;
      let firstError: Error | null = null;
      // What this save changed, so Undo can put it back exactly.
      const removedEntries: { listId: string; listName: string; entry: ListMediaItem }[] = [];
      const addedListIds: string[] = [];

      for (const list of changedLists) {
        const wasInList = !!initialMembershipRef.current[list.id];
        const isNowInList = !!pendingSelections[list.id];

        if (wasInList && !isNowInList) {
          totalOperations++;
          const entry = findListItemByRef(list.items, toListItemRef(mediaItem));
          try {
            await removeMutation.mutateAsync({
              listId: list.id,
              item: toListItemRef(mediaItem),
            });
            if (entry) removedEntries.push({ listId: list.id, listName: list.name, entry });
          } catch (error) {
            failedOperations++;
            if (!firstError) {
              firstError = error instanceof Error ? error : new Error(t('errors.saveFailed'));
            }
          }
        } else if (!wasInList && isNowInList) {
          totalOperations++;
          try {
            await addMutation.mutateAsync({ listId: list.id, mediaItem, listName: list.name });
            addedListIds.push(list.id);
          } catch (error) {
            failedOperations++;
            if (!firstError) {
              firstError = error instanceof Error ? error : new Error(t('errors.saveFailed'));
            }
          }
        }
      }

      await reconcileListQueries();

      if (failedOperations === 0) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        if (onShowToast) {
          // Undo takes it back out of the lists it went into, and puts it back (with its old
          // date and place) in the lists it left.
          const itemRef = toListItemRef(mediaItem);
          const undo = async () => {
            try {
              for (const listId of addedListIds) {
                await listService.removeFromList(listId, itemRef);
              }
              for (const { listId, listName, entry } of removedEntries) {
                const { addedAt, ...item } = entry;
                await listService.addToList(listId, item, listName, { addedAt });
              }
            } finally {
              await reconcileListQueries();
            }
          };
          onShowToast(
            t('library.listsUpdated'),
            removedEntries.length + addedListIds.length > 0
              ? {
                  label: t('common.undo'),
                  onPress: () => {
                    undo().catch((error) => {
                      console.error('[AddToListModal] Undo failed', error);
                      onShowToast(t('common.undoFailed'));
                    });
                  },
                }
              : undefined
          );
        }
        didCompleteRef.current = true;
        await sheetRef.current?.dismiss();
      } else if (failedOperations < totalOperations) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        setOperationError(
          t('library.changesFailedToSave', { failed: failedOperations, total: totalOperations })
        );
        setIsSaving(false);
      } else {
        handleMutationError(firstError ?? new Error(t('errors.saveFailed')));
        setIsSaving(false);
      }
    }, [
      addMutation,
      handleMutationError,
      isTraktConnected,
      listsWithCounts,
      mediaItem,
      onShowToast,
      pendingSelections,
      reconcileListQueries,
      removeMutation,
      t,
    ]);

    const handleBulkSave = useCallback(async () => {
      if (!sourceListId || bulkMediaItems.length === 0 || !listsWithCounts.length) return;

      const targetLists = listsWithCounts.filter((list) => !!pendingSelections[list.id]);
      if (targetLists.length === 0) return;

      maybeWarnTraktManagedListEdit(
        isTraktConnected,
        [...targetLists.map((list) => list.id), bulkAddMode === 'copy' ? null : sourceListId],
        onShowToast,
        t('trakt.localListEditWarning')
      );

      setIsSaving(true);
      setOperationError(null);

      let totalOperations = 0;
      let failedOperations = 0;
      let skippedEpisodes = 0;
      let firstError: Error | null = null;

      for (const selectedMedia of bulkMediaItems) {
        let itemHadAddFailure = false;
        // Whether the item is now in at least one target list. An item no target can take
        // (an episode moved only to lists like Already Watched) stays in its source list.
        let isInSomeTarget = false;
        // Whether a chosen list couldn't take the item (an episode and Already Watched).
        let wasSkippedForSomeTarget = false;

        for (const targetList of targetLists) {
          if (!canListHoldEntry(targetList.id, selectedMedia.media_type)) {
            wasSkippedForSomeTarget = true;
            continue;
          }
          isInSomeTarget = true;
          const alreadyInTargetList = hasListItemByRef(targetList.items, selectedMedia);
          if (alreadyInTargetList) continue;

          totalOperations++;

          try {
            await addMutation.mutateAsync({
              listId: targetList.id,
              mediaItem: selectedMedia,
              listName: targetList.name,
            });
          } catch (error) {
            failedOperations++;
            itemHadAddFailure = true;
            if (!firstError) {
              firstError = error instanceof Error ? error : new Error(t('errors.saveFailed'));
            }
          }
        }

        if (wasSkippedForSomeTarget) {
          skippedEpisodes += 1;
        }

        if (!isInSomeTarget) {
          continue;
        }

        if (itemHadAddFailure) {
          continue;
        }

        if (bulkAddMode === 'copy') {
          continue;
        }

        totalOperations++;

        try {
          await removeMutation.mutateAsync({
            listId: sourceListId,
            item: toListItemRef(selectedMedia),
          });
        } catch (error) {
          failedOperations++;
          if (!firstError) {
            firstError = error instanceof Error ? error : new Error(t('errors.saveFailed'));
          }
        }
      }

      await reconcileListQueries();

      if (failedOperations === 0) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        onShowToast?.(
          skippedEpisodes > 0
            ? t('library.episodesSkipped', { count: skippedEpisodes })
            : t('library.listsUpdated')
        );
        didCompleteRef.current = true;
        await sheetRef.current?.dismiss();
        return;
      }

      if (failedOperations < totalOperations) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        setOperationError(
          t('library.changesFailedToSave', { failed: failedOperations, total: totalOperations })
        );
        setIsSaving(false);
        return;
      }

      handleMutationError(firstError ?? new Error(t('errors.saveFailed')));
      setIsSaving(false);
    }, [
      addMutation,
      bulkAddMode,
      bulkMediaItems,
      handleMutationError,
      isTraktConnected,
      listsWithCounts,
      onShowToast,
      pendingSelections,
      reconcileListQueries,
      removeMutation,
      sourceListId,
      t,
    ]);

    const handleSave = useCallback(async () => {
      if (!user || isGuest) {
        requireAccount();
        return;
      }

      if (isBulkMode) {
        await handleBulkSave();
        return;
      }

      await handleSingleSave();
    }, [handleBulkSave, handleSingleSave, isBulkMode, isGuest, requireAccount, user]);

    const handleDeleteList = (listId: string, listName: string) => {
      if (deletingListIdRef.current) return;

      if (isDefaultList(listId)) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        Alert.alert(t('library.cannotDeleteTitle'), t('library.cannotDeleteDefaultLists'), [
          { text: t('common.ok') },
        ]);
        return;
      }

      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      Alert.alert(t('library.deleteList'), t('library.deleteListConfirmMessage', { listName }), [
        {
          text: t('common.cancel'),
          style: 'cancel',
        },
        {
          text: t('common.delete'),
          style: 'destructive',
          onPress: async () => {
            if (deletingListIdRef.current) return;
            deletingListIdRef.current = listId;
            setDeletingListId(listId);
            try {
              maybeWarnTraktManagedListEdit(
                isTraktConnected,
                [listId],
                onShowToast,
                t('trakt.localListEditWarning')
              );
              await deleteMutation.mutateAsync(listId);
              setPendingSelections((prev) => {
                const updated = { ...prev };
                delete updated[listId];
                return updated;
              });
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              if (onShowToast) {
                onShowToast(t('library.listDeleted'));
              }
            } catch (error) {
              console.error('Failed to delete list:', error);
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
              Alert.alert(
                t('common.error'),
                error instanceof Error ? error.message : t('errors.deleteFailed')
              );
            } finally {
              deletingListIdRef.current = null;
              setDeletingListId(null);
            }
          },
        },
      ]);
    };

    const handleCreateCustomListPress = async () => {
      if (!user || isGuest) {
        requireAccount();
        return;
      }

      isTransitioningToCreateRef.current = true;
      await sheetRef.current?.dismiss();
      await createListModalRef.current?.present();
    };

    const handleListCreated = async (listId: string, listName: string) => {
      if (isBulkMode) {
        setPendingSelections((prev) => ({
          ...prev,
          [listId]: true,
        }));
        setSuccessMessage(t('library.listCreated'));
        await sheetRef.current?.present();
        return;
      }

      if (!mediaItem) {
        await sheetRef.current?.present();
        return;
      }

      try {
        await addMutation.mutateAsync({ listId, mediaItem, listName });
        initialMembershipRef.current[listId] = true;
        setPendingSelections((prev) => ({
          ...prev,
          [listId]: true,
        }));
        setSuccessMessage(t('library.addedToList', { list: listName }));
      } catch (error) {
        handleMutationError(error instanceof Error ? error : new Error(t('errors.saveFailed')));
      } finally {
        try {
          await reconcileListQueries();
        } catch (error) {
          console.error('Failed to reconcile list queries after list creation:', error);
        }
      }

      await sheetRef.current?.present();
    };

    const handleCreateListCancelled = async () => {
      await sheetRef.current?.present();
    };

    return (
      <>
        <TrueSheet
          ref={sheetRef}
          detents={['auto']}
          keyboardMode="pan"
          cornerRadius={BORDER_RADIUS.l}
          backgroundColor={COLORS.surface}
          onDidDismiss={handleDismiss}
          grabber={true}
        >
          <GestureHandlerRootView
            style={[modalSheetStyles.content, styles.content, { width }]}
            onLayout={onContentLayout}
          >
            <View style={modalHeaderStyles.header}>
              {entrySummary ? (
                <View style={styles.headerText}>
                  <Text style={modalHeaderStyles.title}>{bulkHeaderTitle}</Text>
                  <Text
                    style={styles.entrySummary}
                    numberOfLines={1}
                    ellipsizeMode="tail"
                    testID="add-to-list-entry-summary"
                  >
                    {entrySummary}
                  </Text>
                </View>
              ) : (
                <Text style={modalHeaderStyles.title}>{bulkHeaderTitle}</Text>
              )}
              {isBulkMode && (
                <Text style={styles.subtitle}>
                  {t('library.selectedItemsCount', { count: bulkMediaItems.length })}
                </Text>
              )}
            </View>

            {successMessage && (
              <View style={styles.successBanner}>
                <Text style={styles.successBannerText}>{successMessage}</Text>
              </View>
            )}

            {(operationError || listsError) && (
              <View style={styles.errorBanner}>
                <Text style={styles.errorBannerText}>
                  {operationError ||
                    (listsError instanceof Error ? listsError.message : t('errors.loadingFailed'))}
                </Text>
              </View>
            )}

            {!isLoadingLists && listsWithCounts.length > 0 && (
              <View style={styles.searchContainer}>
                <AppIcon icon={Search01Icon} size={18} color={COLORS.textSecondary} />
                <TextInput
                  style={styles.searchInput}
                  placeholder={t('library.searchListPlaceholder')}
                  placeholderTextColor={COLORS.textSecondary}
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  editable={!isSaving}
                  autoCapitalize="none"
                  autoCorrect={false}
                  returnKeyType="search"
                  testID="add-to-list-search-input"
                />
                {searchQuery.length > 0 && (
                  <Pressable
                    onPress={() => setSearchQuery('')}
                    disabled={isSaving}
                    hitSlop={8}
                    testID="add-to-list-clear-search-button"
                  >
                    <AppIcon icon={Cancel01Icon} size={18} color={COLORS.textSecondary} />
                  </Pressable>
                )}
              </View>
            )}

            {isLoadingLists ? (
              <ActivityIndicator size="large" color={accentColor} style={styles.loader} />
            ) : (
              <FlatList
                ref={listRef}
                data={filteredListsWithCounts}
                keyExtractor={(item) => item.id}
                style={listStyle}
                onLayout={onListLayout}
                onContentSizeChange={onListContentSizeChange}
                showsVerticalScrollIndicator
                nestedScrollEnabled={true}
                keyboardShouldPersistTaps="handled"
                ListEmptyComponent={
                  searchQuery.trim() ? (
                    <Text style={styles.emptySearchText}>{t('common.noResults')}</Text>
                  ) : null
                }
                renderItem={({ item: list }) => (
                  <ListItemRow
                    list={list}
                    isSelected={!!pendingSelections[list.id]}
                    isSaving={isSaving}
                    isDeleting={deletingListId === list.id}
                    onToggle={handleToggleList}
                    onDelete={handleDeleteList}
                    allowDelete={!isBulkMode}
                  />
                )}
              />
            )}

            <View style={styles.actionRow}>
              <Pressable
                style={[
                  styles.actionButton,
                  { backgroundColor: accentColor },
                  isSaveDisabled && styles.buttonDisabled,
                ]}
                onPress={handleSave}
                disabled={isSaveDisabled}
                testID="add-to-list-save-button"
              >
                {isSaving ? (
                  <ActivityIndicator size="small" color={COLORS.white} />
                ) : (
                  <>
                    <AppIcon icon={Tick02Icon} size={20} color={COLORS.white} />
                    <Text style={styles.actionButtonText} numberOfLines={1}>
                      {t('common.save')}
                    </Text>
                  </>
                )}
              </Pressable>

              <Pressable
                style={[
                  styles.actionButton,
                  { backgroundColor: accentColor },
                  isSaving && styles.buttonDisabled,
                ]}
                onPress={handleCreateCustomListPress}
                disabled={isSaving}
                testID="add-to-list-create-list-button"
              >
                <AppIcon icon={PlusSignIcon} size={20} color={COLORS.white} />
                <Text style={styles.actionButtonText} numberOfLines={1}>
                  {t('library.createList')}
                </Text>
              </Pressable>
            </View>

            <Pressable
              style={[styles.manageListsButton, isSaving && styles.buttonDisabled]}
              onPress={() => {
                sheetRef.current?.dismiss();
                router.push('/manage-lists');
              }}
              disabled={isSaving}
            >
              <AppIcon icon={Settings02Icon} size={20} color={COLORS.textSecondary} />
              <Text style={styles.manageListsText}>{t('library.manageLists')}</Text>
            </Pressable>

            {notInterestedTarget && (
              // Styled like Manage Lists; the description moves to the screen-reader hint, and the
              // toast after tapping says what happened.
              <Pressable
                style={[styles.manageListsButton, isSaving && styles.buttonDisabled]}
                onPress={handleNotInterestedPress}
                disabled={isSaving}
                accessibilityRole="button"
                accessibilityLabel={
                  isTargetHidden ? t('notInterested.unhideAction') : t('notInterested.action')
                }
                accessibilityHint={
                  isTargetHidden ? t('notInterested.unhideHint') : t('notInterested.actionHint')
                }
                testID="add-to-list-not-interested-button"
              >
                <AppIcon
                  icon={isTargetHidden ? ViewIcon : ViewOffSlashIcon}
                  size={20}
                  color={COLORS.textSecondary}
                />
                {/* Long translations of "Show in recommendations again" wrap rather than truncate. */}
                <Text style={styles.notInterestedText} numberOfLines={2}>
                  {isTargetHidden ? t('notInterested.unhideAction') : t('notInterested.action')}
                </Text>
              </Pressable>
            )}
          </GestureHandlerRootView>
        </TrueSheet>

        <CreateListModal
          ref={createListModalRef}
          onSuccess={handleListCreated}
          onCancel={handleCreateListCancelled}
        />
      </>
    );
  }
);

AddToListModal.displayName = 'AddToListModal';

export default AddToListModal;

const styles = StyleSheet.create({
  loader: {
    padding: SPACING.xl,
  },
  subtitle: {
    fontSize: FONT_SIZE.s,
    color: COLORS.textSecondary,
  },
  headerText: {
    flex: 1,
    minWidth: 0,
  },
  entrySummary: {
    marginTop: SPACING.xs,
    fontSize: FONT_SIZE.s,
    color: COLORS.textSecondary,
  },
  content: {
    paddingBottom: SPACING.l,
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.s,
    backgroundColor: COLORS.surfaceLight,
    borderRadius: BORDER_RADIUS.m,
    paddingHorizontal: SPACING.m,
    marginBottom: SPACING.s,
  },
  searchInput: {
    flex: 1,
    color: COLORS.text,
    fontSize: FONT_SIZE.m,
    paddingVertical: SPACING.m,
  },
  emptySearchText: {
    color: COLORS.textSecondary,
    fontSize: FONT_SIZE.m,
    textAlign: 'center',
    paddingVertical: SPACING.xl,
  },
  listItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: SPACING.m,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.surfaceLight,
  },
  listItemDeleting: {
    opacity: 0.5,
  },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: COLORS.textSecondary,
    marginRight: SPACING.m,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listName: {
    fontSize: FONT_SIZE.m,
    color: COLORS.text,
    flex: 1,
  },
  listIcon: {
    marginRight: SPACING.m,
  },
  itemCount: {
    fontSize: FONT_SIZE.s,
    color: COLORS.textSecondary,
    marginLeft: SPACING.s,
  },
  // Save and Create List share a row; Manage Lists stays full width under it.
  actionRow: {
    flexDirection: 'row',
    gap: SPACING.s,
    marginTop: SPACING.m,
  },
  actionButton: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.s,
    paddingVertical: SPACING.m,
    paddingHorizontal: SPACING.s,
    borderRadius: BORDER_RADIUS.m,
  },
  actionButtonText: {
    flexShrink: 1,
    color: COLORS.white,
    fontSize: FONT_SIZE.m,
    fontFamily: FONT_FAMILY.semiBold,
  },
  manageListsButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: SPACING.s,
    padding: SPACING.m,
    gap: SPACING.s,
    backgroundColor: COLORS.surfaceLight,
    borderRadius: BORDER_RADIUS.m,
  },
  manageListsText: {
    color: COLORS.textSecondary,
    fontSize: FONT_SIZE.m,
    fontFamily: FONT_FAMILY.semiBold,
  },
  notInterestedText: {
    flexShrink: 1,
    textAlign: 'center',
    color: COLORS.textSecondary,
    fontSize: FONT_SIZE.m,
    fontFamily: FONT_FAMILY.semiBold,
  },
  errorBanner: {
    backgroundColor: COLORS.error,
    padding: SPACING.m,
    borderRadius: BORDER_RADIUS.m,
    marginBottom: SPACING.m,
  },
  errorBannerText: {
    color: COLORS.white,
    fontSize: FONT_SIZE.s,
    textAlign: 'center',
  },
  successBanner: {
    backgroundColor: COLORS.success,
    padding: SPACING.m,
    borderRadius: BORDER_RADIUS.m,
    marginBottom: SPACING.m,
  },
  successBannerText: {
    color: COLORS.white,
    fontSize: FONT_SIZE.s,
    textAlign: 'center',
    fontFamily: FONT_FAMILY.semiBold,
  },
  buttonDisabled: {
    opacity: 0.5,
  },
});
