import { CustomDatePicker } from '@/src/components/CustomDatePicker';
import { BORDER_RADIUS, COLORS, FONT_FAMILY, FONT_SIZE, SPACING } from '@/src/constants/theme';
import { FlashList } from '@shopify/flash-list';
import * as Haptics from 'expo-haptics';
import { AppIcon } from '@/src/components/ui/AppIcon';
import { Calendar03Icon, Delete02Icon, PencilEdit01Icon } from '@hugeicons/core-free-icons';
import React, { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Modal, StyleSheet, Text, TouchableWithoutFeedback, View } from 'react-native';
import { Pressable } from 'react-native-gesture-handler';

/**
 * Returns the ordinal suffix for a number (e.g., 1 -> "1st", 2 -> "2nd", 3 -> "3rd")
 */
function getOrdinalSuffix(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

/** One watch in the list: a movie watch, or an episode's first watch or rewatch. */
export interface WatchHistoryEntry {
  id: string;
  watchedAt: Date;
}

interface WatchHistoryItemProps {
  instance: WatchHistoryEntry;
  watchNumber: number; // 1-based index (1st, 2nd, etc.)
  /** Message for the delete confirmation (defaults to the generic one). */
  deleteConfirmMessage?: string;
  onDelete?: (instanceId: string) => void;
  onEdit?: (instance: WatchHistoryEntry) => void;
}

function WatchHistoryItem({
  instance,
  watchNumber,
  deleteConfirmMessage,
  onDelete,
  onEdit,
}: WatchHistoryItemProps) {
  const { t, i18n } = useTranslation();

  const formattedDate = instance.watchedAt.toLocaleDateString(i18n.language, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

  const ordinalLabel = `${getOrdinalSuffix(watchNumber)} ${t('watched.watch')}`;

  const handleDelete = useCallback(() => {
    if (onDelete) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      Alert.alert(t('common.delete'), deleteConfirmMessage ?? t('watched.deleteWatchConfirm'), [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.delete'),
          style: 'destructive',
          onPress: () => onDelete(instance.id),
        },
      ]);
    }
  }, [deleteConfirmMessage, instance.id, onDelete, t]);

  const handleEdit = useCallback(() => {
    if (onEdit) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      onEdit(instance);
    }
  }, [instance, onEdit]);

  return (
    <View style={styles.itemContainer}>
      <View style={styles.itemContent}>
        <Text style={styles.ordinalText}>{ordinalLabel}</Text>
        <View style={styles.dateRow}>
          <AppIcon icon={Calendar03Icon} size={16} color={COLORS.textSecondary} />
          <Text style={styles.dateText}>{formattedDate}</Text>
        </View>
      </View>
      <View style={styles.actionButtons}>
        {onEdit && (
          <Pressable
            onPress={handleEdit}
            style={styles.actionButton}
            accessibilityLabel={t('watched.editWatchDate')}
          >
            <AppIcon icon={PencilEdit01Icon} size={20} color={COLORS.textSecondary} />
          </Pressable>
        )}
        {onDelete && (
          <Pressable
            onPress={handleDelete}
            style={styles.actionButton}
            accessibilityLabel={t('common.delete')}
          >
            <AppIcon icon={Delete02Icon} size={20} color={COLORS.error} />
          </Pressable>
        )}
      </View>
    </View>
  );
}

interface WatchHistoryListProps {
  instances: WatchHistoryEntry[];
  /**
   * Confirmation shown when deleting the only watch left, for lists where that does more than
   * remove a date (an episode becomes unwatched).
   */
  lastWatchDeleteMessage?: string;
  onDeleteInstance?: (instanceId: string) => void;
  onEditInstance?: (instanceId: string, newDate: Date) => void;
  isLoading?: boolean;
}

