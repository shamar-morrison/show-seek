import { groupPlaysForParts } from '@/src/utils/fileImportParts';

const plays = (season: number, episode: number, count: number) =>
  Array.from({ length: count }, (_, index) => ({ episode, season, watchedAt: index }));

describe('groupPlaysForParts', () => {
  it('never splits one episode’s plays across parts', () => {
    // Part 1 fills up to 3 plays; S1E2's three plays must stay together.
    const groups = groupPlaysForParts([...plays(1, 1, 2), ...plays(1, 2, 3)], 4);
    expect(groups.map((group) => group.map((play) => `${play.season}x${play.episode}`))).toEqual([
      ['1x1', '1x1'],
      ['1x2', '1x2', '1x2'],
    ]);
  });

  it('keeps every part within the limit', () => {
    const groups = groupPlaysForParts(
      [...plays(1, 1, 3), ...plays(1, 2, 2), ...plays(1, 3, 3), ...plays(2, 1, 1)],
      4
    );
    expect(Math.max(...groups.map((group) => group.length))).toBeLessThanOrEqual(4);
    expect(groups.flat()).toHaveLength(9);
  });

  it('still prefers cutting at season boundaries', () => {
    const groups = groupPlaysForParts([...plays(1, 1, 1), ...plays(1, 2, 1), ...plays(2, 1, 3)], 4);
    expect(groups.map((group) => group.map((play) => play.season))).toEqual([
      [1, 1],
      [2, 2, 2],
    ]);
  });

  it('cuts an episode with more plays than a part holds at the limit', () => {
    const groups = groupPlaysForParts(plays(1, 1, 5), 2);
    expect(groups.map((group) => group.length)).toEqual([2, 2, 1]);
  });

  it('groups plays that arrive out of order', () => {
    const groups = groupPlaysForParts([...plays(1, 2, 1), ...plays(1, 1, 1), ...plays(1, 2, 1)], 2);
    expect(groups.map((group) => group.map((play) => play.episode))).toEqual([[1], [2, 2]]);
  });
});
