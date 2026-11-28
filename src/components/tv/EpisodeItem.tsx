import type { Episode } from '@/src/api/tmdb';
import { getImageUrl, TMDB_IMAGE_SIZES } from '@/src/api/tmdb';
import { SpoilerCover } from '@/src/components/ui/SpoilerCover';
import { SpoilerImage } from '@/src/components/ui/SpoilerImage';
import { ACTIVE_OPACITY, COLORS } from '@/src/constants/theme';
import { useAccentColor } from '@/src/context/AccentColorProvider';
import * as Haptics from 'expo-haptics';
import { AppIcon } from '@/src/components/ui/AppIcon';
import { Calendar03Icon, StarIcon, Tick02Icon } from '@hugeicons/core-free-icons';
import React, { memo, useCallback } from 'react';
import type { TFunction } from 'i18next';
import { ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';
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
  }) => {
    const styles = useSeasonScreenStyles();
    const { accentColor } = useAccentColor();
    const stillUrl = getImageUrl(episode.still_path, TMDB_IMAGE_SIZES.backdrop.small);
    const canToggleWatched = isWatched || hasAired || allowUnreleasedEpisodeWatches;
    const isDisabled = isPending || disableWatchButton || !canToggleWatched;

    const handleWatchToggle = useCallback(() => {
      if (isDisabled) {
        return;
      }

      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

      if (isWatched) {
        onMarkUnwatched();
      } else {
        onMarkWatched();
      }
    }, [isDisabled, isWatched, onMarkWatched, onMarkUnwatched]);

    return (
      <View style={styles.episodeCard}>
        {/* Wrap episode content in TouchableOpacity for navigation */}
        <TouchableOpacity activeOpacity={ACTIVE_OPACITY} onPress={onPress}>
          <View style={styles.episodeStillContainer}>
            {isWatched && (
              <View style={styles.watchedOverlay}>
                <AppIcon icon={Tick02Icon} size={24} color={COLORS.success} />
              </View>
            )}
            <SpoilerImage
              source={{ uri: stillUrl }}
              style={[styles.episodeStill, isWatched && styles.episodeStillWatched]}
              contentFit="cover"
              hidden={isSpoilerHidden}
              onReveal={onRevealSpoiler}
              testID={`episode-still-${episode.season_number}-${episode.episode_number}`}
            />
          </View>

          <View style={styles.episodeInfo}>
            <View style={styles.episodeHeader}>
              <Text style={styles.episodeNumber}>
                {t('media.episodeNumber', { number: episode.episode_number })}
              </Text>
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
            isWatched && styles.watchedButton,
            isDisabled && styles.disabledButton,
          ]}
          onPress={handleWatchToggle}
          disabled={isDisabled}
          activeOpacity={ACTIVE_OPACITY}
        >
          {isPending ? (
            <ActivityIndicator size="small" color={COLORS.white} />
          ) : (
            <Text style={styles.watchButtonText}>
              {isWatched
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
