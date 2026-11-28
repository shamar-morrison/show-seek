import { Image, ImageProps } from 'expo-image';
import React, { memo, useEffect, useState } from 'react';
import { View, ViewStyle } from 'react-native';
import { ImagePlaceholder, PlaceholderType } from './ImagePlaceholder';

interface MediaImageProps extends Omit<ImageProps, 'source'> {
  source: { uri: string | null | undefined } | string | number | null | undefined;
  placeholderStyle?: ViewStyle;
  placeholderType?: PlaceholderType;
  /** Override for the placeholder background (defaults to COLORS.surface) */
  placeholderBackgroundColor?: string;
}

/**
 * A wrapper around expo-image's Image component that automatically handles
 * missing or failed images by displaying a placeholder.
 * Memoized to prevent unnecessary re-renders.
 */
/**
 * Compares by value: callers often build the position object on each render (the profile
 * backdrop's chosen part), and a moved part has to redraw.
 */
function sameContentPosition(a: ImageProps['contentPosition'], b: ImageProps['contentPosition']) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].every(
    (key) => (a as Record<string, unknown>)[key] === (b as Record<string, unknown>)[key]
  );
}

export const MediaImage = memo(
  ({
    source,
    style,
    placeholderStyle,
    placeholderType = 'movie',
    placeholderBackgroundColor,
    ...props
  }: MediaImageProps) => {
    const [hasError, setHasError] = useState(false);

    const uri =
      typeof source === 'object' && source !== null && 'uri' in source ? source.uri : null;

    useEffect(() => {
      // Clear stale error state whenever the image source changes.
      setHasError(false);
    }, [uri]);

    const shouldShowPlaceholder = !uri || hasError;

    if (shouldShowPlaceholder) {
      return (
        <View style={[style, placeholderStyle, { overflow: 'hidden' }]}>
          <ImagePlaceholder type={placeholderType} backgroundColor={placeholderBackgroundColor} />
        </View>
      );
    }

    // Normalize source to ensure uri is never null (convert null to undefined)
    const imageSource =
      typeof source === 'object' && source !== null && 'uri' in source
        ? { uri: source.uri ?? undefined }
        : source;

    return (
      <Image
        {...props}
        source={imageSource}
        style={style}
        onError={() => setHasError(true)}
        transition={{ duration: 200 }}
        recyclingKey={uri}
      />
    );
  },
  (prevProps, nextProps) => {
    // Custom comparison focusing on source URI and style
    const prevUri =
      typeof prevProps.source === 'object' && prevProps.source !== null && 'uri' in prevProps.source
        ? prevProps.source.uri
        : prevProps.source;
    const nextUri =
      typeof nextProps.source === 'object' && nextProps.source !== null && 'uri' in nextProps.source
        ? nextProps.source.uri
        : nextProps.source;

    return (
      prevUri === nextUri &&
      prevProps.style === nextProps.style &&
      prevProps.placeholderType === nextProps.placeholderType &&
      prevProps.placeholderBackgroundColor === nextProps.placeholderBackgroundColor &&
      prevProps.contentFit === nextProps.contentFit &&
      // Spoiler protection blurs and unblurs the same image.
      prevProps.blurRadius === nextProps.blurRadius &&
      sameContentPosition(prevProps.contentPosition, nextProps.contentPosition)
    );
  }
);

MediaImage.displayName = 'MediaImage';
