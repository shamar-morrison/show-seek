import { COLORS, FONT_FAMILY, hexToRGBA } from '@/src/constants/theme';
import { useAccentColor } from '@/src/context/AccentColorProvider';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LayoutChangeEvent, StyleSheet, View } from 'react-native';

import { CardText } from './CardText';
import { getGridColumns, getGridPosterUrl, getGridTiles, POSTER_ASPECT } from './listGrid';
import { ShareCardFooter } from './ShareCardFooter';
import { getBackgroundImageKey } from './shareCardImages';
import {
  ListShareCardData,
  ListShareCardItem,
  SHARE_CARD_BACKGROUND,
  ShareCardFormat,
  ShareCardIdentity,
} from './shareCardTypes';

const FALLBACK_GRADIENT = ['#1a1a2e', '#16213e', '#0f3460'] as const;
const NOTE_COLOR = '#E8E6E1';

const LAYOUT = {
  portrait: {
    paddingHorizontal: 72,
    paddingTop: 120,
    paddingBottom: 104,
    title: 76,
    titleLineHeight: 86,
    titleLines: 2,
    meta: 40,
    note: 36,
    noteLineHeight: 50,
    noteLines: 3,
    gap: 48,
    tileGap: 28,
    tileRadius: 22,
  },
  square: {
    paddingHorizontal: 64,
    paddingTop: 56,
    paddingBottom: 64,
    title: 56,
    titleLineHeight: 64,
    titleLines: 1,
    meta: 30,
    note: 28,
    noteLineHeight: 38,
    noteLines: 2,
    gap: 28,
    tileGap: 20,
    tileRadius: 18,
  },
  landscape: {
    padding: 80,
    paddingBottom: 72,
    columnWidth: 600,
    title: 72,
    titleLineHeight: 82,
    titleLines: 3,
    meta: 36,
    note: 34,
    noteLineHeight: 46,
    noteLines: 4,
    gap: 40,
    tileGap: 24,
    tileRadius: 20,
  },
} as const;

interface ListGridLayoutProps {
  data: ListShareCardData;
  format: ShareCardFormat;
  identity: ShareCardIdentity | null;
  note?: string | null;
  showRankNumbers: boolean;
  backgroundUrl: string | null;
  onImageSettled?: (key: string) => void;
}

