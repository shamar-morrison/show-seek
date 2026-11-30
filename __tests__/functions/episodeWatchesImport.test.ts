import {
  FIRST_WATCH_ID,
  MAX_REWATCHES_PER_EPISODE,
  getImportedWatchId,
  mergeImportedPlays,
  planEpisodeWatches,
} from '../../functions/src/shared/episodeWatches';

const at = (iso: string) => Date.parse(iso);

// FROM S1E1 in a real Trakt export: four plays, two of them 30 minutes apart.
const FROM_PLAYS = [
  { id: 14671752994, watchedAt: at('2026-02-06T20:07:00.000Z') },
  { id: 12016762059, watchedAt: at('2026-02-06T19:37:00.000Z') },
  { id: 14671752993, watchedAt: at('2025-08-15T21:00:00.000Z') },
  { id: 14671752992, watchedAt: at('2025-03-10T20:00:00.000Z') },
];

describe('mergeImportedPlays', () => {
  it('brings every play into an episode not watched yet, earliest first', () => {
    const merged = mergeImportedPlays([], FROM_PLAYS)!;
    expect(merged).toHaveLength(4);
    const plan = planEpisodeWatches(merged);
    expect(plan.firstWatchedAt).toBe(at('2025-03-10T20:00:00.000Z'));
    expect(Object.keys(plan.rewatches).sort()).toEqual([
      'trakt-12016762059',
      'trakt-14671752993',
      'trakt-14671752994',
    ]);
  });

  it('adds only the missing plays when an earlier import kept the latest one', () => {
    const existing = [{ id: FIRST_WATCH_ID, watchedAt: at('2026-02-06T20:07:00.000Z') }];
    const merged = mergeImportedPlays(existing, FROM_PLAYS)!;
    expect(merged).toHaveLength(4);
    expect(merged[0]).toEqual(existing[0]);
    const plan = planEpisodeWatches(merged);
    expect(plan.firstWatchedAt).toBe(at('2025-03-10T20:00:00.000Z'));
    // The old first watch becomes a rewatch, taking the earliest play's id.
    expect(plan.rewatches['trakt-14671752992']).toBe(at('2026-02-06T20:07:00.000Z'));
  });

  it('matches a watch marked in both apps on different days instead of counting it twice', () => {
    const existing = [{ id: FIRST_WATCH_ID, watchedAt: at('2024-05-02T21:00:00.000Z') }];
    const plays = [
      { id: 1, watchedAt: at('2024-05-01T20:00:00.000Z') },
      { id: 2, watchedAt: at('2025-06-01T20:00:00.000Z') },
    ];
    const merged = mergeImportedPlays(existing, plays)!;
    // The matched watch keeps its id but takes the play's date.
    expect(merged).toEqual([
      { id: FIRST_WATCH_ID, watchedAt: at('2024-05-01T20:00:00.000Z') },
      { id: 'trakt-2', watchedAt: at('2025-06-01T20:00:00.000Z') },
    ]);
  });

  it('replaces a whole-season mark date with the real play dates', () => {
    // FROM S1E1 marked with its season in ShowSeek on 27 Mar 2026, then four plays from Trakt.
    const existing = [{ id: FIRST_WATCH_ID, watchedAt: at('2026-03-27T04:46:46.197Z') }];
    const plan = planEpisodeWatches(mergeImportedPlays(existing, FROM_PLAYS)!);
    expect(plan.firstWatchedAt).toBe(at('2025-03-10T20:00:00.000Z'));
    expect(Object.values(plan.rewatches).sort()).toEqual(
      [
        at('2025-08-15T21:00:00.000Z'),
        at('2026-02-06T19:37:00.000Z'),
        at('2026-02-06T20:07:00.000Z'),
      ].sort()
    );
  });

  it('adds nothing when the episode already has as many watches as plays', () => {
    const existing = [
      { id: FIRST_WATCH_ID, watchedAt: at('2024-01-01T00:00:00.000Z') },
      { id: 'abc', watchedAt: at('2024-02-01T00:00:00.000Z') },
    ];
    expect(mergeImportedPlays(existing, FROM_PLAYS.slice(0, 2))).toBeNull();
  });

  it('changes nothing when the same plays are imported again', () => {
    const merged = mergeImportedPlays([], FROM_PLAYS)!;
    const plan = planEpisodeWatches(merged);
    const stored = [
      { id: FIRST_WATCH_ID, watchedAt: plan.firstWatchedAt! },
      ...Object.entries(plan.rewatches).map(([id, watchedAt]) => ({ id, watchedAt })),
    ];
    expect(mergeImportedPlays(stored, FROM_PLAYS)).toBeNull();
  });

  it('counts plays at the identical time once', () => {
    const plays = [
      { id: 1, watchedAt: at('2024-01-01T00:00:00.000Z') },
      { id: 2, watchedAt: at('2024-01-01T00:00:00.000Z') },
    ];
    expect(mergeImportedPlays([], plays)).toEqual([
      { id: 'trakt-1', watchedAt: at('2024-01-01T00:00:00.000Z') },
    ]);
  });

  it('keeps watch ids unique', () => {
    const existing = [
      { id: FIRST_WATCH_ID, watchedAt: at('2020-01-01T00:00:00.000Z') },
      { id: 'trakt-5', watchedAt: at('2020-01-02T00:00:00.000Z') },
    ];
    const plays = [
      { id: 1, watchedAt: at('2020-01-01T00:00:00.000Z') },
      { id: 2, watchedAt: at('2020-01-02T00:00:00.000Z') },
      { id: 5, watchedAt: at('2023-01-01T00:00:00.000Z') },
    ];
    expect(mergeImportedPlays(existing, plays)![2].id).toBe('trakt-5-2');
  });

  it('names plays without an id by their time', () => {
    expect(getImportedWatchId({ watchedAt: 1700000000000 })).toBe('trakt-t1700000000000');
    expect(getImportedWatchId({ id: 'bad id!', watchedAt: 5 })).toBe('trakt-t5');
  });

  it('leaves out the oldest plays past the rewatch limit, never existing watches', () => {
    const existing = [{ id: FIRST_WATCH_ID, watchedAt: 1_000 }];
    const plays = Array.from({ length: 150 }, (_, index) => ({
      id: index,
      watchedAt: 10_000 + index,
    }));
    const merged = mergeImportedPlays(existing, plays)!;
    expect(merged).toHaveLength(MAX_REWATCHES_PER_EPISODE + 1);
    // The existing watch stays, taking the date of the play it matched.
    expect(merged[0]).toEqual({ id: FIRST_WATCH_ID, watchedAt: 10_000 });
    const added = merged.slice(1).map((watch) => watch.watchedAt);
    expect(Math.min(...added)).toBe(10_000 + 50);
  });

  it('keeps the earliest play as the first watch of a new episode past the rewatch limit', () => {
    const plays = Array.from({ length: 150 }, (_, index) => ({
      id: index,
      watchedAt: 10_000 + index,
    }));
    const merged = mergeImportedPlays([], plays)!;
    expect(merged).toHaveLength(MAX_REWATCHES_PER_EPISODE + 1);
    expect(planEpisodeWatches(merged).firstWatchedAt).toBe(10_000);
    // The rest are the newest plays.
    const rewatches = merged
      .map((watch) => watch.watchedAt)
      .filter((watchedAt) => watchedAt !== 10_000);
    expect(Math.min(...rewatches)).toBe(10_000 + 50);
  });

  it('ignores plays without a usable time', () => {
    expect(
      mergeImportedPlays(
        [],
        [
          { id: 1, watchedAt: Number.NaN },
          { id: 2, watchedAt: 0 },
        ]
      )
    ).toBeNull();
  });
});
