import { getImageUrl } from '@/src/api/tmdb';
import ListActionsModal, {
  type ListAction,
  type ListActionsModalRef,
} from '@/src/components/ListActionsModal';
import { CUSTOM_ORDER_SORT_STATE } from '@/src/components/MediaSortModal';
import { AppIcon } from '@/src/components/ui/AppIcon';
import { FullScreenLoading } from '@/src/components/ui/FullScreenLoading';
import Toast, { type ToastRef } from '@/src/components/ui/Toast';
import { BORDER_RADIUS, COLORS, FONT_FAMILY, FONT_SIZE, SPACING } from '@/src/constants/theme';
import { useAccentColor } from '@/src/context/AccentColorProvider';
import { useAuth } from '@/src/context/auth';
import { LIST_MEMBERSHIP_INDEX_QUERY_KEY } from '@/src/constants/queryKeys';
import { useLists } from '@/src/hooks/useLists';
import { usePosterOverrides } from '@/src/hooks/usePosterOverrides';
import { rememberListSort } from '@/src/hooks/useRememberedListSort';
import { listService, type ListMediaItem, type UserList } from '@/src/services/ListService';
import { modalHeaderStyles, modalLayoutStyles } from '@/src/styles/modalStyles';
import { getListEntryDisplay } from '@/src/utils/listEntryDisplay';
import { getListItemKey } from '@/src/utils/listItemKeys';
import {
  hasManualOrder,
  orderByBaseline,
  planFirstMove,
  planMove,
  REORDER_DRAG_LIMIT,
  sortByCustomOrder,
  type PositionUpdate,
} from '@/src/utils/listOrder';
import { getReorderBaseline } from './reorderBaseline';
import {
  ArrowDown01Icon,
  ArrowUp01Icon,
  DragDropVerticalIcon,
  Sorting05Icon,
} from '@hugeicons/core-free-icons';
import { FlashList } from '@shopify/flash-list';
import { useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { Stack, useLocalSearchParams, useNavigation } from 'expo-router';
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Animated, { useAnimatedRef } from 'react-native-reanimated';
import Sortable, { type SortableGridRenderItem } from 'react-native-sortables';

const THUMBNAIL_WIDTH = 40;
/** Rows shown while the screen slides in; the real ones are built once it has. */
const PLACEHOLDER_ROWS = 10;
/** In case the slide-in never reports its end (e.g. no animation). */
const TRANSITION_FALLBACK_MS = 450;
/** TMDB's smallest poster: plenty for a 40pt thumbnail, and light on long lists. */
const THUMBNAIL_SIZE = '/w92';

/**
 * Puts a list in order by hand (see docs/list-custom-order-plan.md). Lists up to
 * REORDER_DRAG_LIMIT items drag; every row also has "Move to…", which is how longer lists
 * (shown in a virtualized list) are reordered. Moves show at once and save in order.
 */
export default function ReorderListScreen() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const listId = String(id);
  const { user } = useAuth();
  const userId = user && !user.isAnonymous ? user.uid : undefined;
  const queryClient = useQueryClient();
  const { data: lists, isLoading } = useLists();
  const toastRef = useRef<ToastRef>(null);
  const moveSheetRef = useRef<ListActionsModalRef>(null);
  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  // By key: a move replaces item objects, so an old reference would no longer be found.
  const [movingKey, setMovingKey] = useState<string | null>(null);
  const [positionPromptVisible, setPositionPromptVisible] = useState(false);
  // Saves run one after another, so a quick second move never overtakes the first.
  const saveQueue = useRef<Promise<unknown>>(Promise.resolve());

  const isReady = useAfterTransition();
  // The order the list screen showed, for a list never ordered by hand. Read once.
  const [baseline] = useState(() => getReorderBaseline(listId));
  const { resolvePosterPath } = usePosterOverrides();

  const list = lists?.find((entry) => entry.id === listId);
  const isManual = useMemo(() => hasManualOrder(Object.values(list?.items ?? {})), [list]);
  const ordered = useMemo(() => {
    const items = Object.values(list?.items ?? {});
    return isManual ? sortByCustomOrder(items) : orderByBaseline(items, baseline);
  }, [baseline, isManual, list]);
  // The first move of a never-ordered list saves the whole order it showed.
  const plan = isManual ? planMove : planFirstMove;

  // Worked out once here, so each row only draws.
  const rows = useMemo<ReorderRowData[]>(
    () =>
      ordered.map((item) => {
        const part = getListEntryDisplay(item, t);
        const posterPath = resolvePosterPath(item.media_type, item.id, item.poster_path);
        return {
          key: getListItemKey(item) ?? String(item.id),
          title: part?.title ?? (item.title || item.name || ''),
          subtitle: part?.label ?? (item.release_date || item.first_air_date || '').slice(0, 4),
          thumbnail: getImageUrl(posterPath ?? null, THUMBNAIL_SIZE),
        };
      }),
    [ordered, resolvePosterPath, t]
  );
  const canDrag = ordered.length <= REORDER_DRAG_LIMIT;
  const indexOfKey = useCallback(
    (key: string | null) => ordered.findIndex((item) => getListItemKey(item) === key),
    [ordered]
  );
  const movingIndex = indexOfKey(movingKey);
  const movingItem = movingIndex >= 0 ? ordered[movingIndex] : null;

  const listsKey = useMemo(() => ['lists', userId] as const, [userId]);

  /** Shows the new positions at once, then saves them; puts the old ones back if that fails. */
  const applyMove = useCallback(
    (updates: PositionUpdate<ListMediaItem>[]) => {
      if (updates.length === 0 || !list) return;
      void Haptics.selectionAsync();
      const previous = queryClient.getQueryData<UserList[]>(listsKey);
      const byKey = new Map(updates.map(({ item, position }) => [getListItemKey(item), position]));

      queryClient.setQueryData<UserList[]>(listsKey, (current) =>
        current?.map((entry) => {
          if (entry.id !== listId) return entry;
          const items = { ...entry.items };
          Object.entries(items).forEach(([key, item]) => {
            const position = byKey.get(getListItemKey(item));
            if (position !== undefined) items[key] = { ...item, position };
          });
          return { ...entry, items };
        })
      );

      const writes = updates.flatMap(({ item, position }) => {
        const key = getListItemKey(item);
        if (!key) return [];
        return [
          {
            storedKey: list.storedItemKeys?.[key] ?? key,
            page: list.overflowItemPages?.[key] ?? 0,
            position,
          },
        ];
      });

      saveQueue.current = saveQueue.current
        .then(async () => {
          await listService.updateListItemPositions(listId, writes);
          // A list ordered by hand opens in that order from now on.
          await rememberListSort(listId, CUSTOM_ORDER_SORT_STATE);
        })
        .catch((error) => {
          console.error('[ReorderListScreen] Failed to save the order', error);
          if (previous) queryClient.setQueryData(listsKey, previous);
          toastRef.current?.show(t('library.reorderFailed'));
          void queryClient.invalidateQueries({ queryKey: listsKey });
          void queryClient.invalidateQueries({
            queryKey: [LIST_MEMBERSHIP_INDEX_QUERY_KEY, userId],
          });
        });
    },
    [list, listId, listsKey, queryClient, t, userId]
  );

  const moveTo = useCallback(
    (key: string, toIndex: number) => {
      applyMove(plan(ordered, indexOfKey(key), toIndex));
    },
    [applyMove, indexOfKey, ordered, plan]
  );

  const openMoveSheet = useCallback((key: string) => {
    setMovingKey(key);
    void moveSheetRef.current?.present();
  }, []);

  const moveActions = useMemo<ListAction[]>(() => {
    if (!movingKey || movingIndex < 0) return [];
    return [
      {
        id: 'top',
        icon: ArrowUp01Icon,
        label: t('library.moveToTop'),
        onPress: () => moveTo(movingKey, 0),
        disabled: movingIndex === 0,
      },
      {
        id: 'bottom',
        icon: ArrowDown01Icon,
        label: t('library.moveToBottom'),
        onPress: () => moveTo(movingKey, ordered.length - 1),
        disabled: movingIndex === ordered.length - 1,
      },
      {
        id: 'position',
        icon: Sorting05Icon,
        label: t('library.moveToPosition'),
        onPress: () => setPositionPromptVisible(true),
        opensSheet: true,
      },
    ];
  }, [moveTo, movingIndex, movingKey, ordered.length, t]);

  const renderRow = useCallback(
    (row: ReorderRowData, index: number) => (
      <ReorderRow row={row} rank={index + 1} draggable={canDrag} onPress={openMoveSheet} />
    ),
    [canDrag, openMoveSheet]
  );

  const renderSortableItem = useCallback<SortableGridRenderItem<ReorderRowData>>(
    ({ item, index }) => renderRow(item, index),
    [renderRow]
  );

  if (isLoading && !list) {
    return <FullScreenLoading />;
  }

  return (
    <View style={styles.screen} testID="reorder-list-screen">
      <Stack.Screen options={{ title: list?.name ?? t('library.reorderList') }} />
      <Text style={styles.hint}>
        {canDrag ? t('library.reorderHint') : t('library.reorderLongHint')}
      </Text>

      {!isReady ? (
        <PlaceholderRows />
      ) : canDrag ? (
        <Animated.ScrollView ref={scrollRef} contentContainerStyle={styles.content}>
          <Sortable.Grid
            columns={1}
            data={rows}
            keyExtractor={(row) => row.key}
            renderItem={renderSortableItem}
            rowGap={0}
            customHandle
            dragActivationDelay={0}
            hapticsEnabled
            overDrag="none"
            scrollableRef={scrollRef}
            onDragEnd={({ fromIndex, toIndex }) => applyMove(plan(ordered, fromIndex, toIndex))}
          />
        </Animated.ScrollView>
      ) : (
        <FlashList
          data={rows}
          keyExtractor={(row) => row.key}
          renderItem={({ item, index }) => renderRow(item, index)}
          contentContainerStyle={styles.content}
          testID="reorder-long-list"
        />
      )}

      <ListActionsModal
        ref={moveSheetRef}
        title={movingItem?.title || movingItem?.name}
        actions={moveActions}
      />
      <PositionPrompt
        visible={positionPromptVisible}
        count={ordered.length}
        current={movingIndex >= 0 ? movingIndex + 1 : 1}
        onClose={() => setPositionPromptVisible(false)}
        onMove={(position) => {
          setPositionPromptVisible(false);
          if (movingKey) moveTo(movingKey, position - 1);
        }}
      />
      <Toast ref={toastRef} />
    </View>
  );
}

