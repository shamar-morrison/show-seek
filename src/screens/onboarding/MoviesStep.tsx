import { getImageUrl, TMDB_IMAGE_SIZES, type Movie } from '@/src/api/tmdb';
import { MediaImage } from '@/src/components/ui/MediaImage';
import { BORDER_RADIUS, COLORS, FONT_FAMILY, FONT_SIZE, SPACING } from '@/src/constants/theme';
import { useAccentColor } from '@/src/context/AccentColorProvider';
import { useOnboardingMovies } from '@/src/hooks/useOnboardingTitles';
import { FlashList } from '@shopify/flash-list';
import * as Haptics from 'expo-haptics';
import { AppIcon } from '@/src/components/ui/AppIcon';
import { Tick02Icon } from '@hugeicons/core-free-icons';
import React, { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

interface MoviesStepProps {
  selectedMovies: Movie[];
  onSelect: (movies: Movie[]) => void;
  genreIds?: number[];
  providerIds?: number[];
}

export default function MoviesStep({
  selectedMovies,
  onSelect,
  genreIds,
  providerIds,
}: MoviesStepProps) {
  const { t } = useTranslation();
  const { accentColor } = useAccentColor();

  const { movies, isLoading } = useOnboardingMovies({ genreIds, providerIds });

  const selectedIds = useMemo(() => new Set(selectedMovies.map((m) => m.id)), [selectedMovies]);

  const handleToggle = useCallback(
    (movie: Movie) => {
      if (selectedIds.has(movie.id)) {
        onSelect(selectedMovies.filter((m) => m.id !== movie.id));
      } else {
        onSelect([...selectedMovies, movie]);
      }
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    },
    [selectedMovies, selectedIds, onSelect]
  );

  const renderItem = useCallback(
    ({ item }: { item: Movie }) => {
      const isSelected = selectedIds.has(item.id);
      const uri = getImageUrl(item.poster_path, TMDB_IMAGE_SIZES.poster.medium);

      return (
        <Pressable
          style={[styles.posterCard, isSelected && { borderColor: accentColor }]}
          onPress={() => handleToggle(item)}
          accessibilityRole="button"
          accessibilityLabel={item.title}
          accessibilityState={{ selected: isSelected }}
        >
          <MediaImage
            source={uri ? { uri } : undefined}
            style={styles.posterImage}
            contentFit="cover"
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
        <Text style={styles.title}>{t('personalOnboarding.moviesTitle')}</Text>
        <Text style={styles.subtitle}>{t('personalOnboarding.moviesSubtitle')}</Text>
        {selectedMovies.length > 0 && (
          <Text style={styles.selectedCount}>
            {t('personalOnboarding.selected', { count: selectedMovies.length })}
          </Text>
        )}
      </Animated.View>

      {isLoading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={accentColor} />
        </View>
      ) : (
        <FlashList
          data={movies}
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
