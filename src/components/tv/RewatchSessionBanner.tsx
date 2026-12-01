import { AppIcon } from '@/src/components/ui/AppIcon';
import { ProgressBar } from '@/src/components/ui/ProgressBar';
import {
  ACTIVE_OPACITY,
  BORDER_RADIUS,
  COLORS,
  FONT_FAMILY,
  FONT_SIZE,
  SPACING,
  accentBorder,
} from '@/src/constants/theme';
import { useAccentColor } from '@/src/context/AccentColorProvider';
import { MoreHorizontalIcon, RepeatIcon } from '@hugeicons/core-free-icons';
import React, { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

interface RewatchSessionBannerProps {
  /** The season being rewatched; absent for the whole show. */
  season?: number;
  /** Aired episodes in the rewatch done so far. */
  done: number;
  /** Aired episodes in the rewatch. */
  total: number;
  /** Opens the session's options (change start date, stop). */
  onOptions: () => void;
}

/** The rewatch running on the seasons screen: what's being rewatched, how far along, options. */
export const RewatchSessionBanner = memo<RewatchSessionBannerProps>(
  ({ season, done, total, onOptions }) => {
    const { t } = useTranslation();
    const { accentColor } = useAccentColor();
    const scope =
      season === undefined
        ? t('rewatchSession.wholeShow')
        : t('media.seasonNumber', { number: season });

    return (
      <View
        style={[styles.card, { borderColor: accentBorder(accentColor) }]}
        testID="rewatch-session-banner"
      >
        <View style={styles.row}>
          <AppIcon icon={RepeatIcon} size={18} color={accentColor} />
          <View style={styles.text}>
            <Text style={[styles.label, { color: accentColor }]} numberOfLines={1}>
              {t('watching.rewatching')} · {scope}
            </Text>
            <Text style={styles.progressText} numberOfLines={1}>
              {t('rewatchSession.progress', { done, total })}
            </Text>
          </View>
          <TouchableOpacity
            onPress={onOptions}
            activeOpacity={ACTIVE_OPACITY}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t('rewatchSession.options')}
            testID="rewatch-session-options"
          >
            <AppIcon icon={MoreHorizontalIcon} size={22} color={COLORS.textSecondary} />
          </TouchableOpacity>
        </View>
        <ProgressBar current={done} total={total} height={4} />
      </View>
    );
  }
);

RewatchSessionBanner.displayName = 'RewatchSessionBanner';

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: BORDER_RADIUS.l,
    borderWidth: 1,
    padding: SPACING.m,
    marginHorizontal: SPACING.m,
    marginTop: SPACING.s,
    marginBottom: SPACING.m,
    gap: SPACING.s,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.s,
  },
  text: {
    flex: 1,
    minWidth: 0,
  },
  label: {
    fontSize: FONT_SIZE.m,
    fontFamily: FONT_FAMILY.semiBold,
  },
  progressText: {
    fontSize: FONT_SIZE.s,
    color: COLORS.textSecondary,
  },
});
