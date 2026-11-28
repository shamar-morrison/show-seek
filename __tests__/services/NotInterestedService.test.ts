import { doc, getDoc, setDoc } from 'firebase/firestore';

let mockUserId: string | null = 'user-1';
let mockIsAnonymous = false;

jest.mock('@/src/firebase/config', () => ({
  auth: {
    get currentUser() {
      return mockUserId ? { uid: mockUserId, isAnonymous: mockIsAnonymous } : null;
    },
  },
  db: {},
}));

jest.mock('@/src/firebase/firestore', () => ({
  getFirestoreErrorMessage: jest.fn((error) => error.message || 'Unknown error'),
}));

jest.mock('@/src/utils/timeout', () => ({
  raceWithTimeout: (promise: Promise<unknown>) => promise,
}));

import { notInterestedService } from '@/src/services/NotInterestedService';

const matrix = {
  id: 603,
  media_type: 'movie' as const,
  title: 'The Matrix',
  poster_path: '/matrix.jpg',
  release_date: '1999-03-30',
  hiddenAt: 1000,
};

describe('NotInterestedService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUserId = 'user-1';
    mockIsAnonymous = false;
    (doc as jest.Mock).mockImplementation((_db, ...segments: string[]) => segments.join('/'));
  });

  describe('getNotInterested', () => {
    it('reads the one titles document and keeps only well-formed entries', async () => {
      (getDoc as jest.Mock).mockResolvedValue({
        exists: () => true,
        data: () => ({
          items: {
            'movie-603': matrix,
            'tv-1': { id: 2, media_type: 'tv', title: 'Stored under the wrong key' },
            'movie-9': { id: 9, media_type: 'season' },
          },
        }),
      });

      const items = await notInterestedService.getNotInterested('user-1');

      expect(doc).toHaveBeenCalledWith({}, 'users', 'user-1', 'not_interested', 'titles');
      expect(items).toEqual({ 'movie-603': matrix });
    });

    it('returns nothing when the document does not exist yet', async () => {
      (getDoc as jest.Mock).mockResolvedValue({ exists: () => false, data: () => undefined });

      await expect(notInterestedService.getNotInterested('user-1')).resolves.toEqual({});
    });

    it.each([
      ['no one is signed in', () => (mockUserId = null)],
      ['the user is a guest', () => (mockIsAnonymous = true)],
      ['the user does not match', () => (mockUserId = 'someone-else')],
    ])('skips the read when %s', async (_label, arrange) => {
      arrange();

      await expect(notInterestedService.getNotInterested('user-1')).resolves.toEqual({});
      expect(getDoc).not.toHaveBeenCalled();
    });
  });

  it('hides a title by merging only its own key', async () => {
    (setDoc as jest.Mock).mockResolvedValue(undefined);

    await notInterestedService.hide(matrix);

    expect(setDoc).toHaveBeenCalledWith(
      'users/user-1/not_interested/titles',
      { items: { 'movie-603': matrix }, updatedAt: '__serverTimestamp__' },
      { merge: true }
    );
  });

  it('unhides a title by deleting only its own key', async () => {
    (setDoc as jest.Mock).mockResolvedValue(undefined);

    await notInterestedService.unhide('tv', 1396);

    expect(setDoc).toHaveBeenCalledWith(
      'users/user-1/not_interested/titles',
      { items: { 'tv-1396': '__deleteField__' }, updatedAt: '__serverTimestamp__' },
      { merge: true }
    );
  });

  it('refuses to write for a guest', async () => {
    mockIsAnonymous = true;

    await expect(notInterestedService.hide(matrix)).rejects.toThrow();
    expect(setDoc).not.toHaveBeenCalled();
  });
});
