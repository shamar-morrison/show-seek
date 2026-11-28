import { Movie, TVShow } from '@/src/api/tmdb';
import AddToListModal, { AddToListModalRef } from '@/src/components/AddToListModal';
import Toast, { ToastAction, ToastRef } from '@/src/components/ui/Toast';
import { MovieCard } from '@/src/components/cards/MovieCard';
import { TVShowCard } from '@/src/components/cards/TVShowCard';
import { MovieCardSkeleton } from '@/src/components/ui/LoadingSkeleton';
import { COLORS, FONT_FAMILY, FONT_SIZE, SPACING } from '@/src/constants/theme';
import { useAccentColor } from '@/src/context/AccentColorProvider';
import { useAuth } from '@/src/context/auth';
import { useGuestAccess } from '@/src/context/GuestAccessContext';
import { useForYouRecommendations } from '@/src/hooks/useForYouRecommendations';
import { usePosterOverrides } from '@/src/hooks/usePosterOverrides';
import { useProgressiveRender } from '@/src/hooks/useProgressiveRender';
import type { ListMediaItem } from '@/src/services/ListService';
import { screenStyles } from '@/src/styles/screenStyles';
import { HorizontalFlashList } from '@/src/components/ui/HorizontalFlashList';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { AppIcon } from '@/src/components/ui/AppIcon';
import { AnalyticsUpIcon, StarIcon, UserAiIcon } from '@hugeicons/core-free-icons';
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

/**
 * For You personalized recommendations screen.
 * Shows content tailored to the user's highly-rated movies and TV shows.
 */
