import { getImageUrl, TMDB_IMAGE_SIZES } from '@/src/api/tmdb';

import { ListShareCardData, ListShareCardItem, ShareCardFormat } from './shareCardTypes';

/** Width over height of a poster. */
export const POSTER_ASPECT = 2 / 3;

/** Tiles per size: portrait 3×3, square 3×2, landscape 4×2. */
const GRID_SHAPE: Record<ShareCardFormat, { columns: number; rows: number }> = {
  portrait: { columns: 3, rows: 3 },
  square: { columns: 3, rows: 2 },
  landscape: { columns: 4, rows: 2 },
};

/** How many entries the grid shows in this size. */
export const getGridTileCount = (format: ShareCardFormat) =>
  GRID_SHAPE[format].columns * GRID_SHAPE[format].rows;

/** Columns for `count` tiles: short lists get fewer, bigger columns instead of empty tiles. */
export function getGridColumns(count: number, format: ShareCardFormat): number {
  if (count <= 3) return Math.max(count, 1);
  if (count === 4) return 2;
  return GRID_SHAPE[format].columns;
}

/** The entries the grid shows, and how many more the last tile stands for. */
export function getGridTiles(data: ListShareCardData, format: ShareCardFormat) {
  const capacity = getGridTileCount(format);
  const tiles = data.items.slice(0, capacity);
  // The last tile is covered by "+N more" when the list doesn't fit.
  const more = data.itemCount > capacity ? data.itemCount - (capacity - 1) : 0;
  return { tiles, more };
}

/** The poster URL of a grid tile, or null when the entry has none. */
export const getGridPosterUrl = (item: ListShareCardItem) =>
  getImageUrl(item.posterPath, TMDB_IMAGE_SIZES.poster.large);
