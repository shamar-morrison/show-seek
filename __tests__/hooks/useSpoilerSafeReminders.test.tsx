// Saved Premium settings apply (the user has Premium) unless a test says otherwise.
let mockPremiumSettingsActive = true;
jest.mock('@/src/hooks/usePremiumSettingsActive', () => ({
  usePremiumSettingsActive: () => mockPremiumSettingsActive,
}));

import { useSpoilerSafeReminders } from '@/src/hooks/useSpoilerSafeReminders';
import {
  getReminderEpisodeTitlesHidden,
  resetReminderEpisodeTitlesHiddenCache,
  setReminderEpisodeTitlesHidden,
} from '@/src/services/reminderSpoilers';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { renderHook, waitFor } from '@testing-library/react-native';

const mockReschedule = jest.fn();
let mockPreferences: { preferences: { blurPlotSpoilers?: boolean }; hasLoaded: boolean } = {
  preferences: { blurPlotSpoilers: true },
  hasLoaded: true,
};

jest.mock('@/src/hooks/usePreferences', () => ({
  usePreferences: () => mockPreferences,
}));

jest.mock('@/src/services/ReminderService', () => ({
  reminderService: {
    rescheduleEpisodeReminders: (...args: unknown[]) => mockReschedule(...args),
  },
}));

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('useSpoilerSafeReminders', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    mockReschedule.mockResolvedValue(1);
    mockPreferences = { preferences: { blurPlotSpoilers: true }, hasLoaded: true };
    resetReminderEpisodeTitlesHiddenCache();
    await AsyncStorage.clear();
    mockPremiumSettingsActive = true;
  });

  it('shows episode titles in reminders again once Premium ends', async () => {
    await setReminderEpisodeTitlesHidden(true);
    mockPremiumSettingsActive = false;

    renderHook(() => useSpoilerSafeReminders('user-1'));

    await waitFor(() => expect(mockReschedule).toHaveBeenCalledWith('user-1'));
    await expect(getReminderEpisodeTitlesHidden()).resolves.toBe(false);
  });

  it('records the setting and reschedules when it differs from the scheduled notifications', async () => {
    renderHook(() => useSpoilerSafeReminders('user-1'));

    await waitFor(() => expect(mockReschedule).toHaveBeenCalledWith('user-1'));
    await expect(getReminderEpisodeTitlesHidden()).resolves.toBe(true);
  });

  it('does nothing when the setting already matches', async () => {
    await setReminderEpisodeTitlesHidden(true);

    renderHook(() => useSpoilerSafeReminders('user-1'));
    await flush();

    expect(mockReschedule).not.toHaveBeenCalled();
  });

  it('waits for preferences to load and needs a signed-in user', async () => {
    mockPreferences = { preferences: { blurPlotSpoilers: true }, hasLoaded: false };
    renderHook(() => useSpoilerSafeReminders('user-1'));
    mockPreferences = { preferences: { blurPlotSpoilers: true }, hasLoaded: true };
    renderHook(() => useSpoilerSafeReminders(null));
    await flush();

    expect(mockReschedule).not.toHaveBeenCalled();
  });

  it('reschedules again when the setting is turned off', async () => {
    await setReminderEpisodeTitlesHidden(true);
    mockPreferences = { preferences: { blurPlotSpoilers: false }, hasLoaded: true };

    renderHook(() => useSpoilerSafeReminders('user-1'));

    await waitFor(() => expect(mockReschedule).toHaveBeenCalledTimes(1));
    await expect(getReminderEpisodeTitlesHidden()).resolves.toBe(false);
  });
});
