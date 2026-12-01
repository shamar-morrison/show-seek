import { doc, runTransaction, updateDoc, writeBatch } from 'firebase/firestore';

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

import { rewatchSessionService } from '@/src/services/RewatchSessionService';

const TRACKING = { path: 'users/user-1/episode_tracking/42' };
const REWATCHES = { path: 'users/user-1/episode_rewatches/42' };
const DELETE = '__deleteField__';

interface MockBatch {
  set: jest.Mock;
  commit: jest.Mock;
}
let batches: MockBatch[];

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(Date, 'now').mockReturnValue(5_000);
  mockUserId = 'user-1';
  batches = [];
  (doc as jest.Mock).mockImplementation((_db, ...segments: string[]) => ({
    path: segments.join('/'),
  }));
  (updateDoc as jest.Mock).mockResolvedValue(undefined);
  (writeBatch as jest.Mock).mockImplementation(() => {
    const batch: MockBatch = { set: jest.fn(), commit: jest.fn().mockResolvedValue(undefined) };
    batches.push(batch);
    return batch;
  });
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('startSession', () => {
  it('stores the session and moves the show to the top of Watch Progress', async () => {
    await rewatchSessionService.startSession(42, { startedAt: 4_000, season: 2 }, false);

    expect(updateDoc).toHaveBeenCalledWith(TRACKING, {
      'metadata.rewatchSession': { startedAt: 4_000, season: 2 },
      'metadata.lastUpdated': 5_000,
    });
  });

  it('brings a hidden show back when asked', async () => {
    await rewatchSessionService.startSession(42, { startedAt: 4_000 }, true);

    expect(updateDoc).toHaveBeenCalledWith(TRACKING, {
      'metadata.rewatchSession': { startedAt: 4_000 },
      'metadata.lastUpdated': 5_000,
      'metadata.hiddenFromProgress': false,
    });
  });

  it('needs a signed-in user', async () => {
    mockUserId = null;
    await expect(rewatchSessionService.startSession(42, { startedAt: 1 }, false)).rejects.toThrow();
    expect(updateDoc).not.toHaveBeenCalled();
  });
});

describe('updateSession and endSession', () => {
  it('writes the whole session, so a stopped season session never comes back as a show one', async () => {
    await rewatchSessionService.updateSession(42, { startedAt: 3_000, season: 2 });

    expect(updateDoc).toHaveBeenCalledWith(TRACKING, {
      'metadata.rewatchSession': { startedAt: 3_000, season: 2 },
    });
  });

  it('removes the session only', async () => {
    await rewatchSessionService.endSession(42);

    expect(updateDoc).toHaveBeenCalledWith(TRACKING, { 'metadata.rewatchSession': DELETE });
  });
});

describe('endSession for one session', () => {
  const runWith = (stored: unknown) => {
    const transaction = {
      get: jest.fn().mockResolvedValue({ data: () => ({ metadata: { rewatchSession: stored } }) }),
      update: jest.fn(),
    };
    (runTransaction as jest.Mock).mockImplementation(async (_db, run) => run(transaction));
    return transaction;
  };

  it('removes the session when it is still the one being cleared', async () => {
    const transaction = runWith({ startedAt: 3_000 });
    await rewatchSessionService.endSession(42, { onlyIfStartedAt: 3_000 });

    expect(transaction.update).toHaveBeenCalledWith(TRACKING, {
      'metadata.rewatchSession': DELETE,
    });
    expect(updateDoc).not.toHaveBeenCalled();
  });

  it('leaves a session started since alone', async () => {
    const transaction = runWith({ startedAt: 4_000, season: 2 });
    await rewatchSessionService.endSession(42, { onlyIfStartedAt: 3_000 });

    expect(transaction.update).not.toHaveBeenCalled();
  });

  it('does nothing when the session is already gone', async () => {
    const transaction = runWith(undefined);
    await rewatchSessionService.endSession(42, { onlyIfStartedAt: 3_000 });

    expect(transaction.update).not.toHaveBeenCalled();
  });
});

describe('addRewatches', () => {
  it('adds every rewatch and flags the show in one write', async () => {
    await rewatchSessionService.addRewatches(42, { '1_1': { w1: 5_000 }, '1_2': { w2: 5_000 } });

    expect(batches).toHaveLength(1);
    expect(batches[0].set).toHaveBeenCalledWith(
      REWATCHES,
      {
        episodes: { '1_1': { w1: 5_000 }, '1_2': { w2: 5_000 } },
        updatedAt: '__serverTimestamp__',
      },
      { merge: true }
    );
    expect(batches[0].set).toHaveBeenCalledWith(
      TRACKING,
      { metadata: { hasRewatches: true, lastUpdated: 5_000 } },
      { merge: true }
    );
    expect(batches[0].commit).toHaveBeenCalledTimes(1);
  });

  it('ends the session in the same write when asked', async () => {
    await rewatchSessionService.addRewatches(42, { '1_1': { w1: 5_000 } }, { endSession: true });

    expect(batches[0].set).toHaveBeenCalledWith(
      TRACKING,
      { metadata: { hasRewatches: true, lastUpdated: 5_000, rewatchSession: DELETE } },
      { merge: true }
    );
  });

  it('writes nothing when there is nothing to add', async () => {
    await rewatchSessionService.addRewatches(42, {});
    expect(writeBatch).not.toHaveBeenCalled();
  });
});

describe('removeRewatches', () => {
  it('deletes the given rewatch ids in one write', async () => {
    await rewatchSessionService.removeRewatches(42, { '1_1': ['w1'], '1_2': [] });

    expect(batches[0].set).toHaveBeenCalledWith(
      REWATCHES,
      { episodes: { '1_1': { w1: DELETE } }, updatedAt: '__serverTimestamp__' },
      { merge: true }
    );
  });

  it('writes nothing for no ids', async () => {
    await rewatchSessionService.removeRewatches(42, { '1_1': [] });
    expect(writeBatch).not.toHaveBeenCalled();
  });
});
