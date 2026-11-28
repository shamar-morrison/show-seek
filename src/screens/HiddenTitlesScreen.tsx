/**
 * Hidden titles
 * Everything the user marked Not interested, newest first, each with an Unhide button.
 */
import { getImageUrl, TMDB_IMAGE_SIZES } from '@/src/api/tmdb';
import { EmptyState } from '@/src/components/library/EmptyState';
import { QueryErrorState } from '@/src/components/library/QueryErrorState';
import { FullScreenLoading } from '@/src/components/ui/FullScreenLoading';
import { MediaImage } from '@/src/components/ui/MediaImage';
import Toast, { ToastRef } from '@/src/components/ui/Toast';
import {
  ACTIVE_OPACITY,
  BORDER_RADIUS,
  COLORS,
  FONT_FAMILY,
  FONT_SIZE,
  SPACING,
} from '@/src/constants/theme';
import { useHideTitle, useNotInterested, useUnhideTitle } from '@/src/hooks/useNotInterested';
import { screenStyles } from '@/src/styles/screenStyles';
import { buildNotInterestedKey, type NotInterestedEntry } from '@/src/types/notInterested';
import { ViewOffSlashIcon } from '@hugeicons/core-free-icons';
import { FlashList, ListRenderItemInfo } from '@shopify/flash-list';
import * as Haptics from 'expo-haptics';
import React, { memo, useCallback, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const POSTER_WIDTH = 46;
const POSTER_HEIGHT = POSTER_WIDTH * 1.5;

const keyExtractor = (entry: NotInterestedEntry) =>
  buildNotInterestedKey(entry.media_type, entry.id);

const HiddenTitleRow = memo<{
  entry: NotInterestedEntry;
  onUnhide: (entry: NotInterestedEntry) => void;
}>(({ entry, onUnhide }) => {
  const { t } = useTranslation();
  const year = entry.release_date ? entry.release_date.slice(0, 4) : '';
  const typeLabel = entry.media_type === 'movie' ? t('media.movie') : t('media.tvShow');
  const subtitle = year ? `${typeLabel} · ${year}` : typeLabel;

  return (
    <View style={styles.row} testID={`hidden-title-${keyExtractor(entry)}`}>
      <MediaImage
        source={{ uri: getImageUrl(entry.poster_path, TMDB_IMAGE_SIZES.poster.small) }}
        style={styles.poster}
        contentFit="cover"
        placeholderType={entry.media_type === 'tv' ? 'tv' : 'movie'}
      />
      <View style={styles.rowText}>
        <Text style={styles.title} numberOfLines={2}>
          {entry.title}
        </Text>
        <Text style={styles.subtitle}>{subtitle}</Text>
      </View>
      <TouchableOpacity
        style={styles.unhideButton}
        onPress={() => onUnhide(entry)}
        activeOpacity={ACTIVE_OPACITY}
        accessibilityRole="button"
        accessibilityLabel={`${t('notInterested.unhide')}: ${entry.title}`}
        testID={`hidden-title-unhide-${keyExtractor(entry)}`}
      >
        <Text style={styles.unhideText}>{t('notInterested.unhide')}</Text>
      </TouchableOpacity>
    </View>
  );
});

HiddenTitleRow.displayName = 'HiddenTitleRow';

export default function HiddenTitlesScreen() {
  const { t } = useTranslation();
  const { items, isLoading, error, refetch } = useNotInterested();
  const hideTitle = useHideTitle();
  const unhideTitle = useUnhideTitle();
  const toastRef = useRef<ToastRef>(null);

  const entries = useMemo(
    () => Object.values(items).sort((a, b) => b.hiddenAt - a.hiddenAt),
    [items]
  );

  const handleUnhide = useCallback(
    (entry: NotInterestedEntry) => {
      const showError = () => toastRef.current?.show(t('notInterested.saveFailed'));
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      unhideTitle.mutateAsync({ mediaType: entry.media_type, mediaId: entry.id }).catch(showError);
      toastRef.current?.show(t('notInterested.unhiddenToast'), {
        action: {
          label: t('notInterested.undo'),
          onPress: () => {
            const { hiddenAt: _hiddenAt, ...rest } = entry;
            hideTitle.mutateAsync(rest).catch(showError);
          },
        },
      });
    },
    [hideTitle, t, unhideTitle]
  );

  const renderItem = useCallback(
    ({ item }: ListRenderItemInfo<NotInterestedEntry>) => (
      <HiddenTitleRow entry={item} onUnhide={handleUnhide} />
    ),
    [handleUnhide]
  );

  if (isLoading) {
    return <FullScreenLoading />;
  }

  // A failed load with nothing cached can't tell "none hidden" from "couldn't check".
  if (error && entries.length === 0) {
    return (
      <SafeAreaView style={screenStyles.container} edges={['left', 'right', 'bottom']}>
        <QueryErrorState error={error} onRetry={() => void refetch()} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={screenStyles.container} edges={['left', 'right', 'bottom']}>
      {entries.length === 0 ? (
        <EmptyState
          icon={ViewOffSlashIcon}
          title={t('notInterested.emptyTitle')}
          description={t('notInterested.emptyDescription')}
        />
      ) : (
        <FlashList
          data={entries}
          renderItem={renderItem}
          keyExtractor={keyExtractor}
          contentContainerStyle={styles.listContent}
          ListHeaderComponent={
            <Text style={styles.header}>{t('notInterested.hiddenTitlesDescription')}</Text>
          }
          showsVerticalScrollIndicator={false}
        />
      )}
      <Toast ref={toastRef} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  listContent: {
    paddingHorizontal: SPACING.l,
    paddingBottom: SPACING.xl,
  },
  header: {
    fontSize: FONT_SIZE.s,
    color: COLORS.textSecondary,
    paddingVertical: SPACING.m,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.m,
    paddingVertical: SPACING.s,
  },
  poster: {
    width: POSTER_WIDTH,
    height: POSTER_HEIGHT,
    borderRadius: BORDER_RADIUS.s,
    backgroundColor: COLORS.surfaceLight,
  },
  rowText: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontSize: FONT_SIZE.m,
    fontFamily: FONT_FAMILY.medium,
    color: COLORS.text,
  },
  subtitle: {
    marginTop: 2,
    fontSize: FONT_SIZE.s,
    color: COLORS.textSecondary,
  },
  unhideButton: {
    paddingVertical: SPACING.s,
    paddingHorizontal: SPACING.m,
    borderRadius: BORDER_RADIUS.m,
    backgroundColor: COLORS.surfaceLight,
  },
  unhideText: {
    fontSize: FONT_SIZE.s,
    fontFamily: FONT_FAMILY.semiBold,
    color: COLORS.text,
  },
});