/** What a row shows, worked out once for the whole screen. */
interface ReorderRowData {
  key: string;
  title: string;
  subtitle: string;
  thumbnail: string | null;
}

interface ReorderRowProps {
  row: ReorderRowData;
  rank: number;
  draggable: boolean;
  onPress: (key: string) => void;
}

/** Redraws only when its own row, rank or mode changes (not on every move elsewhere). */
const ReorderRow = memo(function ReorderRow({ row, rank, draggable, onPress }: ReorderRowProps) {
  const { t } = useTranslation();

  return (
    <View style={styles.row} testID="reorder-row">
      <Text style={styles.rank}>{rank}</Text>
      <Pressable
        style={styles.rowBody}
        onPress={() => onPress(row.key)}
        accessibilityRole="button"
        accessibilityHint={t('library.moveToHint')}
        testID="reorder-row-move"
      >
        <View style={styles.thumbnail}>
          {row.thumbnail && (
            <Image
              source={{ uri: row.thumbnail }}
              style={styles.thumbnailImage}
              contentFit="cover"
              recyclingKey={row.key}
              transition={0}
            />
          )}
        </View>
        <View style={styles.rowText}>
          <Text style={styles.title} numberOfLines={1}>
            {row.title}
          </Text>
          {!!row.subtitle && (
            <Text style={styles.subtitle} numberOfLines={1}>
              {row.subtitle}
            </Text>
          )}
        </View>
      </Pressable>
      {draggable && (
        <Sortable.Handle>
          <View
            style={styles.handle}
            accessibilityLabel={t('actionButtons.dragHandle', { name: row.title })}
            testID="reorder-row-handle"
          >
            <AppIcon icon={DragDropVerticalIcon} size={22} color={COLORS.textSecondary} />
          </View>
        </Sortable.Handle>
      )}
    </View>
  );
});

