import React, { forwardRef } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { ListGridLayout } from './ListGridLayout';
import { ShareCardLayout } from './ShareCardLayout';
import { getShareCardContent } from './shareCardContent';
import { resolveShareCardImages } from './shareCardImages';
import {
  SHARE_CARD_BACKGROUND,
  SHARE_CARD_DIMENSIONS,
  ShareCardData,
  ShareCardFormat,
  ShareCardIdentity,
  ShareCardStyle,
} from './shareCardTypes';

interface ShareCardProps {
  data: ShareCardData;
  format: ShareCardFormat;
  identity: ShareCardIdentity | null;
  note?: string | null;
  cardStyle?: ShareCardStyle;
  /** Rank numbers on a list's Grid style. */
  showRankNumbers?: boolean;
  onImageSettled?: (key: string) => void;
}

/** Renders a card at its full export size. Callers scale it down to preview it. */
export const ShareCard = forwardRef<View, ShareCardProps>(
  (
    { data, format, identity, note, cardStyle = 'classic', showRankNumbers = true, onImageSettled },
    ref
  ) => {
    const { t } = useTranslation();
    // Grid is a list style; any other card asked for it is drawn in the classic style.
    const isGrid = cardStyle === 'grid' && data.kind === 'list';
    const style = cardStyle === 'grid' && !isGrid ? 'classic' : cardStyle;
    const images = resolveShareCardImages(data, format, style);

    return (
      <View
        ref={ref}
        collapsable={false}
        style={{
          ...SHARE_CARD_DIMENSIONS[format],
          backgroundColor: SHARE_CARD_BACKGROUND,
          overflow: 'hidden',
        }}
      >
        {isGrid ? (
          <ListGridLayout
            data={data}
            format={format}
            identity={identity}
            note={note}
            showRankNumbers={showRankNumbers}
            backgroundUrl={images.backgroundUrl}
            onImageSettled={onImageSettled}
          />
        ) : (
          <ShareCardLayout
            content={getShareCardContent(data, t)}
            images={images}
            format={format}
            cardStyle={style}
            identity={identity}
            note={note}
            onImageSettled={onImageSettled}
          />
        )}
      </View>
    );
  }
);

ShareCard.displayName = 'ShareCard';
