import { getListItemKey, type ListItemRef } from '@/src/utils/listItemKeys';
import { toMillis } from '@/src/utils/timestamps';

/**
 * Manual order for lists (see docs/list-custom-order-plan.md). Each item may store a `position`;
 * an item without one sits at its `addedAt`, so existing lists need no migration and new items
 * land at the bottom. Moving an item writes only its own position, between its new neighbours'.
 */

/**
 * Lists this long or shorter can be dragged; longer ones reorder with "Move to…". Every draggable
 * row is built up front (the drag library doesn't virtualize), so this keeps the first paint
 * quick.
 */
export const REORDER_DRAG_LIMIT = 100;

/** How far past the ends a move to the top or bottom goes, and the spacing when renumbering. */
export const POSITION_STEP = 1000;

/** Gaps smaller than this lose precision at midpoint, so neighbours get fresh positions. */
const MIN_POSITION_GAP = 1e-3;

/** Items renumbered on each side of a drop when its gap has run out. */
const RENUMBER_RADIUS = 10;

export interface OrderableItem extends ListItemRef {
  position?: number;
  addedAt: unknown;
}

/** Where an item sits in custom order. */
export const getItemPosition = (item: OrderableItem): number =>
  typeof item.position === 'number' && Number.isFinite(item.position)
    ? item.position
    : (toMillis(item.addedAt) ?? 0);

/** Custom order, with ties (two devices dropping into the same gap) kept stable. */
export function compareCustomOrder(a: OrderableItem, b: OrderableItem): number {
  return (
    getItemPosition(a) - getItemPosition(b) ||
    (toMillis(a.addedAt) ?? 0) - (toMillis(b.addedAt) ?? 0) ||
    (getListItemKey(a) ?? '').localeCompare(getListItemKey(b) ?? '')
  );
}

export const sortByCustomOrder = <T extends OrderableItem>(items: readonly T[]): T[] =>
  [...items].sort(compareCustomOrder);

/** Whether any item has been placed by hand. */
export const hasManualOrder = (items: readonly OrderableItem[]): boolean =>
  items.some((item) => typeof item.position === 'number');

/** A position strictly between two others, or null when the gap is too small to split. */
export function positionBetween(before?: number, after?: number): number | null {
  if (before === undefined && after === undefined) return 0;
  if (before === undefined) return after! - POSITION_STEP;
  if (after === undefined) return before + POSITION_STEP;
  if (after - before < MIN_POSITION_GAP * 2) return null;
  const middle = (before + after) / 2;
  return middle > before && middle < after ? middle : null;
}

export interface PositionUpdate<T> {
  item: T;
  position: number;
}

/**
 * The positions to write to move `ordered[fromIndex]` to `toIndex` (indexes into `ordered`, the
 * whole list in custom order). Usually just the moved item; when its new gap is too small, a few
 * neighbours too, or rarely the whole list.
 */
export function planMove<T extends OrderableItem>(
  ordered: readonly T[],
  fromIndex: number,
  toIndex: number
): PositionUpdate<T>[] {
  const last = ordered.length - 1;
  if (fromIndex < 0 || fromIndex > last || fromIndex === toIndex) return [];
  const target = Math.min(Math.max(toIndex, 0), last);
  if (target === fromIndex) return [];

  const moved = ordered[fromIndex];
  const next = ordered.filter((_, index) => index !== fromIndex);
  next.splice(target, 0, moved);

  const before = next[target - 1];
  const after = next[target + 1];
  const position = positionBetween(
    before ? getItemPosition(before) : undefined,
    after ? getItemPosition(after) : undefined
  );
  if (position !== null) return [{ item: moved, position }];

  return renumber(next, target);
}

/** Fresh, evenly spaced positions around `center`, widening to the whole list if needed. */
function renumber<T extends OrderableItem>(next: T[], center: number): PositionUpdate<T>[] {
  const start = Math.max(center - RENUMBER_RADIUS, 0);
  const end = Math.min(center + RENUMBER_RADIUS, next.length - 1);
  const low = start > 0 ? getItemPosition(next[start - 1]) : undefined;
  const high = end < next.length - 1 ? getItemPosition(next[end + 1]) : undefined;
  const count = end - start + 1;

  let positions: number[];
  if (low !== undefined && high !== undefined) {
    const step = (high - low) / (count + 1);
    if (step < MIN_POSITION_GAP) {
      // The whole neighbourhood is crowded: space the entire list out again.
      return changedOnly(
        next,
        next.map((_, index) => index * POSITION_STEP)
      );
    }
    positions = Array.from({ length: count }, (_, index) => low + step * (index + 1));
  } else if (low !== undefined) {
    positions = Array.from({ length: count }, (_, index) => low + POSITION_STEP * (index + 1));
  } else if (high !== undefined) {
    positions = Array.from({ length: count }, (_, index) => high - POSITION_STEP * (count - index));
  } else {
    positions = Array.from({ length: count }, (_, index) => index * POSITION_STEP);
  }

  return changedOnly(next.slice(start, end + 1), positions);
}

const changedOnly = <T extends OrderableItem>(items: T[], positions: number[]) =>
  items
    .map((item, index) => ({ item, position: positions[index] }))
    .filter(({ item, position }) => item.position !== position);

/**
 * Orders a list that has never been ordered by hand the way its screen showed it (`baseline`,
 * item keys in screen order). Items the screen left out (filtered) follow, newest first.
 */
export function orderByBaseline<T extends OrderableItem>(
  items: readonly T[],
  baseline: readonly string[] | undefined
): T[] {
  const rank = new Map((baseline ?? []).map((key, index) => [key, index]));
  return [...items].sort((a, b) => {
    const rankA = rank.get(getListItemKey(a) ?? '');
    const rankB = rank.get(getListItemKey(b) ?? '');
    if (rankA !== undefined && rankB !== undefined) return rankA - rankB;
    if (rankA !== undefined) return -1;
    if (rankB !== undefined) return 1;
    return (toMillis(b.addedAt) ?? 0) - (toMillis(a.addedAt) ?? 0);
  });
}

/**
 * The first move in a list never ordered by hand: positions for every item, in `ordered` with
 * the move applied, so the order the user saw is kept from then on. Positions start at 0, below
 * any added date, so items added later still land at the bottom. One write per stored page.
 */
export function planFirstMove<T extends OrderableItem>(
  ordered: readonly T[],
  fromIndex: number,
  toIndex: number
): PositionUpdate<T>[] {
  const last = ordered.length - 1;
  if (fromIndex < 0 || fromIndex > last) return [];
  const target = Math.min(Math.max(toIndex, 0), last);
  if (target === fromIndex) return [];
  const next = ordered.filter((_, index) => index !== fromIndex);
  next.splice(target, 0, ordered[fromIndex]);
  return next.map((item, index) => ({ item, position: index * POSITION_STEP }));
}
