import type { Episode } from '@/src/api/tmdb';
import { getImageUrl, TMDB_IMAGE_SIZES } from '@/src/api/tmdb';
import { SpoilerCover } from '@/src/components/ui/SpoilerCover';
import { SpoilerImage } from '@/src/components/ui/SpoilerImage';
import { ACTIVE_OPACITY, COLORS, FONT_FAMILY, FONT_SIZE, SPACING } from '@/src/constants/theme';
import { useAccentColor } from '@/src/context/AccentColorProvider';
import * as Haptics from 'expo-haptics';
import { AppIcon } from '@/src/components/ui/AppIcon';
import { Calendar03Icon, RepeatIcon, StarIcon, Tick02Icon } from '@hugeicons/core-free-icons';
import React, { memo, useCallback } from 'react';
import type { TFunction } from 'i18next';
import { ActivityIndicator, Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSeasonScreenStyles } from './seasonScreenStyles';

export interface EpisodeItemProps {
  episode: Episode;
  seasonNumber: number;
  tvId: number;
  showName: string;
  showPosterPath: string | null;
  isWatched: boolean;
  isPending: boolean;
  hasAired: boolean;
  allowUnreleasedEpisodeWatches?: boolean;
  userRating: number;
  disableWatchButton?: boolean;
  formatDate: (date: string | null) => string;
  onPress: () => void;
  onMarkWatched: () => void;
  onMarkUnwatched: () => void;
  t: TFunction;
  progress?: { watchedCount: number; totalAiredCount: number };
  showStatus?: string;
  autoAddToWatching: boolean;
  listMembership: Record<string, boolean>;
  firstAirDate?: string;
  voteAverage?: number;
  /** Spoiler protection: hide this unwatched episode's still, title and summary. */
  isSpoilerHidden?: boolean;
  /** Reveals this episode for the rest of the screen visit. */
  onRevealSpoiler?: () => void;
  /** Times this episode was watched (first watch plus rewatches); 0 when unwatched. */
  watchCount?: number;
  /**
   * In a rewatch, a watched episode is ticked once it's rewatched: `rewatched`, or `pending`
   * (watched before, not yet rewatched). The button then logs or takes back a rewatch.
   */
  rewatchState?: 'rewatched' | 'pending';
}

