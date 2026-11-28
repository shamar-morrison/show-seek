import { getImageUrl, TMDB_IMAGE_SIZES, tmdbApi } from '@/src/api/tmdb';
import AddToListModal, { AddToListModalRef } from '@/src/components/AddToListModal';
import Toast, { ToastAction, ToastRef } from '@/src/components/ui/Toast';
import { PhotosSection } from '@/src/components/detail/PhotosSection';
import { SectionViewAllButton } from '@/src/components/ui/SectionViewAllButton';
import ImageLightbox from '@/src/components/ImageLightbox';
import { AnimatedScrollHeader } from '@/src/components/ui/AnimatedScrollHeader';
import { ExpandableText } from '@/src/components/ui/ExpandableText';
import AppErrorState from '@/src/components/ui/AppErrorState';
import { FullScreenLoading } from '@/src/components/ui/FullScreenLoading';
import { ListMembershipBadge } from '@/src/components/ui/ListMembershipBadge';
import {
  HORIZONTAL_LIST_CONTENT_STYLE,
  HORIZONTAL_SCROLL_PROPS,
} from '@/src/components/ui/horizontalScrollProps';
import { MediaImage } from '@/src/components/ui/MediaImage';
import {
  ACTIVE_OPACITY,
  BORDER_RADIUS,
  COLORS,
  FONT_FAMILY,
  FONT_SIZE,
  SPACING,
} from '@/src/constants/theme';
import { useAccentColor } from '@/src/context/AccentColorProvider';
import { useAuth } from '@/src/context/auth';
import { useGuestAccess } from '@/src/context/GuestAccessContext';
import { useCurrentTab } from '@/src/context/TabContext';
import { useAnimatedScrollHeader } from '@/src/hooks/useAnimatedScrollHeader';
import {
  useAddFavoritePerson,
  useIsPersonFavorited,
  useRemoveFavoritePerson,
} from '@/src/hooks/useFavoritePersons';
import { useListMembership } from '@/src/hooks/useListMembership';
import { usePosterOverrides } from '@/src/hooks/usePosterOverrides';
import { usePreferences } from '@/src/hooks/usePreferences';
import { useProgressiveRender } from '@/src/hooks/useProgressiveRender';
import { ListMediaItem } from '@/src/services/ListService';
import { screenStyles } from '@/src/styles/screenStyles';
import { calculateTmdbAge, formatTmdbDate, formatTmdbDateShort } from '@/src/utils/dateUtils';
import { getDisplayMediaTitle, type MediaTitleFields } from '@/src/utils/mediaTitle';
import { partitionMoviePersonCredits, partitionTVPersonCredits } from '@/src/utils/personCredits';
import { useQuery } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { AppIcon } from '@/src/components/ui/AppIcon';
import {
  ArrowLeft01Icon,
  Calendar03Icon,
  Facebook01Icon,
  FavouriteIcon,
  InstagramIcon,
  MapPinIcon,
  MusicNote02Icon,
  NewTwitterIcon,
  StarIcon,
  YoutubeIcon,
} from '@hugeicons/core-free-icons';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Animated,
  Linking,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

type SocialLink = {
  key: 'instagram' | 'twitter' | 'facebook' | 'tiktok' | 'youtube';
  label: string;
  url: string;
  icon: React.ReactNode;
};

type CreditPreviewItem = MediaTitleFields & {
  id: number;
  poster_path: string | null;
  vote_average: number;
  popularity: number;
  release_date?: string;
  first_air_date?: string;
  genre_ids?: number[];
};

type CreditSection = {
  key: string;
  title: string;
  mediaType: 'movie' | 'tv';
  creditType: 'cast' | 'crew';
  items: CreditPreviewItem[];
  totalCount: number;
};

