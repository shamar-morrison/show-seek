import { doc, getDoc, writeBatch } from 'firebase/firestore';

let mockUserId: string | null = 'user-1';

jest.mock('@/src/firebase/config', () => ({
  auth: {
    get currentUser() {
      return mockUserId ? { uid: mockUserId, isAnonymous: false } : null;
    },
  },
  db: {},
}));

jest.mock('@/src/firebase/firestore', () => ({
  getFirestoreErrorMessage: jest.fn((error) => error.message || 'Unknown error'),
}));

jest.mock('@/src/utils/timeout', () => ({
  raceWithTimeout: (promise: Promise<unknown>) => promise,
  createTimeoutWithCleanup: () => ({ promise: new Promise(() => {}), cancel: jest.fn() }),
}));

const mockSetEpisodeFirstWatchedAt = jest.fn();
const mockMarkEpisodeUnwatched = jest.fn();
jest.mock('@/src/services/EpisodeTrackingService', () => ({
  episodeTrackingService: {
    setEpisodeFirstWatchedAt: (...args: unknown[]) => mockSetEpisodeFirstWatchedAt(...args),
    markEpisodeUnwatched: (...args: unknown[]) => mockMarkEpisodeUnwatched(...args),
  },
}));

import {
  EpisodeRewatchLimitError,
  episodeRewatchService,
} from '@/src/services/EpisodeRewatchService';
import { FIRST_WATCH_ID, MAX_REWATCHES_PER_EPISODE } from '@/src/types/episodeRewatches';
import type { WatchedEpisode } from '@/src/types/episodeTracking';

const REWATCHES = { path: 'users/user-1/episode_rewatches/42' };
const TRACKING = { path: 'users/user-1/episode_tracking/42' };

const episode: WatchedEpisode = {
  episodeId: 7,
  tvShowId: 42,
  seasonNumber: 1,
  episodeNumber: 2,
  watchedAt: 100,
  episodeName: 'Pilot',
  episodeAirDate: null,
};
const metadata = { tvShowName: 'Soap', posterPath: null, lastUpdated: 1 };

interface MockBatch {
  set: jest.Mock;
  commit: jest.Mock;
}
let batches: MockBatch[];
// Every write in order, so tests can check additions land before removals.
let writes: string[];

beforeEach(() => {
  jest.clearAllMocks();
  mockUserId = 'user-1';
  batches = [];
  writes = [];
  (doc as jest.Mock).mockImplementation((_db, ...segments: string[]) => ({
    path: segments.join('/'),
  }));
  (writeBatch as jest.Mock).mockImplementation(() => {
    const batch: MockBatch = {
      set: jest.fn(),
      commit: jest.fn(async () => {
        writes.push(`batch ${batches.indexOf(batch)}`);
      }),
    };
    batches.push(batch);
    return batch;
  });
  mockSetEpisodeFirstWatchedAt.mockImplementation(async () => {
    writes.push('first watch');
  });
  mockMarkEpisodeUnwatched.mockResolvedValue(undefined);
});

describe('getShowRewatches', () => {
  it("reads the show's rewatch document and keeps well-formed watches", async () => {
    (getDoc as jest.Mock).mockResolvedValue({
      exists: () => true,
      data: () => ({ episodes: { '1_2': { a: 200, broken: 'x' } } }),
    });

    await expect(episodeRewatchService.getShowRewatches(42)).resolves.toEqual({
      '1_2': { a: 200 },
    });
    expect(getDoc).toHaveBeenCalledWith(REWATCHES);
  });

  it('returns nothing when the show has no rewatch document', async () => {
    (getDoc as jest.Mock).mockResolvedValue({ exists: () => false, data: () => undefined });

    await expect(episodeRewatchService.getShowRewatches(42)).resolves.toEqual({});
  });

  it('skips the read for a signed-out user', async () => {
    mockUserId = null;

    await expect(episodeRewatchService.getShowRewatches(42)).resolves.toEqual({});
    expect(getDoc).not.toHaveBeenCalled();
  });
});