/** A list as a grid of its posters, in order, with rank numbers. */
export function ListGridLayout({
  data,
  format,
  identity,
  note,
  showRankNumbers,
  backgroundUrl,
  onImageSettled,
}: ListGridLayoutProps) {
  const { t } = useTranslation();
  const { tiles, more } = getGridTiles(data, format);
  const meta = `${data.itemCount} ${t('common.item', { count: data.itemCount })}`;
  const footer = (
    <ShareCardFooter format={format} identity={identity} onImageSettled={onImageSettled} />
  );
  const grid = (
    <PosterGrid
      tiles={tiles}
      more={more}
      format={format}
      showRankNumbers={showRankNumbers}
      onImageSettled={onImageSettled}
    />
  );

  return (
    <View style={styles.container} testID="share-card-grid-layout">
      {backgroundUrl ? (
        <Image
          source={{ uri: backgroundUrl }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          blurRadius={40}
          onLoadEnd={() => onImageSettled?.(getBackgroundImageKey(backgroundUrl))}
        />
      ) : (
        <LinearGradient colors={[...FALLBACK_GRADIENT]} style={StyleSheet.absoluteFill} />
      )}
      <LinearGradient
        colors={[
          hexToRGBA(SHARE_CARD_BACKGROUND, 0.55),
          hexToRGBA(SHARE_CARD_BACKGROUND, 0.8),
          hexToRGBA(SHARE_CARD_BACKGROUND, 0.94),
        ]}
        style={StyleSheet.absoluteFill}
      />

      {format === 'landscape' ? (
        <View
          style={[
            styles.fill,
            { padding: LAYOUT.landscape.padding, paddingBottom: LAYOUT.landscape.paddingBottom },
          ]}
        >
          <View style={[styles.landscapeRow, { gap: LAYOUT.landscape.gap }]}>
            {grid}
            <View style={[styles.landscapeColumn, { width: LAYOUT.landscape.columnWidth }]}>
              <Heading name={data.listName} meta={meta} format="landscape" note={note} />
            </View>
          </View>
          <View style={{ marginTop: LAYOUT.landscape.gap }}>{footer}</View>
        </View>
      ) : (
        <View
          style={[
            styles.fill,
            {
              paddingHorizontal: LAYOUT[format].paddingHorizontal,
              paddingTop: LAYOUT[format].paddingTop,
              paddingBottom: LAYOUT[format].paddingBottom,
            },
          ]}
        >
          <Heading name={data.listName} meta={meta} format={format} centered />
          <View style={[styles.fill, { marginVertical: LAYOUT[format].gap }]}>{grid}</View>
          {!!note && (
            <CardText
              style={[
                styles.note,
                styles.centered,
                {
                  fontSize: LAYOUT[format].note,
                  lineHeight: LAYOUT[format].noteLineHeight,
                  marginBottom: LAYOUT[format].gap,
                },
              ]}
              numberOfLines={LAYOUT[format].noteLines}
              testID="share-card-note"
            >
              {note}
            </CardText>
          )}
          {footer}
        </View>
      )}
    </View>
  );
}

interface HeadingProps {
  name: string;
  meta: string;
  format: ShareCardFormat;
  centered?: boolean;
  /** Only landscape puts the note beside the grid; the other sizes put it under it. */
  note?: string | null;
}

function Heading({ name, meta, format, centered, note }: HeadingProps) {
  const layout = LAYOUT[format];
  return (
    <View>
      <CardText
        style={[
          styles.title,
          centered && styles.centered,
          { fontSize: layout.title, lineHeight: layout.titleLineHeight },
        ]}
        numberOfLines={layout.titleLines}
        testID="share-card-title"
      >
        {name}
      </CardText>
      <CardText
        style={[styles.meta, centered && styles.centered, { fontSize: layout.meta }]}
        numberOfLines={1}
      >
        {meta}
      </CardText>
      {!!note && (
        <CardText
          style={[
            styles.note,
            { fontSize: layout.note, lineHeight: layout.noteLineHeight, marginTop: layout.gap },
          ]}
          numberOfLines={layout.noteLines}
          testID="share-card-note"
        >
          {note}
        </CardText>
      )}
    </View>
  );
}

interface PosterGridProps {
  tiles: ListShareCardItem[];
  more: number;
  format: ShareCardFormat;
  showRankNumbers: boolean;
  onImageSettled?: (key: string) => void;
}

/**
 * The posters, sized to the room left once the name, note and footer are laid out. It measures
 * that room first, so tiles (and their images) appear one layout pass later.
 */
function PosterGrid({ tiles, more, format, showRankNumbers, onImageSettled }: PosterGridProps) {
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const { tileGap, tileRadius } = LAYOUT[format];
  const columns = getGridColumns(tiles.length, format);
  const rows = Math.ceil(tiles.length / columns);

  const handleLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setSize((current) =>
      current?.width === width && current.height === height ? current : { width, height }
    );
  };

  let tileWidth = 0;
  if (size) {
    const byWidth = (size.width - tileGap * (columns - 1)) / columns;
    const byHeight = ((size.height - tileGap * (rows - 1)) / rows) * POSTER_ASPECT;
    tileWidth = Math.max(Math.floor(Math.min(byWidth, byHeight)), 0);
  }
  const tileHeight = Math.floor(tileWidth / POSTER_ASPECT);

  const tileRows: ListShareCardItem[][] = [];
  for (let index = 0; index < tiles.length; index += columns) {
    tileRows.push(tiles.slice(index, index + columns));
  }

  return (
    <View style={[styles.fill, styles.gridArea]} onLayout={handleLayout} testID="share-card-grid">
      {tileWidth > 0 &&
        tileRows.map((row, rowIndex) => (
          <View
            key={rowIndex}
            style={[styles.gridRow, { gap: tileGap, marginTop: rowIndex > 0 ? tileGap : 0 }]}
          >
            {row.map((item, columnIndex) => {
              const index = rowIndex * columns + columnIndex;
              return (
                <GridTile
                  key={index}
                  item={item}
                  rank={index + 1}
                  width={tileWidth}
                  height={tileHeight}
                  radius={tileRadius}
                  showRank={showRankNumbers}
                  more={more > 0 && index === tiles.length - 1 ? more : 0}
                  onImageSettled={onImageSettled}
                />
              );
            })}
          </View>
        ))}
    </View>
  );
}