export const EpisodeItem = memo<EpisodeItemProps>(
  ({
    episode,
    isWatched,
    isPending,
    hasAired,
    allowUnreleasedEpisodeWatches = false,
    userRating,
    disableWatchButton = false,
    formatDate,
    onPress,
    onMarkWatched,
    onMarkUnwatched,
    t,
    isSpoilerHidden = false,
    onRevealSpoiler,
    watchCount = 0,
    rewatchState,
  }) => {
    const styles = useSeasonScreenStyles();
    const { accentColor } = useAccentColor();
    const stillUrl = getImageUrl(episode.still_path, TMDB_IMAGE_SIZES.backdrop.small);
    const inRewatch = isWatched && rewatchState !== undefined;
    // Ticked: watched, or in a rewatch, rewatched.
    const isTicked = inRewatch ? rewatchState === 'rewatched' : isWatched;
    const canToggleWatched = isWatched || hasAired || allowUnreleasedEpisodeWatches;
    const isDisabled = isPending || disableWatchButton || !canToggleWatched;

    const handleWatchToggle = useCallback(() => {
      if (isDisabled) {
        return;
      }

      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

      if (inRewatch) {
        // Logs a rewatch, or takes back this rewatch's watch; the episode stays watched.
        if (isTicked) onMarkUnwatched();
        else onMarkWatched();
      } else if (!isWatched) {
        onMarkWatched();
      } else if (watchCount > 1) {
        // Unwatching removes every watch, so say so first.
        Alert.alert(
          t('watched.unwatchRewatchedEpisodeTitle'),
          t('watched.unwatchRewatchedEpisodeMessage', { count: watchCount }),
          [
            { text: t('common.cancel'), style: 'cancel' },
            { text: t('media.markAsUnwatched'), style: 'destructive', onPress: onMarkUnwatched },
          ]
        );
      } else {
        onMarkUnwatched();
      }
    }, [inRewatch, isDisabled, isTicked, isWatched, onMarkWatched, onMarkUnwatched, t, watchCount]);

    return (
      <View style={styles.episodeCard}>
        {/* Wrap episode content in TouchableOpacity for navigation */}
        <TouchableOpacity activeOpacity={ACTIVE_OPACITY} onPress={onPress}>
          <View style={styles.episodeStillContainer}>
            {isWatched && (
              <View
                style={styles.watchedOverlay}
                testID={`episode-watched-tick-${episode.season_number}-${episode.episode_number}`}
              >
                {/* Watched before but not yet rewatched: a faint tick. */}
                <AppIcon
                  icon={Tick02Icon}
                  size={24}
                  color={isTicked ? COLORS.success : COLORS.textSecondary}
                />
              </View>
            )}
            <SpoilerImage
              source={{ uri: stillUrl }}
              style={[styles.episodeStill, isTicked && styles.episodeStillWatched]}
              contentFit="cover"
              hidden={isSpoilerHidden}
              onReveal={onRevealSpoiler}
              testID={`episode-still-${episode.season_number}-${episode.episode_number}`}
            />
          </View>

          <View style={styles.episodeInfo}>
            <View style={styles.episodeHeader}>
              <View style={localStyles.episodeNumberRow}>
                <Text style={styles.episodeNumber}>
                  {t('media.episodeNumber', { number: episode.episode_number })}
                </Text>
                {isWatched && watchCount > 1 && (
                  <View
                    style={localStyles.rewatchBadge}
                    accessible
                    accessibilityLabel={t('watched.episodeWatchedTimes', { count: watchCount })}
                    testID={`episode-rewatch-badge-${episode.season_number}-${episode.episode_number}`}
                  >
                    <AppIcon icon={RepeatIcon} size={12} color={COLORS.textSecondary} />
                    <Text style={localStyles.rewatchBadgeText}>
                      {t('watched.watchCountShort', { count: watchCount })}
                    </Text>
                  </View>
                )}
              </View>
              <View style={styles.ratingsContainer}>
                {/* User Rating */}
                {userRating > 0 && (
                  <View style={styles.episodeRating}>
                    <AppIcon icon={StarIcon} size={12} color={accentColor} fill={accentColor} />
                    <Text style={[styles.ratingText, { color: accentColor }]}>
                      {userRating.toFixed(1)}
                    </Text>
                  </View>
                )}
                {/* TMDB Rating */}
                {episode.vote_average > 0 && (
                  <View style={styles.episodeRating}>
                    <AppIcon
                      icon={StarIcon}
                      size={12}
                      color={COLORS.warning}
                      fill={COLORS.warning}
                    />
                    <Text style={styles.ratingText}>{episode.vote_average.toFixed(1)}</Text>
                  </View>
                )}
              </View>
            </View>

            {isSpoilerHidden ? (
              // "Episode 5" is already in the header above, so say why the title is missing.
              <Text style={[styles.episodeTitle, styles.episodeTitleHidden]} numberOfLines={1}>
                {t('spoilers.titleHidden')}
              </Text>
            ) : (
              <Text style={styles.episodeTitle} numberOfLines={1}>
                {episode.name}
              </Text>
            )}

            <View style={styles.episodeMeta}>
              {episode.air_date && (
                <View style={styles.metaItem}>
                  <AppIcon icon={Calendar03Icon} size={12} color={COLORS.textSecondary} />
                  <Text style={styles.metaText}>{formatDate(episode.air_date)}</Text>
                </View>
              )}
              {episode.runtime && (
                <Text style={styles.metaText}>
                  • {t('common.minutesShort', { count: episode.runtime })}
                </Text>
              )}
            </View>

            {episode.overview && (
              <SpoilerCover
                hidden={isSpoilerHidden}
                onReveal={onRevealSpoiler}
                coverColor={COLORS.surface}
                testID={`episode-overview-${episode.season_number}-${episode.episode_number}`}
              >
                <Text style={styles.episodeOverview} numberOfLines={3}>
                  {episode.overview}
                </Text>
              </SpoilerCover>
            )}
          </View>
        </TouchableOpacity>

        {/* Watch button OUTSIDE TouchableOpacity to prevent navigation */}
        <TouchableOpacity
          style={[
            styles.watchButton,
            isTicked && styles.watchedButton,
            isDisabled && styles.disabledButton,
          ]}
          onPress={handleWatchToggle}
          disabled={isDisabled}
          activeOpacity={ACTIVE_OPACITY}
          testID={`episode-watch-button-${episode.season_number}-${episode.episode_number}`}
        >
          {isPending ? (
            <ActivityIndicator size="small" color={COLORS.white} />
          ) : (
            <Text style={styles.watchButtonText}>
              {inRewatch
                ? isTicked
                  ? t('rewatchSession.rewatched')
                  : t('rewatchSession.markRewatched')
                : isWatched
                  ? t('media.markAsUnwatched')
                  : !hasAired && !allowUnreleasedEpisodeWatches
                    ? t('media.notYetAired')
                    : t('media.markAsWatched')}
            </Text>
          )}
        </TouchableOpacity>
      </View>
    );
  }
);

EpisodeItem.displayName = 'EpisodeItem';

const localStyles = StyleSheet.create({
  episodeNumberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.s,
    flexShrink: 1,
  },
  // Plain icon and count, like the ratings on the same line.
  rewatchBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  rewatchBadgeText: {
    fontSize: FONT_SIZE.xs,
    fontFamily: FONT_FAMILY.semiBold,
    color: COLORS.textSecondary,
  },
});
