import { AppIcon } from '@/src/components/ui/AppIcon';
import { MediaImage } from '@/src/components/ui/MediaImage';
import { COLORS, HIT_SLOP } from '@/src/constants/theme';
import { SPOILER_IMAGE_BLUR_RADIUS } from '@/src/utils/episodeSpoilers';
import { ViewOffSlashIcon } from '@hugeicons/core-free-icons';
import React, { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';

type MediaImageProps = React.ComponentProps<typeof MediaImage>;

interface SpoilerImageProps extends Omit<MediaImageProps, 'style' | 'blurRadius'> {
  /** The image's box (size, radius, margins). The image fills it. */
  style: StyleProp<ViewStyle>;
  /** Blur the image and cover it with an eye icon. */
  hidden: boolean;
  /** Called when the covered image is tapped. Without it the cover isn't tappable. */
  onReveal?: () => void;
  testID?: string;
}

/**
 * An episode still that blurs while it would be a spoiler. Tapping the blurred image reveals it;
 * the tap doesn't reach the row underneath, so it never opens the episode by accident.
 */
export const SpoilerImage = memo<SpoilerImageProps>(
  ({ style, hidden, onReveal, testID, ...imageProps }) => {
    const { t } = useTranslation();

    return (
      <View style={[style, styles.container]} testID={testID}>
        <MediaImage
          {...imageProps}
          style={StyleSheet.absoluteFill}
          blurRadius={hidden ? SPOILER_IMAGE_BLUR_RADIUS : undefined}
        />
        {hidden && (
          <Pressable
            style={styles.cover}
            onPress={onReveal}
            disabled={!onReveal}
            hitSlop={HIT_SLOP.s}
            accessibilityRole="button"
            accessibilityLabel={t('spoilers.reveal')}
            testID={testID ? `${testID}-reveal` : undefined}
          >
            <View style={styles.iconBadge}>
              <AppIcon icon={ViewOffSlashIcon} size={18} color={COLORS.white} />
            </View>
          </Pressable>
        )}
      </View>
    );
  }
);

SpoilerImage.displayName = 'SpoilerImage';

const styles = StyleSheet.create({
  container: {
    overflow: 'hidden',
  },
  cover: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
  },
});