interface GridTileProps {
  item: ListShareCardItem;
  rank: number;
  width: number;
  height: number;
  radius: number;
  showRank: boolean;
  more: number;
  onImageSettled?: (key: string) => void;
}

function GridTile({
  item,
  rank,
  width,
  height,
  radius,
  showRank,
  more,
  onImageSettled,
}: GridTileProps) {
  const { t } = useTranslation();
  const { accentColor } = useAccentColor();
  const url = getGridPosterUrl(item);
  const badgeSize = Math.round(width * 0.2);

  return (
    <View
      style={[styles.tile, { width, height, borderRadius: radius }]}
      testID="share-card-grid-tile"
    >
      {/* Under the poster, so a missing or slow poster still leaves the title readable. */}
      <View style={[styles.tileFallback, { padding: Math.round(width * 0.08) }]}>
        <CardText
          style={[styles.tileTitle, { fontSize: Math.round(width * 0.1) }]}
          numberOfLines={3}
        >
          {item.title}
        </CardText>
      </View>
      {url && (
        <Image
          source={{ uri: url }}
          style={[StyleSheet.absoluteFill, { borderRadius: radius }]}
          contentFit="cover"
          onLoadEnd={() => onImageSettled?.(url)}
        />
      )}
      {!!item.label && (
        <View
          style={[
            styles.label,
            {
              left: Math.round(width * 0.06),
              bottom: Math.round(width * 0.06),
              borderRadius: Math.round(width * 0.05),
              paddingHorizontal: Math.round(width * 0.04),
              paddingVertical: Math.round(width * 0.015),
            },
          ]}
        >
          <CardText
            style={[styles.labelText, { fontSize: Math.round(width * 0.075) }]}
            numberOfLines={1}
          >
            {item.label}
          </CardText>
        </View>
      )}
      {showRank && (
        <View
          style={[
            styles.rank,
            {
              backgroundColor: accentColor,
              width: badgeSize,
              height: badgeSize,
              borderRadius: badgeSize / 2,
              left: Math.round(width * 0.06),
              top: Math.round(width * 0.06),
            },
          ]}
          testID="share-card-grid-rank"
        >
          <CardText style={[styles.rankText, { fontSize: Math.round(badgeSize * 0.55) }]}>
            {rank}
          </CardText>
        </View>
      )}
      {more > 0 && (
        <View style={[styles.more, { borderRadius: radius }]} testID="share-card-grid-more">
          <CardText style={[styles.moreCount, { fontSize: Math.round(width * 0.22) }]}>
            {`+${more}`}
          </CardText>
          <CardText style={[styles.moreLabel, { fontSize: Math.round(width * 0.1) }]}>
            {t('shareCard.moreTile')}
          </CardText>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: SHARE_CARD_BACKGROUND,
  },
  fill: {
    flex: 1,
  },
  centered: {
    textAlign: 'center',
  },
  title: {
    fontFamily: FONT_FAMILY.bold,
    color: COLORS.white,
  },
  meta: {
    fontFamily: FONT_FAMILY.regular,
    color: COLORS.textSecondary,
    marginTop: 12,
  },
  note: {
    fontFamily: FONT_FAMILY.boldItalic,
    color: NOTE_COLOR,
  },
  landscapeRow: {
    flex: 1,
    flexDirection: 'row',
  },
  landscapeColumn: {
    justifyContent: 'center',
  },
  gridArea: {
    justifyContent: 'center',
  },
  gridRow: {
    flexDirection: 'row',
    justifyContent: 'center',
  },
  tile: {
    overflow: 'hidden',
    backgroundColor: COLORS.surface,
  },
  tileFallback: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'flex-end',
  },
  tileTitle: {
    fontFamily: FONT_FAMILY.semiBold,
    color: COLORS.textSecondary,
  },
  label: {
    position: 'absolute',
    backgroundColor: 'rgba(12,12,14,0.78)',
  },
  labelText: {
    fontFamily: FONT_FAMILY.semiBold,
    color: COLORS.white,
  },
  rank: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankText: {
    fontFamily: FONT_FAMILY.bold,
    color: COLORS.white,
  },
  more: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(12,12,14,0.74)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  moreCount: {
    fontFamily: FONT_FAMILY.bold,
    color: COLORS.white,
  },
  moreLabel: {
    fontFamily: FONT_FAMILY.semiBold,
    color: COLORS.white,
  },
});
