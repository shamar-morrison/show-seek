import { getImageUrl, TMDB_IMAGE_SIZES, type TVShow } from '@/src/api/tmdb';
import { AppErrorState } from '@/src/components/ui/AppErrorState';
import { MediaImage } from '@/src/components/ui/MediaImage';
import { BORDER_RADIUS, COLORS, FONT_FAMILY, FONT_SIZE, SPACING } from '@/src/constants/theme';
import { useAccentColor } from '@/src/context/AccentColorProvider';
import { useOnboardingShows } from '@/src/hooks/useOnboardingTitles';
import React, { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { AppIcon } from '@/src/components/ui/AppIcon';
import { Tick02Icon } from '@hugeicons/core-free-icons';
import * as Haptics from 'expo-haptics';

interface TVShowsStepProps {
  selectedShows: TVShow[];
  onSelect: (shows: TVShow[]) => void;
  genreIds?: number[];
  providerIds?: number[];
}

export default function TVShowsStep({
  selectedShows,
  onSelect,
  genreIds,
  providerIds,
}: TVShowsStepProps) {
  const { t } = useTranslation();
  const { accentColor } = useAccentColor();
  const { shows, isLoading, error, refetch } = useOnboardingShows({ genreIds, providerIds });

  const selectedIds = useMemo(() => new Set(selectedShows.map((s) => s.id)), [selectedShows]);

  const handleToggle = useCallback(
    (show: TVShow) => {
      if (selectedShows.some((selectedShow) => selectedShow.id === show.id)) {
        onSelect(selectedShows.filter((s) => s.id !== show.id));
      } else {
        onSelect([...selectedShows, show]);
      }
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    },
    [selectedShows, onSelect]
  );

  const renderItem = useCallback(
    ({ item }: { item: TVShow }) => {
      const isSelected = selectedIds.has(item.id);
      const uri = getImageUrl(item.poster_path, TMDB_IMAGE_SIZES.poster.medium);

      return (
        <Pressable
          style={[styles.posterCard, isSelected && { borderColor: accentColor }]}
          onPress={() => handleToggle(item)}
          accessibilityRole="button"
          accessibilityLabel={item.name}
          accessibilityState={{ selected: isSelected }}
        >
          <MediaImage
            source={uri ? { uri } : undefined}
            style={styles.posterImage}
            contentFit="cover"
            placeholderType="tv"
          />
          {isSelected && (
            <View style={[styles.checkBadge, { backgroundColor: accentColor }]}>
              <AppIcon icon={Tick02Icon} size={12} color={COLORS.white} />
            </View>
          )}
        </Pressable>
      );
    },
    [accentColor, handleToggle, selectedIds]
  );

  return (
    <View style={styles.container}>
      <Animated.View entering={FadeInDown.duration(400).delay(100)} style={styles.header}>
        <Text style={styles.title}>{t('personalOnboarding.tvShowsTitle')}</Text>
        <Text style={styles.subtitle}>{t('personalOnboarding.tvShowsSubtitle')}</Text>
        {selectedShows.length > 0 && (
          <Text style={styles.selectedCount}>
            {t('personalOnboarding.selected', { count: selectedShows.length })}
          </Text>
        )}
      </Animated.View>

      {isLoading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={accentColor} />
        </View>
      ) : error ? (
        <AppErrorState
          error={error}
          title={t('common.error')}
          message={t('errors.loadingFailed')}
          onRetry={refetch}
          retryLabel={t('common.retry')}
          accentColor={accentColor}
        />
      ) : (
        <FlashList
          data={shows}
          renderItem={renderItem}
          numColumns={3}
          keyExtractor={(item) => item.id.toString()}
          contentContainerStyle={styles.gridContent}
          showsVerticalScrollIndicator={false}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    paddingHorizontal: SPACING.l,
    marginBottom: SPACING.m,
  },
  title: {
    fontSize: FONT_SIZE.xl,
    fontFamily: FONT_FAMILY.bold,
    color: COLORS.text,
    marginBottom: SPACING.xs,
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: FONT_SIZE.s,
    color: COLORS.textSecondary,
    lineHeight: 20,
  },
  selectedCount: {
    fontSize: FONT_SIZE.xs,
    color: COLORS.textSecondary,
    marginTop: SPACING.xs,
    fontFamily: FONT_FAMILY.semiBold,
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridContent: {
    paddingHorizontal: SPACING.m,
    paddingBottom: SPACING.xl,
  },
  posterCard: {
    flex: 1,
    margin: SPACING.xs,
    borderRadius: BORDER_RADIUS.m,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  posterImage: {
    width: '100%',
    aspectRatio: 2 / 3,
    backgroundColor: COLORS.surfaceLight,
  },
  checkBadge: {
    position: 'absolute',
    top: SPACING.xs,
    right: SPACING.xs,
    width: 22,
    height: 22,
    borderRadius: BORDER_RADIUS.round,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
