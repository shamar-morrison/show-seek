import * as Notifications from 'expo-notifications';
import { deleteDoc, doc, getDoc, getDocs, setDoc } from 'firebase/firestore';

let mockUserId: string | null = 'test-user-id';
let mockIsAnonymous = false;
const mockTrackCreateReminder = jest.fn();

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

jest.mock('@/src/services/analytics', () => ({
  trackCreateReminder: (...args: unknown[]) => mockTrackCreateReminder(...args),
}));

import { reminderService } from '@/src/services/ReminderService';
import {
  resetReminderEpisodeTitlesHiddenCache,
  setReminderEpisodeTitlesHidden,
} from '@/src/services/reminderSpoilers';
import AsyncStorage from '@react-native-async-storage/async-storage';

describe('ReminderService', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    mockUserId = 'test-user-id';
    mockIsAnonymous = false;
    resetReminderEpisodeTitlesHiddenCache();
    await AsyncStorage.clear();
  });

  it('tracks reminder creation after a successful write', async () => {
    const mockRef = { path: 'users/test-user-id/reminders/tv-555' };
    (doc as jest.Mock).mockReturnValue(mockRef);
    (setDoc as jest.Mock).mockResolvedValue(undefined);

    await reminderService.createReminder({
      mediaType: 'tv',
      mediaId: 555,
      title: 'Test Show',
      posterPath: null,
      releaseDate: '2026-05-01',
      reminderTiming: '1_day_before',
      tvFrequency: 'every_episode',
      nextEpisode: {
        seasonNumber: 1,
        episodeNumber: 2,
        episodeName: 'Second Episode',
        airDate: '2026-05-01',
      },
    });

    expect(setDoc).toHaveBeenCalledWith(
      mockRef,
      expect.objectContaining({
        mediaType: 'tv',
        mediaId: 555,
        reminderTiming: '1_day_before',
      })
    );
    expect(mockTrackCreateReminder).toHaveBeenCalledWith({
      mediaType: 'tv',
      reminderTiming: '1_day_before',
      tvFrequency: 'every_episode',
    });
  });

  it('rejects creating a reminder with missing release date', async () => {
    await expect(
      reminderService.createReminder({
        mediaType: 'movie',
        mediaId: 123,
        title: 'Test Movie',
        posterPath: null,
        releaseDate: '' as any,
        reminderTiming: 'on_release_day',
      })
    ).rejects.toThrow('release date');

    expect(setDoc).not.toHaveBeenCalled();
  });

  it('rejects creating a reminder for past release dates', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-02-05T12:00:00Z'));

    await expect(
      reminderService.createReminder({
        mediaType: 'movie',
        mediaId: 123,
        title: 'Old Movie',
        posterPath: null,
        releaseDate: '2020-01-01',
        reminderTiming: 'on_release_day',
      })
    ).rejects.toThrow('already been released');

    expect(setDoc).not.toHaveBeenCalled();

    jest.useRealTimers();
  });

  it('rejects TV reminders without frequency', async () => {
    await expect(
      reminderService.createReminder({
        mediaType: 'tv',
        mediaId: 555,
        title: 'Test Show',
        posterPath: null,
        releaseDate: '2026-05-01',
        reminderTiming: '1_day_before',
      } as any)
    ).rejects.toThrow('Reminder frequency is required');

    expect(setDoc).not.toHaveBeenCalled();
  });

  it('cancels scheduled notifications when deleting reminders', async () => {
    const mockRef = { path: 'users/test-user-id/reminders/movie-123' };
    (doc as jest.Mock).mockReturnValue(mockRef);
    (getDoc as jest.Mock).mockResolvedValue({
      exists: () => true,
      data: () => ({ localNotificationId: 'local-id' }),
    });
    (deleteDoc as jest.Mock).mockResolvedValue(undefined);

    await reminderService.cancelReminder('movie-123');

    expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith('local-id');
    expect(deleteDoc).toHaveBeenCalledWith(mockRef);
  });

  it('skips getDoc when cancelReminder receives localNotificationId context', async () => {
    const mockRef = { path: 'users/test-user-id/reminders/movie-123' };
    (doc as jest.Mock).mockReturnValue(mockRef);
    (deleteDoc as jest.Mock).mockResolvedValue(undefined);

    await reminderService.cancelReminder('movie-123', { localNotificationId: 'preloaded-id' });

    expect(getDoc).not.toHaveBeenCalled();
    expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith('preloaded-id');
    expect(deleteDoc).toHaveBeenCalledWith(mockRef);
  });

  it('skips getDoc when updateReminder receives a source reminder', async () => {
    const mockRef = { path: 'users/test-user-id/reminders/movie-123' };
    (doc as jest.Mock).mockReturnValue(mockRef);
    (setDoc as jest.Mock).mockResolvedValue(undefined);

    const sourceReminder = {
      id: 'movie-123',
      userId: 'test-user-id',
      mediaType: 'movie' as const,
      mediaId: 123,
      title: 'Test Movie',
      posterPath: null,
      releaseDate: '2026-05-01',
      reminderTiming: 'on_release_day' as const,
      notificationScheduledFor: Date.now() + 100000,
      localNotificationId: 'old-notification-id',
      status: 'active' as const,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    await reminderService.updateReminder('movie-123', '1_day_before', sourceReminder as any);

    expect(getDoc).not.toHaveBeenCalled();
    expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith(
      'old-notification-id'
    );
    expect(setDoc).toHaveBeenCalledWith(
      mockRef,
      expect.objectContaining({
        reminderTiming: '1_day_before',
        localNotificationId: 'notification-id',
        notificationScheduledFor: expect.any(Number),
        updatedAt: expect.any(Number),
      }),
      { merge: true }
    );
  });

  it('returns the applied reminder patch when updateReminderDetails reschedules a reminder', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2099-06-01T12:00:00.000Z'));

    try {
      const mockRef = { path: 'users/test-user-id/reminders/tv-123' };
      const nextEpisode = {
        seasonNumber: 1,
        episodeNumber: 2,
        episodeName: 'Second Episode',
        airDate: '2099-06-23',
      };

      (doc as jest.Mock).mockReturnValue(mockRef);
      (getDoc as jest.Mock).mockResolvedValue({
        exists: () => true,
        data: () => ({
          id: 'tv-123',
          userId: 'test-user-id',
          mediaType: 'tv',
          mediaId: 123,
          title: 'Test Show',
          posterPath: null,
          releaseDate: '2099-06-16',
          reminderTiming: 'on_release_day',
          notificationScheduledFor: new Date('2099-06-16T14:00:00.000Z').getTime(),
          localNotificationId: 'old-notification-id',
          status: 'active',
          tvFrequency: 'every_episode',
          nextEpisode: {
            seasonNumber: 1,
            episodeNumber: 1,
            episodeName: 'Pilot',
            airDate: '2099-06-16',
          },
          createdAt: Date.now() - 1000,
          updatedAt: Date.now() - 1000,
        }),
      });
      (setDoc as jest.Mock).mockResolvedValue(undefined);

      const appliedUpdates = await reminderService.updateReminderDetails('tv-123', {
        releaseDate: '2099-06-23',
        nextEpisode,
        noNextEpisodeFound: false,
      });

      expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith(
        'old-notification-id'
      );
      expect(appliedUpdates).toEqual(
        expect.objectContaining({
          releaseDate: '2099-06-23',
          nextEpisode,
          noNextEpisodeFound: false,
          notificationScheduledFor: new Date('2099-06-23T14:00:00.000Z').getTime(),
          localNotificationId: 'notification-id',
          updatedAt: expect.any(Number),
        })
      );
      expect(setDoc).toHaveBeenCalledWith(
        mockRef,
        expect.objectContaining({
          releaseDate: '2099-06-23',
          nextEpisode,
          noNextEpisodeFound: false,
          notificationScheduledFor: new Date('2099-06-23T14:00:00.000Z').getTime(),
          localNotificationId: 'notification-id',
          updatedAt: expect.any(Number),
        }),
        { merge: true }
      );
    } finally {
      jest.useRealTimers();
    }
  });

  it('uses on-release movie copy when the preferred reminder window has already passed', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-05-01T18:00:00.000Z'));

    try {
      const mockRef = { path: 'users/test-user-id/reminders/movie-123' };
      (doc as jest.Mock).mockReturnValue(mockRef);
      (setDoc as jest.Mock).mockResolvedValue(undefined);

      await reminderService.createReminder({
        mediaType: 'movie',
        mediaId: 123,
        title: 'Test Movie',
        posterPath: null,
        releaseDate: '2026-05-01',
        reminderTiming: '1_day_before',
      });

      expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledWith(
        expect.objectContaining({
          content: expect.objectContaining({
            title: '🎬 New Release Today!',
            body: 'Test Movie releases today!',
          }),
          trigger: expect.objectContaining({
            date: new Date('2026-05-01T18:01:00.000Z'),
          }),
        })
      );
      expect(setDoc).toHaveBeenCalledWith(
        mockRef,
        expect.objectContaining({
          notificationScheduledFor: new Date('2026-05-01T18:01:00.000Z').getTime(),
        })
      );
    } finally {
      jest.useRealTimers();
    }
  });

  it('uses on-release episode copy when same-day fallback clamps an episode reminder', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-05-01T18:00:00.000Z'));

    try {
      const mockRef = { path: 'users/test-user-id/reminders/tv-555' };
      (doc as jest.Mock).mockReturnValue(mockRef);
      (setDoc as jest.Mock).mockResolvedValue(undefined);

      await reminderService.createReminder({
        mediaType: 'tv',
        mediaId: 555,
        title: 'Test Show',
        posterPath: null,
        releaseDate: '2026-05-01',
        reminderTiming: '1_day_before',
        tvFrequency: 'every_episode',
        nextEpisode: {
          seasonNumber: 1,
          episodeNumber: 2,
          episodeName: 'Second Episode',
          airDate: '2026-05-01',
        },
      });

      expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledWith(
        expect.objectContaining({
          content: expect.objectContaining({
            title: '📺 New Episode Today!',
            body: 'Test Show S1E2 - "Second Episode" airs today!',
          }),
        })
      );
    } finally {
      jest.useRealTimers();
    }
  });

  describe('spoiler protection', () => {
    const episodeReminder = {
      mediaType: 'tv' as const,
      mediaId: 555,
      title: 'Test Show',
      posterPath: null,
      releaseDate: '2026-05-01',
      reminderTiming: 'on_release_day' as const,
      tvFrequency: 'every_episode' as const,
      nextEpisode: {
        seasonNumber: 1,
        episodeNumber: 2,
        episodeName: 'Second Episode',
        airDate: '2026-05-01',
      },
    };

    beforeEach(() => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2026-04-30T12:00:00.000Z'));
      (doc as jest.Mock).mockReturnValue({ path: 'users/test-user-id/reminders/tv-555' });
      (setDoc as jest.Mock).mockResolvedValue(undefined);
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('leaves the episode title out of the notification when titles are hidden', async () => {
      await setReminderEpisodeTitlesHidden(true);

      await reminderService.createReminder(episodeReminder);

      expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledWith(
        expect.objectContaining({
          content: expect.objectContaining({ body: 'Test Show S1E2 airs today!' }),
        })
      );
    });

    it('reads a value saved in an earlier session', async () => {
      await AsyncStorage.setItem('reminderEpisodeTitlesHidden', 'true');
      resetReminderEpisodeTitlesHiddenCache();

      await reminderService.createReminder(episodeReminder);

      expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledWith(
        expect.objectContaining({
          content: expect.objectContaining({ body: 'Test Show S1E2 airs today!' }),
        })
      );
    });

    it('reschedules only active per-episode reminders', async () => {
      (getDocs as jest.Mock).mockResolvedValue({
        docs: [
          { id: 'tv-555', data: () => ({ ...episodeReminder, localNotificationId: 'n1' }) },
          {
            id: 'tv-777',
            data: () => ({ ...episodeReminder, mediaId: 777, tvFrequency: 'season_premiere' }),
          },
          { id: 'movie-1', data: () => ({ ...episodeReminder, mediaType: 'movie', mediaId: 1 }) },
        ],
      });
      const updateSpy = jest.spyOn(reminderService, 'updateReminder').mockResolvedValue();

      const count = await reminderService.rescheduleEpisodeReminders('test-user-id');

      expect(count).toBe(1);
      expect(updateSpy).toHaveBeenCalledTimes(1);
      expect(updateSpy).toHaveBeenCalledWith(
        'tv-555',
        'on_release_day',
        expect.objectContaining({ id: 'tv-555', localNotificationId: 'n1' })
      );
      updateSpy.mockRestore();
    });

    it('keeps going when one reminder fails to reschedule', async () => {
      (getDocs as jest.Mock).mockResolvedValue({
        docs: [
          { id: 'tv-1', data: () => ({ ...episodeReminder, mediaId: 1 }) },
          { id: 'tv-2', data: () => ({ ...episodeReminder, mediaId: 2 }) },
        ],
      });
      const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
      const updateSpy = jest
        .spyOn(reminderService, 'updateReminder')
        .mockRejectedValueOnce(new Error('offline'))
        .mockResolvedValueOnce();

      await expect(reminderService.rescheduleEpisodeReminders('test-user-id')).resolves.toBe(1);

      expect(updateSpy).toHaveBeenCalledTimes(2);
      updateSpy.mockRestore();
      errorSpy.mockRestore();
    });
  });

  describe('getActiveReminders', () => {
    it('rejects when user is not authenticated', async () => {
      mockUserId = null;

      await expect(reminderService.getActiveReminders('test-user-id')).rejects.toThrow(
        'Please sign in to continue'
      );
      expect(getDocs).not.toHaveBeenCalled();
    });

    it('rejects when user does not match requested userId', async () => {
      mockUserId = 'another-user-id';

      await expect(reminderService.getActiveReminders('test-user-id')).rejects.toThrow(
        'Please sign in to continue'
      );
      expect(getDocs).not.toHaveBeenCalled();
    });

    it('rejects when user is anonymous', async () => {
      mockIsAnonymous = true;

      await expect(reminderService.getActiveReminders('test-user-id')).rejects.toThrow(
        'Please sign in to continue'
      );
      expect(getDocs).not.toHaveBeenCalled();
    });
  });

  describe('anonymous user write guards', () => {
    it('rejects createReminder for anonymous users without writing', async () => {
      mockIsAnonymous = true;

      await expect(
        reminderService.createReminder({
          mediaType: 'movie',
          mediaId: 123,
          title: 'Test Movie',
          posterPath: null,
          releaseDate: '2026-05-01',
          reminderTiming: 'on_release_day',
        })
      ).rejects.toThrow('Please sign in to continue');

      expect(setDoc).not.toHaveBeenCalled();
    });

    it('rejects cancelReminder for anonymous users without Firestore reads/writes', async () => {
      mockIsAnonymous = true;

      await expect(reminderService.cancelReminder('movie-123')).rejects.toThrow(
        'Please sign in to continue'
      );

      expect(getDoc).not.toHaveBeenCalled();
      expect(deleteDoc).not.toHaveBeenCalled();
    });

    it('rejects updateReminder for anonymous users without Firestore reads/writes', async () => {
      mockIsAnonymous = true;

      await expect(reminderService.updateReminder('movie-123', 'on_release_day')).rejects.toThrow(
        'Please sign in to continue'
      );

      expect(getDoc).not.toHaveBeenCalled();
      expect(setDoc).not.toHaveBeenCalled();
    });

    it('rejects updateReminderDetails for anonymous users without Firestore reads/writes', async () => {
      mockIsAnonymous = true;

      await expect(
        reminderService.updateReminderDetails('movie-123', { reminderTiming: '1_day_before' })
      ).rejects.toThrow('Please sign in to continue');

      expect(getDoc).not.toHaveBeenCalled();
      expect(setDoc).not.toHaveBeenCalled();
    });
  });

  describe('getReminder', () => {
    it('returns null for anonymous users without querying Firestore', async () => {
      mockIsAnonymous = true;

      const result = await reminderService.getReminder('movie', 123);

      expect(result).toBeNull();
      expect(getDoc).not.toHaveBeenCalled();
    });
  });
});