describe('applyEpisodeWatches', () => {
  it('adds a rewatch and flags the show in one write', async () => {
    const result = await episodeRewatchService.applyEpisodeWatches({
      tvShowId: 42,
      episode,
      metadata,
      currentRewatches: undefined,
      nextWatches: [
        { id: FIRST_WATCH_ID, watchedAt: 100 },
        { id: 'w1', watchedAt: 500 },
      ],
      touchLastUpdated: true,
    });

    expect(result).toBe('updated');
    expect(batches).toHaveLength(1);
    expect(batches[0].set).toHaveBeenCalledWith(
      REWATCHES,
      { episodes: { '1_2': { w1: 500 } }, updatedAt: '__serverTimestamp__' },
      { merge: true }
    );
    expect(batches[0].set).toHaveBeenCalledWith(
      TRACKING,
      { metadata: { hasRewatches: true, lastUpdated: expect.any(Number) } },
      { merge: true }
    );
    expect(mockSetEpisodeFirstWatchedAt).not.toHaveBeenCalled();
  });

  it('does not set the flag again on a show that already has it', async () => {
    await episodeRewatchService.applyEpisodeWatches({
      tvShowId: 42,
      episode,
      metadata: { ...metadata, hasRewatches: true },
      currentRewatches: { w1: 500 },
      nextWatches: [{ id: FIRST_WATCH_ID, watchedAt: 100 }],
    });

    expect(batches).toHaveLength(1);
    expect(batches[0].set).toHaveBeenCalledTimes(1);
    expect(batches[0].set).toHaveBeenCalledWith(
      REWATCHES,
      { episodes: { '1_2': { w1: '__deleteField__' } }, updatedAt: '__serverTimestamp__' },
      { merge: true }
    );
  });

  it('writes additions, then the new first watch, then removals', async () => {
    // Deleting the first watch promotes the earliest rewatch (w1).
    await episodeRewatchService.applyEpisodeWatches({
      tvShowId: 42,
      episode,
      metadata: { ...metadata, hasRewatches: true },
      currentRewatches: { w1: 300, w2: 400 },
      nextWatches: [
        { id: 'w1', watchedAt: 300 },
        { id: 'w2', watchedAt: 400 },
      ],
    });

    expect(mockSetEpisodeFirstWatchedAt).toHaveBeenCalledWith(
      42,
      episode,
      300,
      expect.objectContaining(metadata)
    );
    expect(writes).toEqual(['first watch', 'batch 0']);
    expect(batches[0].set).toHaveBeenCalledWith(
      REWATCHES,
      { episodes: { '1_2': { w1: '__deleteField__' } }, updatedAt: '__serverTimestamp__' },
      { merge: true }
    );
  });

  it('keeps an earlier added watch as the first watch, moving the old one to rewatches', async () => {
    await episodeRewatchService.applyEpisodeWatches({
      tvShowId: 42,
      episode,
      metadata,
      currentRewatches: undefined,
      nextWatches: [
        { id: FIRST_WATCH_ID, watchedAt: 100 },
        { id: 'early', watchedAt: 50 },
      ],
      touchLastUpdated: true,
    });

    expect(writes).toEqual(['batch 0', 'first watch']);
    expect(batches[0].set).toHaveBeenCalledWith(
      REWATCHES,
      { episodes: { '1_2': { early: 100 } }, updatedAt: '__serverTimestamp__' },
      { merge: true }
    );
    expect(mockSetEpisodeFirstWatchedAt).toHaveBeenCalledWith(
      42,
      episode,
      50,
      expect.objectContaining({ lastUpdated: expect.any(Number) })
    );
  });

  it('unwatches the episode when its last watch is deleted', async () => {
    await expect(
      episodeRewatchService.applyEpisodeWatches({
        tvShowId: 42,
        episode,
        metadata,
        currentRewatches: undefined,
        nextWatches: [],
      })
    ).resolves.toBe('unwatched');

    expect(mockMarkEpisodeUnwatched).toHaveBeenCalledWith(42, 1, 2);
    expect(batches).toHaveLength(0);
  });

  it('refuses more rewatches than an episode can hold', async () => {
    const nextWatches = Array.from({ length: MAX_REWATCHES_PER_EPISODE + 2 }, (_, index) => ({
      id: index === 0 ? FIRST_WATCH_ID : `w${index}`,
      watchedAt: 100 + index,
    }));

    await expect(
      episodeRewatchService.applyEpisodeWatches({
        tvShowId: 42,
        episode,
        metadata,
        currentRewatches: undefined,
        nextWatches,
      })
    ).rejects.toBeInstanceOf(EpisodeRewatchLimitError);
    expect(batches).toHaveLength(0);
  });
});

describe('restoreRewatches', () => {
  it('puts deleted rewatches back with their ids and flags the show', async () => {
    await episodeRewatchService.restoreRewatches(42, { '1_2': { w1: 300 } });

    expect(batches).toHaveLength(1);
    expect(batches[0].set).toHaveBeenCalledWith(
      REWATCHES,
      { episodes: { '1_2': { w1: 300 } }, updatedAt: '__serverTimestamp__' },
      { merge: true }
    );
    expect(batches[0].set).toHaveBeenCalledWith(
      TRACKING,
      { metadata: { hasRewatches: true } },
      { merge: true }
    );
  });

  it('writes nothing when there are no rewatches to restore', async () => {
    await episodeRewatchService.restoreRewatches(42, {});

    expect(batches).toHaveLength(0);
  });
});