export default function PersonDetailScreen() {
  const { id } = useLocalSearchParams();
  const router = useRouter();
  const { t } = useTranslation();
  const currentTab = useCurrentTab();
  const { accentColor } = useAccentColor();
  const { user, isGuest } = useAuth();
  const { requireAccount } = useGuestAccess();
  const personId = Number(id);
  const [refreshing, setRefreshing] = useState(false);
  const addToListModalRef = useRef<AddToListModalRef>(null);
  const toastRef = useRef<ToastRef>(null);
  const handleShowToast = useCallback((message: string, action?: ToastAction) => {
    toastRef.current?.show(message, { action });
  }, []);
  const [selectedMediaItem, setSelectedMediaItem] = useState<Omit<ListMediaItem, 'addedAt'> | null>(
    null
  );
  const [lightboxVisible, setLightboxVisible] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState(0);
  const { scrollY, scrollViewProps } = useAnimatedScrollHeader();
  const { preferences } = usePreferences();
  const { getListsForMedia } = useListMembership();
  const { resolvePosterPath } = usePosterOverrides();
  const { isFavorited, isLoading: isFavoritedLoading } = useIsPersonFavorited(personId);
  const addFavoriteMutation = useAddFavoritePerson();
  const removeFavoriteMutation = useRemoveFavoritePerson();
  const isLoadingFavorite =
    isFavoritedLoading || addFavoriteMutation.isPending || removeFavoriteMutation.isPending;
  const { isReady } = useProgressiveRender();

  const personQuery = useQuery({
    queryKey: ['person', personId],
    queryFn: () => tmdbApi.getPersonDetails(personId),
    enabled: !!personId,
  });

  const movieCreditsQuery = useQuery({
    queryKey: ['person', personId, 'movie-credits'],
    queryFn: () => tmdbApi.getPersonMovieCredits(personId),
    enabled: !!personId,
  });

  const tvCreditsQuery = useQuery({
    queryKey: ['person', personId, 'tv-credits'],
    queryFn: () => tmdbApi.getPersonTVCredits(personId),
    enabled: !!personId,
  });

  const personImagesQuery = useQuery({
    queryKey: ['person', personId, 'images'],
    queryFn: () => tmdbApi.getPersonImages(personId),
    enabled: !!personId,
  });

  const navigateTo = useCallback(
    (path: string) => {
      if (currentTab) {
        router.push(`/(tabs)/${currentTab}${path}` as any);
      } else {
        router.push(path as any);
      }
    },
    [currentTab, router]
  );

  const handleKnownForLongPress = useCallback(
    (
      item: {
        id: number;
        title?: string | null;
        name?: string | null;
        poster_path: string | null;
        vote_average: number;
        release_date?: string;
        first_air_date?: string;
        genre_ids?: number[];
      },
      mediaType: 'movie' | 'tv'
    ) => {
      if (!user || isGuest) {
        requireAccount();
        return;
      }

      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      setSelectedMediaItem({
        id: item.id,
        media_type: mediaType,
        title: item.title || item.name || '',
        name: item.name ?? undefined,
        poster_path: item.poster_path,
        vote_average: item.vote_average || 0,
        release_date: item.release_date || item.first_air_date || '',
        first_air_date: item.first_air_date,
        genre_ids: item.genre_ids,
      });
    },
    [isGuest, requireAccount, user]
  );

  useEffect(() => {
    if (selectedMediaItem) {
      void addToListModalRef.current?.present();
    }
  }, [selectedMediaItem]);

  if (!isReady || personQuery.isLoading) {
    return <FullScreenLoading />;
  }

  if (personQuery.isError || !personQuery.data) {
    return (
      <AppErrorState
        error={personQuery.error}
        message={t('person.failedToLoadDetails')}
        onRetry={() => {
          void personQuery.refetch();
        }}
        onSecondaryAction={() => router.back()}
        secondaryActionLabel={t('common.goBack')}
        accentColor={accentColor}
      />
    );
  }

  const person = personQuery.data;
  const movieCredits = partitionMoviePersonCredits(movieCreditsQuery.data);
  const tvCredits = partitionTVPersonCredits(tvCreditsQuery.data);

  const getPreviewCredits = <T extends CreditPreviewItem>(credits: T[]) =>
    [...credits].sort((a, b) => b.popularity - a.popularity).slice(0, 10);

  const movieSections: CreditSection[] = [
    {
      key: 'movie-crew',
      title: t('person.directedWrittenMovies'),
      mediaType: 'movie' as const,
      creditType: 'crew' as const,
      items: getPreviewCredits(movieCredits.directedWritten),
      totalCount: movieCredits.directedWritten.length,
    },
    {
      key: 'movie-cast',
      title: t('person.actingMovies'),
      mediaType: 'movie' as const,
      creditType: 'cast' as const,
      items: getPreviewCredits(movieCredits.acting),
      totalCount: movieCredits.acting.length,
    },
  ].filter((section) => section.items.length > 0);

  const tvSections: CreditSection[] = [
    {
      key: 'tv-crew',
      title: t('person.directedWrittenTV'),
      mediaType: 'tv' as const,
      creditType: 'crew' as const,
      items: getPreviewCredits(tvCredits.directedWritten),
      totalCount: tvCredits.directedWritten.length,
    },
    {
      key: 'tv-cast',
      title: t('person.actingTV'),
      mediaType: 'tv' as const,
      creditType: 'cast' as const,
      items: getPreviewCredits(tvCredits.acting),
      totalCount: tvCredits.acting.length,
    },
  ].filter((section) => section.items.length > 0);

  const profileUrl = getImageUrl(person.profile_path, TMDB_IMAGE_SIZES.profile.large);

  const personPhotos = personImagesQuery.data?.profiles ?? [];
  const personPhotoDisplayImages = personPhotos
    .slice(0, 10)
    .map((img) => getImageUrl(img.file_path, TMDB_IMAGE_SIZES.profile.large))
    .filter((url): url is string => url !== null);
  const personPhotoDownloadImages = personPhotos
    .slice(0, 10)
    .map((img) => getImageUrl(img.file_path, TMDB_IMAGE_SIZES.profile.original))
    .filter((url): url is string => url !== null);

  const handleCreditPress = (mediaType: 'movie' | 'tv', id: number) => {
    navigateTo(`/${mediaType}/${id}`);
  };

  const handleViewAllCredits = (mediaType: 'movie' | 'tv', creditType: 'cast' | 'crew') => {
    navigateTo(
      `/person/${personId}/credits?name=${encodeURIComponent(person.name)}&mediaType=${mediaType}&creditType=${creditType}`
    );
  };

  const handleViewAllPhotos = () => {
    navigateTo(`/person/${personId}/photos?name=${encodeURIComponent(person.name)}`);
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        personQuery.refetch(),
        movieCreditsQuery.refetch(),
        tvCreditsQuery.refetch(),
        personImagesQuery.refetch(),
      ]);
    } finally {
      setRefreshing(false);
    }
  };

  const handleFavoriteToggle = () => {
    if (!user || isGuest) {
      requireAccount();
      return;
    }

    if (isLoadingFavorite) return;

    (async () => {
      try {
        if (isFavorited) {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          await removeFavoriteMutation.mutateAsync({ personId });
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        } else {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          await addFavoriteMutation.mutateAsync({
            personData: {
              id: personId,
              name: person.name,
              profile_path: person.profile_path,
              known_for_department: person.known_for_department,
            },
          });
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        }
      } catch (error) {
        console.error('Failed to toggle favorite:', error);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      }
    })();
  };

  const age = calculateTmdbAge(person.birthday, person.deathday);
  const getTrimmedExternalId = (id: string | null | undefined) => {
    const trimmed = id?.trim();
    return trimmed ? trimmed : null;
  };

  const instagramId = getTrimmedExternalId(person.external_ids?.instagram_id);
  const twitterId = getTrimmedExternalId(person.external_ids?.twitter_id);
  const facebookId = getTrimmedExternalId(person.external_ids?.facebook_id);
  const youtubeId = getTrimmedExternalId(person.external_ids?.youtube_id);
  const tiktokId = (() => {
    const id = getTrimmedExternalId(person.external_ids?.tiktok_id);
    if (!id) return null;
    const normalized = id.replace(/^@+/, '');
    return normalized || null;
  })();

  const socialLinks: SocialLink[] = (
    [
      instagramId
        ? {
            key: 'instagram',
            label: t('media.instagram'),
            url: `https://www.instagram.com/${instagramId}`,
            icon: <AppIcon icon={InstagramIcon} size={20} color={COLORS.text} />,
          }
        : null,
      twitterId
        ? {
            key: 'twitter',
            label: t('media.twitter'),
            url: `https://x.com/${twitterId}`,
            icon: <AppIcon icon={NewTwitterIcon} size={20} color={COLORS.text} />,
          }
        : null,
      facebookId
        ? {
            key: 'facebook',
            label: t('media.facebook'),
            url: `https://www.facebook.com/${facebookId}`,
            icon: <AppIcon icon={Facebook01Icon} size={20} color={COLORS.text} />,
          }
        : null,
      tiktokId
        ? {
            key: 'tiktok',
            label: t('media.tiktok'),
            url: `https://www.tiktok.com/@${tiktokId}`,
            icon: <AppIcon icon={MusicNote02Icon} size={20} color={COLORS.text} />,
          }
        : null,
      youtubeId
        ? {
            key: 'youtube',
            label: t('media.youtube'),
            url: `https://www.youtube.com/${youtubeId}`,
            icon: <AppIcon icon={YoutubeIcon} size={20} color={COLORS.text} />,
          }
        : null,
    ] as (SocialLink | null)[]
  ).filter((link): link is SocialLink => Boolean(link));

  const handleSocialPress = async (url: string) => {
    try {
      await Linking.openURL(url);
    } catch (error) {
      console.error('Failed to open social link:', error);
    }
  };

  const renderCreditSection = ({
    key,
    title,
    mediaType,
    creditType,
    items,
    totalCount,
  }: CreditSection) => {
    const showViewAll = totalCount > 10;

    return (
      <View key={key} style={styles.section}>
        {showViewAll ? (
          <TouchableOpacity
            style={styles.sectionHeader}
            onPress={() => handleViewAllCredits(mediaType, creditType)}
            activeOpacity={ACTIVE_OPACITY}
          >
            <Text style={styles.sectionTitle}>{title}</Text>
            <SectionViewAllButton
              onPress={() => handleViewAllCredits(mediaType, creditType)}
              style={styles.viewAll}
            />
          </TouchableOpacity>
        ) : (
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>{title}</Text>
          </View>
        )}
        <ScrollView
          {...HORIZONTAL_SCROLL_PROPS}
          showsHorizontalScrollIndicator={false}
          style={{ marginHorizontal: -SPACING.l }}
          contentContainerStyle={HORIZONTAL_LIST_CONTENT_STYLE}
        >
          {items.map((item, index) => {
            const listIds = getListsForMedia(item.id, mediaType);
            const posterPath = resolvePosterPath(mediaType, item.id, item.poster_path);
            const year = mediaType === 'movie' ? item.release_date : item.first_air_date;

            return (
              <TouchableOpacity
                key={`${mediaType}-${creditType}-${item.id}-${index}`}
                style={styles.creditCard}
                onPress={() => handleCreditPress(mediaType, item.id)}
                onLongPress={() => handleKnownForLongPress(item, mediaType)}
                activeOpacity={ACTIVE_OPACITY}
              >
                <View style={styles.creditPosterContainer}>
                  <MediaImage
                    source={{
                      uri: getImageUrl(posterPath, TMDB_IMAGE_SIZES.poster.small),
                    }}
                    style={styles.creditPoster}
                    contentFit="cover"
                  />
                  {listIds.length > 0 && <ListMembershipBadge listIds={listIds} />}
                </View>
                <Text style={styles.creditTitle} numberOfLines={2}>
                  {getDisplayMediaTitle(item, !!preferences?.showOriginalTitles)}
                </Text>
                <View style={styles.creditMeta}>
                  {year && <Text style={styles.creditYear}>{new Date(year).getFullYear()}</Text>}
                  {item.vote_average > 0 && (
                    <>
                      {year && <Text style={styles.creditYear}> • </Text>}
                      <View style={styles.creditRating}>
                        <AppIcon
                          icon={StarIcon}
                          size={12}
                          fill={COLORS.warning}
                          color={COLORS.warning}
                        />
                        <Text style={styles.creditRatingText}>{item.vote_average.toFixed(1)}</Text>
                      </View>
                    </>
                  )}
                </View>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>
    );
  };

  return (
    <View style={screenStyles.container}>
      <Stack.Screen options={{ headerShown: false }} />

      <AnimatedScrollHeader
        title={person.name}
        subtitle={person.known_for_department}
        onBackPress={() => router.back()}
        scrollY={scrollY}
      />

      <Animated.ScrollView
        {...scrollViewProps}
        style={styles.scrollView}
        bounces={true}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={accentColor}
            colors={[accentColor]}
          />
        }
      >
        <SafeAreaView edges={['top']}>
          <TouchableOpacity
            style={styles.headerButton}
            onPress={() => router.back()}
            activeOpacity={ACTIVE_OPACITY}
          >
            <AppIcon icon={ArrowLeft01Icon} size={24} color={COLORS.white} />
          </TouchableOpacity>
        </SafeAreaView>

        {/* Profile Section */}
        <View style={styles.profileSection}>
          <MediaImage
            source={{ uri: profileUrl }}
            style={styles.profileImage}
            contentFit="cover"
            placeholderType="person"
          />

          {socialLinks.length > 0 && (
            <View style={styles.socialRow}>
              {socialLinks.map((socialLink) => (
                <TouchableOpacity
                  key={socialLink.key}
                  style={styles.socialButton}
                  onPress={() => void handleSocialPress(socialLink.url)}
                  activeOpacity={ACTIVE_OPACITY}
                  accessibilityRole="link"
                  accessibilityLabel={socialLink.label}
                >
                  {socialLink.icon}
                </TouchableOpacity>
              ))}
            </View>
          )}

          <View style={styles.profileInfo}>
            <Text style={styles.name}>{person.name}</Text>

            {person.known_for_department && (
              <Text style={[styles.department, { color: accentColor }]}>
                {person.known_for_department}
              </Text>
            )}

            <View style={styles.detailsContainer}>
              {person.birthday && (
                <View style={styles.detailItem}>
                  <AppIcon icon={Calendar03Icon} size={14} color={COLORS.textSecondary} />
                  <Text style={styles.detailText}>
                    {person.deathday
                      ? `${t('person.born')}: ${formatTmdbDateShort(person.birthday)}`
                      : formatTmdbDate(person.birthday, {
                          year: 'numeric',
                          month: 'long',
                          day: 'numeric',
                        })}
                    {age !== null &&
                      ` ${t(person.deathday ? 'person.ageAtDeath' : 'person.ageYearsOld', {
                        count: age,
                      })}`}
                  </Text>
                </View>
              )}

              {person.deathday && (
                <View style={styles.detailItem}>
                  <AppIcon icon={Calendar03Icon} size={14} color={COLORS.textSecondary} />
                  <Text style={styles.detailText}>
                    {`${t('media.deathday')}: ${formatTmdbDateShort(person.deathday)}`}
                  </Text>
                </View>
              )}

              {person.place_of_birth && (
                <View style={styles.detailItem}>
                  <AppIcon icon={MapPinIcon} size={14} color={COLORS.textSecondary} />
                  <Text style={styles.detailText}>{person.place_of_birth}</Text>
                </View>
              )}
            </View>
          </View>
        </View>

        {/* Action Row */}
        <View style={styles.actionRow}>
          <TouchableOpacity
            style={[
              styles.favoriteButton,
              { backgroundColor: accentColor },
              isFavorited && [styles.favoritedButton, { borderColor: accentColor }],
            ]}
            onPress={handleFavoriteToggle}
            disabled={isLoadingFavorite}
            activeOpacity={ACTIVE_OPACITY}
          >
            {isLoadingFavorite ? (
              <ActivityIndicator size="small" color={COLORS.white} />
            ) : (
              <>
                <AppIcon
                  icon={FavouriteIcon}
                  size={24}
                  color={COLORS.white}
                  fill={isFavorited ? COLORS.white : 'transparent'}
                />
                <Text style={styles.favoriteButtonText}>
                  {isFavorited
                    ? t('person.removeFromFavoritePeople')
                    : t('person.addToFavoritePeople')}
                </Text>
              </>
            )}
          </TouchableOpacity>
        </View>

        {/* Biography */}
        {person.biography && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>{t('person.biography')}</Text>
            <ExpandableText
              text={person.biography}
              style={[styles.biography, { marginBottom: SPACING.s }]}
              readMoreStyle={[styles.readMore, { color: accentColor }]}
            />
          </View>
        )}

        {movieSections.map(renderCreditSection)}

        {tvSections.map(renderCreditSection)}

        {/* Photos */}
        {personPhotos.length > 0 && (
          <View style={styles.section}>
            <PhotosSection
              images={personPhotos}
              variant="portrait"
              onPhotoPress={(index) => {
                setLightboxIndex(index);
                setLightboxVisible(true);
              }}
              onViewAll={personPhotos.length > 10 ? handleViewAllPhotos : undefined}
            />
          </View>
        )}
      </Animated.ScrollView>

      <ImageLightbox
        visible={lightboxVisible}
        onClose={() => setLightboxVisible(false)}
        images={personPhotoDisplayImages}
        downloadImages={personPhotoDownloadImages}
        initialIndex={lightboxIndex}
      />

      {selectedMediaItem && (
        <AddToListModal
          ref={addToListModalRef}
          mediaItem={selectedMediaItem}
          onDismiss={() => setSelectedMediaItem(null)}
          onShowToast={handleShowToast}
          showNotInterested
        />
      )}
      <Toast ref={toastRef} />
    </View>
  );
}

const styles = StyleSheet.create({
  backButton: {
    padding: SPACING.m,
  },
  backButtonText: {},
  scrollView: {
    flex: 1,
  },
  headerButton: {
    padding: SPACING.m,
    marginLeft: SPACING.s,
    backgroundColor: COLORS.overlay,
    borderRadius: BORDER_RADIUS.round,
    alignSelf: 'flex-start',
  },
  profileSection: {
    alignItems: 'center',
    paddingHorizontal: SPACING.l,
    paddingTop: SPACING.m,
    paddingBottom: SPACING.xl,
  },
  profileImage: {
    width: 170,
    height: 220,
    borderRadius: 10,
    marginBottom: SPACING.l,
    borderWidth: 4,
    borderColor: COLORS.surfaceLight,
  },
  profileInfo: {
    alignItems: 'center',
  },
  socialRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.m,
    marginBottom: SPACING.l,
  },
  socialButton: {
    width: 44,
    height: 44,
    borderRadius: BORDER_RADIUS.round,
    backgroundColor: COLORS.surfaceLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: {
    fontSize: FONT_SIZE.xxl,
    fontFamily: FONT_FAMILY.bold,
    color: COLORS.white,
    marginBottom: SPACING.xs,
    textAlign: 'center',
  },
  department: {
    fontSize: FONT_SIZE.m,
    marginBottom: SPACING.m,
  },
  detailsContainer: {
    gap: SPACING.s,
  },
  detailItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.s,
  },
  detailText: {
    color: COLORS.textSecondary,
    fontSize: FONT_SIZE.s,
    flexShrink: 1, // wrap within its row instead of pushing siblings off
  },
  section: {
    paddingHorizontal: SPACING.l,
    marginBottom: SPACING.xl,
  },
  sectionTitle: {
    fontSize: FONT_SIZE.l,
    fontFamily: FONT_FAMILY.bold,
    color: COLORS.white,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.m,
  },
  viewAll: {
    marginLeft: SPACING.s,
  },
  biography: {
    color: COLORS.textSecondary,
    fontSize: FONT_SIZE.m,
    lineHeight: 24,
  },
  readMore: {
    fontSize: FONT_SIZE.s,
  },
  creditCard: {
    width: 120,
    marginRight: SPACING.m,
  },
  creditPosterContainer: {
    position: 'relative',
    marginBottom: SPACING.s,
  },
  creditPoster: {
    width: 120,
    height: 180,
    borderRadius: BORDER_RADIUS.m,
  },
  creditTitle: {
    color: COLORS.text,
    fontSize: FONT_SIZE.s,
    fontFamily: FONT_FAMILY.semiBold,
    marginBottom: 2,
  },
  creditYear: {
    color: COLORS.textSecondary,
    fontSize: FONT_SIZE.xs,
  },
  creditMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
  },
  creditRating: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs - 1,
  },
  creditRatingText: {
    color: COLORS.warning,
    fontSize: FONT_SIZE.xs,
    fontFamily: FONT_FAMILY.semiBold,
  },
  actionRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    paddingBottom: SPACING.l,
  },
  favoriteButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: SPACING.m,
    paddingHorizontal: SPACING.l,
    borderRadius: BORDER_RADIUS.m,
    minWidth: 200,
    width: '87%',
    justifyContent: 'center',
  },
  favoritedButton: {
    backgroundColor: COLORS.surfaceLight,
    borderWidth: 1,
  },
  favoriteButtonText: {
    color: COLORS.white,
    fontSize: FONT_SIZE.m,
    fontFamily: FONT_FAMILY.bold,
    marginLeft: SPACING.s,
    flexShrink: 1, // wrap within its row instead of pushing siblings off
  },
});