/** Light stand-ins shown while the screen slides in. */
function PlaceholderRows() {
  return (
    <View style={styles.content} testID="reorder-placeholder">
      {Array.from({ length: PLACEHOLDER_ROWS }, (_, index) => (
        <View key={index} style={styles.row}>
          <View style={styles.rankPlaceholder} />
          <View style={[styles.thumbnail, styles.placeholderThumbnail]} />
          <View style={styles.titlePlaceholder} />
        </View>
      ))}
    </View>
  );
}

/**
 * True once the screen has finished sliding in. Building every draggable row during the
 * transition made it stutter, so the rows wait for it (with a fallback, should the end never be
 * reported).
 */
function useAfterTransition(): boolean {
  const navigation = useNavigation();
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    const ready = () => setIsReady(true);
    const timer = setTimeout(ready, TRANSITION_FALLBACK_MS);
    const unsubscribe = navigation.addListener('transitionEnd' as never, ready);
    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, [navigation]);

  return isReady;
}

interface PositionPromptProps {
  visible: boolean;
  count: number;
  current: number;
  onClose: () => void;
  onMove: (position: number) => void;
}

/** Asks for a position from 1 to `count`. */
function PositionPrompt({ visible, count, current, onClose, onMove }: PositionPromptProps) {
  const { t } = useTranslation();
  const { accentColor } = useAccentColor();
  const [text, setText] = useState('');
  const position = Number(text);
  const isValid = Number.isInteger(position) && position >= 1 && position <= count;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      onShow={() => setText(String(current))}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={modalLayoutStyles.container}
      >
        <Pressable style={modalLayoutStyles.backdrop} onPress={onClose} />
        <View style={modalLayoutStyles.card}>
          <Text style={modalHeaderStyles.title}>{t('library.moveToPositionTitle')}</Text>
          <Text style={styles.promptLabel}>{t('library.positionRange', { count })}</Text>
          <TextInput
            style={styles.promptInput}
            value={text}
            onChangeText={setText}
            keyboardType="number-pad"
            autoFocus
            selectTextOnFocus
            selectionColor={accentColor}
            keyboardAppearance="dark"
            returnKeyType="done"
            onSubmitEditing={() => isValid && onMove(position)}
            testID="reorder-position-input"
          />
          <Pressable
            style={[
              styles.promptButton,
              { backgroundColor: accentColor },
              !isValid && styles.disabled,
            ]}
            onPress={() => onMove(position)}
            disabled={!isValid}
            accessibilityRole="button"
            accessibilityState={{ disabled: !isValid }}
            testID="reorder-position-move"
          >
            <Text style={styles.promptButtonText}>{t('library.move')}</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  hint: {
    color: COLORS.textSecondary,
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.s,
    paddingHorizontal: SPACING.l,
    paddingTop: SPACING.m,
    paddingBottom: SPACING.s,
  },
  content: {
    paddingBottom: SPACING.xl,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: SPACING.l,
    paddingRight: SPACING.s,
    paddingVertical: SPACING.xs,
    backgroundColor: COLORS.background,
  },
  rank: {
    width: 32,
    color: COLORS.textSecondary,
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.s,
  },
  rowBody: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.m,
    paddingVertical: SPACING.xs,
  },
  thumbnail: {
    width: THUMBNAIL_WIDTH,
    height: THUMBNAIL_WIDTH * 1.5,
    borderRadius: BORDER_RADIUS.s,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceLight,
  },
  thumbnailImage: {
    width: '100%',
    height: '100%',
  },
  rowText: {
    flex: 1,
  },
  title: {
    color: COLORS.text,
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.m,
  },
  subtitle: {
    color: COLORS.textSecondary,
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.s,
    marginTop: 2,
  },
  handle: {
    padding: SPACING.m,
  },
  rankPlaceholder: {
    width: 18,
    height: 12,
    marginRight: 14,
    borderRadius: 4,
    backgroundColor: COLORS.surfaceLight,
  },
  placeholderThumbnail: {
    marginVertical: SPACING.xs,
  },
  titlePlaceholder: {
    flex: 1,
    height: 14,
    marginLeft: SPACING.m,
    marginRight: SPACING.xl,
    borderRadius: 4,
    backgroundColor: COLORS.surfaceLight,
  },
  promptLabel: {
    color: COLORS.textSecondary,
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.s,
    marginTop: SPACING.m,
  },
  promptInput: {
    marginTop: SPACING.s,
    borderRadius: BORDER_RADIUS.m,
    backgroundColor: COLORS.surfaceLight,
    color: COLORS.text,
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.l,
    paddingHorizontal: SPACING.m,
    paddingVertical: SPACING.s,
  },
  promptButton: {
    marginTop: SPACING.l,
    borderRadius: BORDER_RADIUS.m,
    paddingVertical: SPACING.m,
    alignItems: 'center',
  },
  promptButtonText: {
    color: COLORS.white,
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.m,
  },
  disabled: {
    opacity: 0.5,
  },
});