export default function ForYouScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { accentColor } = useAccentColor();

  const {
    sections,
    hasEnoughData,
    isLoadingRatings,
    hiddenGems,
    isLoadingHiddenGems,
    trendingMovies,
    trendingTV,
    isLoadingTrending,
    needsFallback,
  } = useForYouRecommendations();

  const { isReady } = useProgressiveRender();

  // Long-press a title for the Add to List sheet, with Not interested.
  const { user, isGuest } = useAuth();
  const { requireAccount } = useGuestAccess();
  const addToListModalRef = useRef<AddToListModalRef>(null);
  const toastRef = useRef<ToastRef>(null);
  const [selectedMediaItem, setSelectedMediaItem] = useState<Omit<ListMediaItem, 'addedAt'> | null>(
    null
  );

  const handleLongPress = useCallback(
    (item: Movie | TVShow, mediaType: 'movie' | 'tv') => {
      if (!user || isGuest) {
        requireAccount();
        return;
      }

      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      const title = 'title' in item ? item.title : item.name;
      const releaseDate = 'release_date' in item ? item.release_date : item.first_air_date;
      setSelectedMediaItem({
        id: item.id,
        media_type: mediaType,
        title: title || '',
        name: 'name' in item ? item.name : undefined,
        poster_path: item.poster_path,
        vote_average: item.vote_average,
        release_date: releaseDate || '',
        first_air_date: 'first_air_date' in item ? item.first_air_date : undefined,
      });
    },
    [isGuest, requireAccount, user]
  );

  // Present once the conditionally rendered sheet has mounted.
  useEffect(() => {
    if (selectedMediaItem) {
      void addToListModalRef.current?.present();
    }
  }, [selectedMediaItem]);

  const handleShowToast = useCallback((message: string, action?: ToastAction) => {
    toastRef.current?.show(message, { action });
  }, []);

  const handleSheetDismiss = useCallback(() => setSelectedMediaItem(null), []);

  // Memoize section icons so memoized RecommendationSection props stay stable.
  const starIcon = useMemo(() => <AppIcon icon={StarIcon} size={20} color={COLORS.warning} />, []);
  const hiddenGemsIcon = useMemo(
    () => <AppIcon icon={UserAiIcon} size={20} color={accentColor} />,
    [accentColor]
  );
  const trendingIcon = useMemo(
    () => <AppIcon icon={AnalyticsUpIcon} size={20} color={COLORS.success} />,
    []
  );

  // Haptic feedback on mount (fire-and-forget, never blocks render)
  useEffect(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  }, []);

  const handleGoToDiscover = () => {
    router.push({ pathname: '/(tabs)/discover' });
  };

  // Loading / deferred-render state: show skeletons until data is ready
  // and the navigation transition has had a chance to start.
  if (!isReady || isLoadingRatings) {
    return (
      <SafeAreaView style={screenStyles.container} edges={['bottom', 'left', 'right']}>
        <ScrollView style={styles.scrollView} showsVerticalScrollIndicator={false}>
          <SkeletonSection />
          <SkeletonSection />
          <SkeletonSection />
        </ScrollView>
      </SafeAreaView>
    );
  }

  // Empty state - no high ratings yet
  if (!hasEnoughData) {
    return (
      <SafeAreaView style={screenStyles.container} edges={['bottom', 'left', 'right']}>
        <View style={styles.emptyContainer}>
          <View style={styles.iconContainer}>
            <AppIcon icon={UserAiIcon} size={64} color={accentColor} />
          </View>
          <Text style={styles.emptyTitle}>{t('forYou.notEnoughData')}</Text>
          <Text style={styles.emptyDescription}>{t('forYou.notEnoughDataDescription')}</Text>
          <Pressable
            style={[styles.primaryButton, { backgroundColor: accentColor }]}
            onPress={handleGoToDiscover}
          >
            <Text style={styles.primaryButtonText}>{t('forYou.goToDiscover')}</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={screenStyles.container} edges={['bottom', 'left', 'right']}>
      <ScrollView style={styles.scrollView} showsVerticalScrollIndicator={false}>
        {/* Recommendation sections based on user's high-rated content */}
        {sections.map((section) => (
          <RecommendationSection
            key={`${section.seed.mediaType}-${section.seed.id}`}
            title={t('forYou.becauseYouLoved', { title: section.seed.title })}
            items={section.recommendations}
            mediaType={section.seed.mediaType}
            isLoading={section.isLoading}
            icon={starIcon}
            onLongPress={handleLongPress}
          />
        ))}

        {/* Hidden Gems section */}
        {(hiddenGems.length > 0 || isLoadingHiddenGems) && (
          <RecommendationSection
            title={t('forYou.hiddenGems')}
            items={hiddenGems}
            mediaType="movie"
            isLoading={isLoadingHiddenGems}
            icon={hiddenGemsIcon}
            onLongPress={handleLongPress}
          />
        )}

        {/* Trending fallback for users with low rating data */}
        {needsFallback && (
          <>
            {(trendingMovies.length > 0 || isLoadingTrending) && (
              <RecommendationSection
                title={t('forYou.trendingThisWeek') + ' - ' + t('media.movies')}
                items={trendingMovies}
                mediaType="movie"
                isLoading={isLoadingTrending}
                icon={trendingIcon}
                onLongPress={handleLongPress}
              />
            )}
            {(trendingTV.length > 0 || isLoadingTrending) && (
              <RecommendationSection
                title={t('forYou.trendingThisWeek') + ' - ' + t('media.tvShows')}
                items={trendingTV}
                mediaType="tv"
                isLoading={isLoadingTrending}
                icon={trendingIcon}
                onLongPress={handleLongPress}
              />
            )}
          </>
        )}

        <View style={{ height: SPACING.xl }} />
      </ScrollView>

      {selectedMediaItem && (
        <AddToListModal
          ref={addToListModalRef}
          mediaItem={selectedMediaItem}
          onShowToast={handleShowToast}
          onDismiss={handleSheetDismiss}
          showNotInterested
        />
      )}
      <Toast ref={toastRef} />
    </SafeAreaView>
  );
}

