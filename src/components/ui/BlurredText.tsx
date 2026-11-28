import {
  ACTIVE_OPACITY,
  BORDER_RADIUS,
  COLORS,
  FONT_FAMILY,
  FONT_SIZE,
  HIT_SLOP,
  SPACING,
} from '@/src/constants/theme';
import { useAccentColor } from '@/src/context/AccentColorProvider';
import React, { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  StyleProp,
  StyleSheet,
  Text,
  TextLayoutEvent,
  TextStyle,
  TouchableOpacity,
  View,
  ViewStyle,
} from 'react-native';

interface BlurredTextProps {
  text: string;
  numberOfLines?: number;
  style?: StyleProp<TextStyle>;
  readMoreStyle?: StyleProp<TextStyle>;
  containerStyle?: StyleProp<ViewStyle>;
  /** When true, the text will be blurred */
  isBlurred: boolean;
  /**
   * Controls the reveal from outside (for example, one tap revealing a whole episode page).
   * Left out, the text keeps its own reveal state.
   */
  revealed?: boolean;
  /** Called when the covered text is tapped. */
  onReveal?: () => void;
  /** The cover's hint; defaults to "Tap to reveal plot". */
  hint?: string;
  testID?: string;
}

/**
 * Text component that can display blurred content with tap-to-reveal functionality.
 * Uses a dark overlay to obscure the text until tapped.
 */
export const BlurredText: React.FC<BlurredTextProps> = ({
  text,
  numberOfLines = 4,
  style,
  readMoreStyle,
  containerStyle,
  isBlurred,
  revealed: revealedProp,
  onReveal,
  hint,
  testID,
}) => {
  const { t } = useTranslation();
  const { accentColor } = useAccentColor();
  const [revealedLocally, setRevealedLocally] = useState(false);
  const revealed = revealedProp ?? revealedLocally;
  const [expanded, setExpanded] = useState(false);
  const [shouldTruncate, setShouldTruncate] = useState(false);
  const [measured, setMeasured] = useState(false);

  // Determine if blur should be active
  const shouldBlur = isBlurred && !revealed;

  const onTextLayout = useCallback(
    (e: TextLayoutEvent) => {
      if (measured) return;

      const lines = e.nativeEvent.lines;
      if (lines.length > numberOfLines) {
        setShouldTruncate(true);
      }
      setMeasured(true);
    },
    [measured, numberOfLines]
  );

  const toggleExpanded = () => {
    setExpanded(!expanded);
  };

  const handleReveal = () => {
    if (shouldBlur) {
      setRevealedLocally(true);
      onReveal?.();
    }
  };

  return (
    <View style={containerStyle}>
      {/* Hidden text for measurement */}
      {!measured && (
        <Text
          style={[style, styles.hiddenText]}
          onTextLayout={onTextLayout}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {text}
        </Text>
      )}

      <TouchableOpacity
        activeOpacity={shouldBlur ? ACTIVE_OPACITY : 1}
        onPress={handleReveal}
        disabled={!shouldBlur}
        accessibilityRole={shouldBlur ? 'button' : undefined}
        accessibilityLabel={shouldBlur ? (hint ?? t('media.tapToRevealPlot')) : undefined}
        testID={testID}
      >
        <View>
          <Text
            style={style}
            numberOfLines={shouldTruncate && !expanded ? numberOfLines : undefined}
            // Covered text stays laid out (so revealing doesn't jump) but screen readers skip it.
            accessibilityElementsHidden={shouldBlur}
            importantForAccessibility={shouldBlur ? 'no-hide-descendants' : 'auto'}
          >
            {text}
          </Text>

          {/* Dark overlay to obscure text */}
          {shouldBlur && (
            <View style={styles.blurOverlay}>
              <View style={styles.hintContainer}>
                <Text style={styles.hintText}>{hint ?? t('media.tapToRevealPlot')}</Text>
              </View>
            </View>
          )}
        </View>
      </TouchableOpacity>

      {/* Read more/less button - only show when not blurred */}
      {shouldTruncate && !shouldBlur && (
        <TouchableOpacity
          onPress={toggleExpanded}
          activeOpacity={ACTIVE_OPACITY}
          style={styles.readMoreContainer}
          hitSlop={HIT_SLOP.m}
        >
          <Text style={[styles.readMore, { color: accentColor }, readMoreStyle]}>
            {expanded ? t('common.readLess') : t('common.readMore')}
          </Text>
        </TouchableOpacity>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  hiddenText: {
    position: 'absolute',
    opacity: 0,
    zIndex: -1,
  },
  blurOverlay: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: BORDER_RADIUS.m,
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: COLORS.background,
  },
  hintContainer: {
    paddingHorizontal: SPACING.m,
    paddingVertical: SPACING.s,
    borderRadius: BORDER_RADIUS.round,
    backgroundColor: COLORS.surfaceLight,
  },
  hintText: {
    color: COLORS.textSecondary,
    fontSize: FONT_SIZE.s,
    fontFamily: FONT_FAMILY.semiBold,
  },
  readMoreContainer: {
    marginTop: SPACING.xs,
  },
  readMore: {
    fontSize: FONT_SIZE.s,
    fontFamily: FONT_FAMILY.semiBold,
  },
});
