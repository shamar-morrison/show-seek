jest.mock(
  'firebase-admin/firestore',
  () => ({
    FieldValue: { delete: jest.fn(() => 'FIELD_DELETE') },
    Timestamp: { now: jest.fn(() => 'NOW') },
  }),
  { virtual: true }
);

import { buildRewatchDocWrite, planEpisodeImport } from '../../functions/src/episodeRewatchImport';

const at = (iso: string) => Date.parse(iso);
const plays = [
  { watchedAt: at('2025-03-10T20:00:00.000Z') },
  { watchedAt: at('2025-08-15T21:00:00.000Z') },
];

describe('planEpisodeImport', () => {
  it('leaves an episode played once to the import’s usual rule', () => {
    expect(planEpisodeImport(undefined, undefined, plays.slice(0, 1), 'tvtime')).toEqual({
      kind: 'usual',
    });
  });

  it('names rewatches with the import’s prefix', () => {
    const plan = planEpisodeImport(undefined, undefined, plays, 'simkl');
    expect(plan).toEqual({
      added: 1,
      firstWatchedAt: at('2025-03-10T20:00:00.000Z'),
      kind: 'merge',
      overLimit: 0,
      remove: [],
      set: { [`simkl-t${at('2025-08-15T21:00:00.000Z')}`]: at('2025-08-15T21:00:00.000Z') },
    });
  });

  it('reads a first watch stored as millis, a Timestamp or a date string', () => {
    const first = at('2025-03-10T20:00:00.000Z');
    [first, { toMillis: () => first }, new Date(first).toISOString()].forEach((watchedAt) => {
      const plan = planEpisodeImport({ watchedAt }, undefined, plays, 'tvtime');
      expect(plan).toMatchObject({ added: 1, firstWatchedAt: null, kind: 'merge' });
    });
  });

  it('keeps an episode with rewatches when the plays add nothing', () => {
    const plan = planEpisodeImport(
      { watchedAt: at('2025-03-10T20:00:00.000Z') },
      { local: at('2025-08-15T21:00:00.000Z') },
      plays.slice(0, 1),
      'tvtime'
    );
    expect(plan).toEqual({ kind: 'keep', overLimit: 0 });
  });
});

describe('planEpisodeImport at the rewatch limit', () => {
  it('counts the plays left out of an episode that is already full', () => {
    const stored = Object.fromEntries(
      Array.from({ length: 100 }, (_, index) => [`r${index}`, 2_000 + index])
    );
    const plays = Array.from({ length: 103 }, (_, index) => ({ watchedAt: 1_000 + index * 10 }));
    expect(planEpisodeImport({ watchedAt: 1_000 }, stored, plays, 'tvtime')).toEqual({
      kind: 'keep',
      overLimit: 2,
    });
  });

  it('counts nothing when every play is already there', () => {
    const plan = planEpisodeImport(
      { watchedAt: 1_000 },
      { r: 2_000 },
      [{ watchedAt: 1_000 }, { watchedAt: 2_000 }],
      'tvtime'
    );
    expect(plan).toEqual({ kind: 'keep', overLimit: 0 });
  });
});

describe('buildRewatchDocWrite', () => {
  it('writes additions and removals in one write, or nothing', () => {
    expect(buildRewatchDocWrite({ remove: {}, set: {} })).toBeNull();
    expect(
      buildRewatchDocWrite({ remove: { '1_1': ['old'] }, set: { '1_1': { new: 5 } } })
    ).toEqual({ episodes: { '1_1': { new: 5, old: 'FIELD_DELETE' } }, updatedAt: 'NOW' });
  });
});