interface RecommendationSectionProps {
  title: string;
  items: (Movie | TVShow)[];
  mediaType: 'movie' | 'tv';
  isLoading: boolean;
  icon?: React.ReactNode;
  onLongPress?: (item: Movie | TVShow, mediaType: 'movie' | 'tv') => void;
}

const RecommendationSection = memo(function RecommendationSection({
  title,
  items,
  mediaType,
  isLoading,
  icon,
  onLongPress,
}: RecommendationSectionProps) {
  const { overrides } = usePosterOverrides();
  const listExtraData = useMemo(() => ({ overrides }), [overrides]);
  const handleCardLongPress = useCallback(
    (item: Movie | TVShow) => onLongPress?.(item, mediaType),
    [mediaType, onLongPress]
  );
  const renderItem = useCallback(
    ({ item }: { item: Movie | TVShow }) =>
      mediaType === 'tv' ? (
        <TVShowCard show={item as TVShow} onLongPress={handleCardLongPress} />
      ) : (
        <MovieCard movie={item as Movie} onLongPress={handleCardLongPress} />
      ),
    [handleCardLongPress, mediaType]
  );

  if (!isLoading && items.length === 0) {
    return null;
  }

  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        {icon}
        <Text style={styles.sectionTitle}>{title}</Text>
      </View>
      {isLoading ? (
        <HorizontalFlashList
          data={[1, 2, 3, 4]}
          renderItem={() => <MovieCardSkeleton />}
          keyExtractor={(item, index) => `skeleton-${item}-${index ?? 0}`}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.listContent}
          removeClippedSubviews={true}
          drawDistance={400}
        />
      ) : (
        <HorizontalFlashList
          data={items}
          renderItem={renderItem}
          keyExtractor={(item) => `${mediaType}-${item.id}`}
          extraData={listExtraData}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.listContent}
          removeClippedSubviews={true}
          drawDistance={400}
        />
      )}
    </View>
  );
});

RecommendationSection.displayName = 'RecommendationSection';

function SkeletonSection() {
  return (
    <View style={styles.section}>
      <View style={styles.skeletonTitleContainer}>
        <View style={styles.skeletonTitle} />
      </View>
      <HorizontalFlashList
        data={[1, 2, 3, 4]}
        renderItem={() => <MovieCardSkeleton />}
        keyExtractor={(item, index) => `skeleton-${item}-${index ?? 0}`}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.listContent}
        removeClippedSubviews={true}
        drawDistance={400}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  scrollView: {
    flex: 1,
  },
  section: {
    marginTop: SPACING.l,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.s,
    paddingHorizontal: SPACING.l,
    marginBottom: SPACING.m,
  },
  sectionTitle: {
    fontSize: FONT_SIZE.l,
    fontFamily: FONT_FAMILY.bold,
    color: COLORS.text,
    flex: 1,
  },
  listContent: {
    paddingHorizontal: SPACING.l,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: SPACING.xl,
  },
  iconContainer: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: COLORS.surface,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: SPACING.l,
  },
  emptyTitle: {
    fontSize: FONT_SIZE.xl,
    fontFamily: FONT_FAMILY.bold,
    color: COLORS.text,
    textAlign: 'center',
    marginBottom: SPACING.m,
  },
  emptyDescription: {
    fontSize: FONT_SIZE.m,
    color: COLORS.textSecondary,
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: SPACING.xl,
  },
  primaryButton: {
    paddingHorizontal: SPACING.xl,
    paddingVertical: SPACING.m,
    borderRadius: 12,
  },
  primaryButtonText: {
    fontSize: FONT_SIZE.m,
    fontFamily: FONT_FAMILY.semiBold,
    color: COLORS.white,
  },
  skeletonTitleContainer: {
    paddingHorizontal: SPACING.l,
    marginBottom: SPACING.m,
  },
  skeletonTitle: {
    width: 200,
    height: 24,
    backgroundColor: COLORS.surface,
    borderRadius: 4,
  },
});
