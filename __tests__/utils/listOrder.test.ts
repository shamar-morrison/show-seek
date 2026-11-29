import {
  compareCustomOrder,
  orderByBaseline,
  planFirstMove,
  getItemPosition,
  hasManualOrder,
  planMove,
  POSITION_STEP,
  positionBetween,
  sortByCustomOrder,
} from '@/src/utils/listOrder';

const item = (id: number, addedAt: number, position?: number) => ({
  id,
  media_type: 'movie' as const,
  addedAt,
  ...(position === undefined ? {} : { position }),
});

const ids = (items: { id: number }[]) => items.map((entry) => entry.id);

/** The list after applying a move's writes, in custom order. */
const apply = <T extends ReturnType<typeof item>>(
  ordered: T[],
  updates: { item: T; position: number }[]
) =>
  sortByCustomOrder(
    ordered.map((entry) => {
      const update = updates.find((candidate) => candidate.item === entry);
      return update ? { ...entry, position: update.position } : entry;
    })
  );

describe('custom order', () => {
  it('places items without a position at their added date', () => {
    expect(getItemPosition(item(1, 500))).toBe(500);
    expect(getItemPosition(item(1, 500, 7))).toBe(7);
    expect(hasManualOrder([item(1, 1), item(2, 2)])).toBe(false);
    expect(hasManualOrder([item(1, 1), item(2, 2, 0)])).toBe(true);
  });

  it('sorts by position, then added date, so ties stay stable', () => {
    const list = [item(3, 30, 5), item(1, 10), item(2, 20, 5)];

    expect(ids(sortByCustomOrder(list))).toEqual([2, 3, 1]);
    expect(compareCustomOrder(item(1, 1, 5), item(2, 2, 5))).toBeLessThan(0);
  });

  it('puts new items (newest added date) at the bottom', () => {
    expect(ids(sortByCustomOrder([item(2, 2000), item(1, 1000)]))).toEqual([1, 2]);
  });
});

describe('positionBetween', () => {
  it('splits a gap, or goes a step past the ends', () => {
    expect(positionBetween(10, 20)).toBe(15);
    expect(positionBetween(undefined, 20)).toBe(20 - POSITION_STEP);
    expect(positionBetween(10, undefined)).toBe(10 + POSITION_STEP);
  });

  it('gives up on a gap too small to split', () => {
    expect(positionBetween(10, 10)).toBeNull();
    expect(positionBetween(10, 10.0001)).toBeNull();
  });
});

describe('planMove', () => {
  const list = [item(1, 100), item(2, 200), item(3, 300), item(4, 400)];

  it('writes only the moved item for an ordinary move', () => {
    const updates = planMove(list, 3, 1);

    expect(updates).toEqual([{ item: list[3], position: 150 }]);
    expect(ids(apply(list, updates))).toEqual([1, 4, 2, 3]);
  });

  it('moves to the top and bottom', () => {
    expect(ids(apply(list, planMove(list, 2, 0)))).toEqual([3, 1, 2, 4]);
    expect(ids(apply(list, planMove(list, 0, 3)))).toEqual([2, 3, 4, 1]);
  });

  it('does nothing for a move to the same place or out of range', () => {
    expect(planMove(list, 1, 1)).toEqual([]);
    expect(planMove(list, 9, 0)).toEqual([]);
  });

  it('clamps a position past the end to the bottom', () => {
    expect(ids(apply(list, planMove(list, 0, 99)))).toEqual([2, 3, 4, 1]);
  });

  it('respaces neighbours when the gap has run out', () => {
    const crowded = [item(1, 1, 10), item(2, 2, 10), item(3, 3, 10), item(4, 4, 50)];

    const updates = planMove(crowded, 3, 1);

    expect(updates.length).toBeGreaterThan(1);
    expect(ids(apply(crowded, updates))).toEqual([1, 4, 2, 3]);
    const positions = apply(crowded, updates).map(getItemPosition);
    expect(new Set(positions).size).toBe(positions.length);
  });

  it('respaces the whole list when even the neighbourhood is crowded', () => {
    const crowded = Array.from({ length: 30 }, (_, index) => item(index + 1, index, 5));
    crowded.push(item(31, 31, 5.0001));

    const updates = planMove(crowded, 30, 15);

    const result = apply(crowded, updates);
    expect(result[15].id).toBe(31);
    const positions = result.map(getItemPosition);
    expect(new Set(positions).size).toBe(positions.length);
  });

  it('keeps many moves into the same gap in order', () => {
    let ordered = [item(1, 100), item(2, 200), item(3, 300)];
    for (let round = 0; round < 80; round += 1) {
      // Keep dropping the last item just after the first.
      ordered = apply(ordered, planMove(ordered, ordered.length - 1, 1));
    }
    const positions = ordered.map(getItemPosition);

    expect(new Set(positions).size).toBe(positions.length);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
  });
});

describe('a list never ordered by hand', () => {
  const list = [item(1, 100), item(2, 200), item(3, 300)];

  it('follows the order its screen showed, newest first for anything left out', () => {
    expect(ids(orderByBaseline(list, ['movie-2']))).toEqual([2, 3, 1]);
    expect(ids(orderByBaseline(list, undefined))).toEqual([3, 2, 1]);
  });

  it('saves every position on the first move, below any added date', () => {
    const shown = orderByBaseline(list, ['movie-1', 'movie-2', 'movie-3']);

    const updates = planFirstMove(shown, 2, 0);

    expect(updates.map(({ item: entry, position }) => [entry.id, position])).toEqual([
      [3, 0],
      [1, POSITION_STEP],
      [2, POSITION_STEP * 2],
    ]);
    // An item added later (added dates are real timestamps) still lands at the bottom.
    expect(ids(apply([...shown, item(4, Date.UTC(2026, 10, 28))], updates))).toEqual([3, 1, 2, 4]);
  });

  it('writes nothing for a drop in the same place', () => {
    expect(planFirstMove(list, 1, 1)).toEqual([]);
  });
});
