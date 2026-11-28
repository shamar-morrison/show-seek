import { BORDER_RADIUS, COLORS, FONT_FAMILY, FONT_SIZE, SPACING } from '@/src/constants/theme';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';

interface SpoilerCoverProps {
  /** Cover the content until revealed. */
  hidden: boolean;
  onReveal?: () => void;
  /** Matches the background behind the content, so the cover hides it completely. */
  coverColor?: string;
  /**
   * How far the cover reaches past each side, for content that scrolls edge to edge beyond its
   * container (horizontal rows of photos or videos).
   */
  bleed?: number;
  /** The cover's label; defaults to "Tap to reveal". */
  hint?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  children: React.ReactNode;
}

/**
 * Covers short spoiler text (an episode or season summary) with "Tap to reveal". The text keeps
 * its place underneath, so revealing doesn't move anything, and screen readers skip it while
 * covered.
 */
export function SpoilerCover({
  hidden,
  onReveal,
  coverColor = COLORS.background,
  bleed = 0,
  hint,
  style,
  testID,
  children,
}: SpoilerCoverProps) {
  const { t } = useTranslation();

  if (!hidden) {
    return <View style={style}>{children}</View>;
  }

  return (
    <View style={style}>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {children}
      </View>
      <Pressable
        style={[
          styles.cover,
          { backgroundColor: coverColor },
          bleed > 0 && { left: -bleed, right: -bleed, borderRadius: 0 },
        ]}
        onPress={onReveal}
        disabled={!onReveal}
        accessibilityRole="button"
        accessibilityLabel={t('spoilers.reveal')}
        testID={testID ? `${testID}-reveal` : undefined}
      >
        <View style={styles.hint}>
          <Text style={styles.hintText}>{hint ?? t('spoilers.tapToReveal')}</Text>
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  cover: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: BORDER_RADIUS.m,
  },
  hint: {
    paddingHorizontal: SPACING.m,
    paddingVertical: SPACING.xs,
    borderRadius: BORDER_RADIUS.round,
    backgroundColor: COLORS.surfaceLight,
  },
  hintText: {
    color: COLORS.textSecondary,
    fontSize: FONT_SIZE.s,
    fontFamily: FONT_FAMILY.semiBold,
  },
});