export function WatchHistoryList({
  instances,
  lastWatchDeleteMessage,
  onDeleteInstance,
  onEditInstance,
  isLoading,
}: WatchHistoryListProps) {
  const { t } = useTranslation();

  // State for the date picker modal
  const [editingInstance, setEditingInstance] = useState<WatchHistoryEntry | null>(null);

  // Instances are sorted newest first, so we need to reverse the numbering
  // First watch is the oldest, last watch is the newest
  const totalCount = instances.length;

  const handleEditPress = useCallback((instance: WatchHistoryEntry) => {
    setEditingInstance(instance);
  }, []);

  const handleDateSelect = useCallback(
    (date: Date) => {
      if (editingInstance && onEditInstance) {
        onEditInstance(editingInstance.id, date);
      }
      setEditingInstance(null);
    },
    [editingInstance, onEditInstance]
  );

  const handleCancelEdit = useCallback(() => {
    setEditingInstance(null);
  }, []);

  const renderItem = useCallback(
    ({ item, index }: { item: WatchHistoryEntry; index: number }) => (
      <WatchHistoryItem
        instance={item}
        watchNumber={totalCount - index} // Reverse: newest shows highest number
        deleteConfirmMessage={totalCount === 1 ? lastWatchDeleteMessage : undefined}
        onDelete={onDeleteInstance}
        onEdit={onEditInstance ? handleEditPress : undefined}
      />
    ),
    [onDeleteInstance, onEditInstance, handleEditPress, totalCount, lastWatchDeleteMessage]
  );

  if (instances.length === 0 && !isLoading) {
    return (
      <View style={styles.emptyContainer}>
        <Text style={styles.emptyText}>{t('watched.noWatchHistory')}</Text>
      </View>
    );
  }

  return (
    <>
      <FlashList
        data={instances}
        renderItem={renderItem}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
      />

      {/* Date Picker Modal */}
      <Modal
        visible={!!editingInstance}
        transparent
        animationType="fade"
        onRequestClose={handleCancelEdit}
      >
        <TouchableWithoutFeedback onPress={handleCancelEdit}>
          <View style={styles.modalOverlay}>
            <TouchableWithoutFeedback>
              <View style={styles.modalContent}>
                <Text style={styles.modalTitle}>{t('watched.editWatchedTime')}</Text>
                <CustomDatePicker
                  selectedDate={editingInstance?.watchedAt}
                  onDateSelect={handleDateSelect}
                  onCancel={handleCancelEdit}
                />
              </View>
            </TouchableWithoutFeedback>
          </View>
        </TouchableWithoutFeedback>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  listContent: {
    padding: SPACING.m,
  },
  itemContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderRadius: BORDER_RADIUS.m,
    padding: SPACING.m,
    marginBottom: SPACING.s,
  },
  itemContent: {
    flex: 1,
    gap: SPACING.xs,
  },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.s,
  },
  dateText: {
    fontSize: FONT_SIZE.m,
    fontFamily: FONT_FAMILY.medium,
    color: COLORS.textSecondary,
    flexShrink: 1, // wrap within its row instead of pushing siblings off
  },
  ordinalText: {
    fontSize: FONT_SIZE.l,
    fontFamily: FONT_FAMILY.semiBold,
    color: COLORS.text,
  },
  actionButtons: {
    flexDirection: 'column',
    gap: SPACING.s,
  },
  actionButton: {
    padding: SPACING.s,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.xl,
  },
  emptyText: {
    fontSize: FONT_SIZE.m,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.m,
  },
  modalContent: {
    width: '100%',
    maxWidth: 400,
  },
  modalTitle: {
    fontSize: FONT_SIZE.l,
    fontFamily: FONT_FAMILY.semiBold,
    color: COLORS.text,
    textAlign: 'center',
    backgroundColor: COLORS.surface,
    paddingTop: SPACING.m,
    paddingBottom: SPACING.s,
    paddingHorizontal: SPACING.m,
    borderTopLeftRadius: BORDER_RADIUS.l,
    borderTopRightRadius: BORDER_RADIUS.l,
  },
});
