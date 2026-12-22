import { tmdbApi, type WatchProvider } from '@/src/api/tmdb';
import AppErrorState from '@/src/components/ui/AppErrorState';
import { MediaImage } from '@/src/components/ui/MediaImage';
import { BORDER_RADIUS, COLORS, FONT_FAMILY, FONT_SIZE, SPACING } from '@/src/constants/theme';
import { useAccentColor } from '@/src/context/AccentColorProvider';
import { useRegion } from '@/src/context/RegionProvider';
import { FlashList } from '@shopify/flash-list';
import { useQuery } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { AppIcon } from '@/src/components/ui/AppIcon';
import { Tick02Icon } from '@hugeicons/core-free-icons';
import React, { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

const TMDB_LOGO_BASE = 'https://image.tmdb.org/t/p/w342';

interface StreamingProvidersStepProps {
  selectedProviderIds: number[];
  onSelect: (providerIds: number[]) => void;
}

/** The picks decide which movies and shows the later steps offer (see useOnboardingTitles). */
export default function StreamingProvidersStep({
  selectedProviderIds,
  onSelect,
}: StreamingProvidersStepProps) {
  const { t } = useTranslation();
  const { accentColor } = useAccentColor();
  const { region } = useRegion();

  const selectedIds = useMemo(() => new Set(selectedProviderIds), [selectedProviderIds]);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['onboarding', 'watchProviders', region],
    queryFn: () => tmdbApi.getWatchProviders('movie'),
    staleTime: 1000 * 60 * 60 * 24 * 30, // 30 days - providers rarely change
  });

  // Take top ~30 providers sorted by display priority
  const providers = (data ?? []).slice(0, 30);

  const handleToggle = useCallback(
    (provider: WatchProvider) => {
      const id = provider.provider_id;
      onSelect(
        selectedProviderIds.includes(id)
          ? selectedProviderIds.filter((selectedId) => selectedId !== id)
          : [...selectedProviderIds, id]
      );
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    },
    [onSelect, selectedProviderIds]
  );

  const renderItem = useCallback(
    ({ item }: { item: WatchProvider }) => {
      const isSelected = selectedIds.has(item.provider_id);
      const logoUri = `${TMDB_LOGO_BASE}${item.logo_path}`;

      return (
        <Pressable
          style={[styles.providerCard, isSelected && { borderColor: accentColor }]}
          onPress={() => handleToggle(item)}
          accessibilityRole="button"
          accessibilityLabel={item.provider_name}
          accessibilityState={{ selected: isSelected }}
        >
          <MediaImage source={{ uri: logoUri }} style={styles.providerLogo} contentFit="cover" />
          {isSelected && (
            <View style={[styles.checkBadge, { backgroundColor: accentColor }]}>
              <AppIcon icon={Tick02Icon} size={12} color={COLORS.white} />
            </View>
          )}
          <Text style={styles.providerName} numberOfLines={1}>
            {item.provider_name}
          </Text>
        </Pressable>
      );
    },
    [accentColor, handleToggle, selectedIds]
  );

  return (
    <View style={styles.container}>
      <Animated.View entering={FadeInDown.duration(400).delay(100)} style={styles.header}>
        <Text style={styles.title}>{t('personalOnboarding.streamingProvidersTitle')}</Text>
        <Text style={styles.subtitle}>{t('personalOnboarding.streamingProvidersSubtitle')}</Text>
        {selectedIds.size > 0 && (
          <Text style={styles.selectedCount}>
            {t('personalOnboarding.selected', { count: selectedIds.size })}
          </Text>
        )}
      </Animated.View>

      {isLoading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={accentColor} />
        </View>
      ) : isError ? (
        <AppErrorState
          error={error}
          title={t('common.error')}
          message={t('errors.generic')}
          onRetry={() => {
            void refetch();
          }}
          retryLabel={t('common.retry')}
          accentColor={accentColor}
        />
      ) : (
        <FlashList
          data={providers}
          renderItem={renderItem}
          numColumns={3}
          keyExtractor={(item) => item.provider_id.toString()}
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
  providerCard: {
    flex: 1,
    margin: SPACING.xs,
    borderRadius: BORDER_RADIUS.m,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'transparent',
    alignItems: 'center',
    paddingBottom: SPACING.s,
    backgroundColor: COLORS.surface,
  },
  providerLogo: {
    width: '100%',
    aspectRatio: 1,
    borderTopLeftRadius: BORDER_RADIUS.m - 2,
    borderTopRightRadius: BORDER_RADIUS.m - 2,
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
  providerName: {
    fontSize: FONT_SIZE.xs,
    color: COLORS.textSecondary,
    marginTop: SPACING.xs,
    paddingHorizontal: SPACING.xs,
    textAlign: 'center',
    fontFamily: FONT_FAMILY.medium,
  },
});
