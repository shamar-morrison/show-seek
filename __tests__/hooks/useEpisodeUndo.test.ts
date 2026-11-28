const mockRestoreEpisodes = jest.fn();
const mockRestoreRewatches = jest.fn();
const mockRemoveFromList = jest.fn();
const mockAddToList = jest.fn();
const calls: string[] = [];

jest.mock('@/src/services/EpisodeTrackingService', () => ({
  episodeTrackingService: {
    restoreEpisodes: (...args: unknown[]) => mockRestoreEpisodes(...args),
  },
}));
jest.mock('@/src/services/EpisodeRewatchService', () => ({
  episodeRewatchService: {
    restoreRewatches: (...args: unknown[]) => mockRestoreRewatches(...args),
  },
}));
jest.mock('@/src/services/ListService', () => ({
  listService: {
    removeFromList: (...args: unknown[]) => mockRemoveFromList(...args),
    addToList: (...args: unknown[]) => mockAddToList(...args),
  },
}));

import { undoEpisodeChange } from '@/src/hooks/useEpisodeUndo';
import type { EpisodeUndoRecord } from '@/src/types/episodeUndo';
import { needsEpisodeUndo } from '@/src/types/episodeUndo';

const record = (overrides: Partial<EpisodeUndoRecord> = {}): EpisodeUndoRecord => ({
  tvShowId: 42,
  restore: {},
  remove: ['1_1'],
  rewatches: {},
  previousMetadata: { tvShowName: 'Soap', posterPath: null, lastUpdated: 5 },
  addedToWatching: false,
  removedFromShouldWatch: [],
  ...overrides,
});

describe('undoEpisodeChange', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    calls.length = 0;
    mockRestoreEpisodes.mockImplementation(async () => calls.push('episodes'));
    mockRestoreRewatches.mockImplementation(async () => calls.push('rewatches'));
    mockRemoveFromList.mockImplementation(async () => calls.push('remove from Watching'));
    mockAddToList.mockImplementation(async () => calls.push('back to Should Watch'));
  });

  it('restores episodes, then rewatches, then the lists the action changed', async () => {
    await undoEpisodeChange(
      record({
        restore: {},
        rewatches: { '1_1': { w1: 3 } },
        addedToWatching: true,
        removedFromShouldWatch: [
          {
            id: 42,
            media_type: 'episode',
            season_number: 1,
            episode_number: 1,
            addedAt: 9,
          } as never,
        ],
      })
    );

    expect(calls).toEqual([
      'episodes',
      'rewatches',
      'remove from Watching',
      'back to Should Watch',
    ]);
    expect(mockRestoreEpisodes).toHaveBeenCalledWith(42, {
      restore: {},
      remove: ['1_1'],
      metadata: { tvShowName: 'Soap', posterPath: null, lastUpdated: 5 },
    });
    expect(mockRemoveFromList).toHaveBeenCalledWith('currently-watching', {
      id: 42,
      media_type: 'tv',
    });
    expect(mockAddToList).toHaveBeenCalledWith(
      'watchlist',
      { id: 42, media_type: 'episode', season_number: 1, episode_number: 1 },
      undefined,
      { addedAt: 9 }
    );
  });

  it('leaves the lists alone when the action did not touch them', async () => {
    await undoEpisodeChange(record());

    expect(mockRemoveFromList).not.toHaveBeenCalled();
    expect(mockAddToList).not.toHaveBeenCalled();
  });
});

describe('needsEpisodeUndo', () => {
  it('skips a plain mark, which tapping again undoes', () => {
    expect(needsEpisodeUndo(record())).toBe(false);
  });

  it.each([
    ['earlier episodes were marked too', { remove: ['1_1', '1_2'] }],
    ['the show was added to Watching', { addedToWatching: true }],
    ['Should Watch entries were removed', { removedFromShouldWatch: [{} as never] }],
    [
      'an episode was unwatched (its date is lost)',
      { remove: [], restore: { '1_1': {} as never } },
    ],
  ])('offers Undo when %s', (_label, overrides) => {
    expect(needsEpisodeUndo(record(overrides))).toBe(true);
  });
});
