import { doc, setDoc } from 'firebase/firestore';

const mockFetchReverseTrialConfig = jest.fn();
jest.mock('@/src/services/reverseTrialConfig', () => ({
  fetchReverseTrialConfig: (...args: unknown[]) => mockFetchReverseTrialConfig(...args),
}));

import {
  markPersonalOnboardingSkipped,
  shouldSkipPersonalOnboarding,
} from '@/src/services/reverseTrialOnboarding';

const NOW = Date.UTC(2027, 0, 10);
const DAY = 24 * 60 * 60 * 1000;

describe('reverse trial onboarding', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('skips onboarding while the switch is on', async () => {
    mockFetchReverseTrialConfig.mockResolvedValue({ enabledFrom: NOW - DAY, disabledFrom: null });
    await expect(shouldSkipPersonalOnboarding(NOW)).resolves.toBe(true);
  });

  it('keeps onboarding before the switch is turned on and after it is turned off', async () => {
    mockFetchReverseTrialConfig.mockResolvedValue({ enabledFrom: NOW + DAY, disabledFrom: null });
    await expect(shouldSkipPersonalOnboarding(NOW)).resolves.toBe(false);

    mockFetchReverseTrialConfig.mockResolvedValue({ enabledFrom: NOW - 2 * DAY, disabledFrom: NOW - DAY });
    await expect(shouldSkipPersonalOnboarding(NOW)).resolves.toBe(false);
  });

  it('keeps onboarding when the switch was never set', async () => {
    mockFetchReverseTrialConfig.mockResolvedValue({ enabledFrom: null, disabledFrom: null });
    await expect(shouldSkipPersonalOnboarding(NOW)).resolves.toBe(false);
  });

  it('keeps onboarding when reading the switch throws', async () => {
    mockFetchReverseTrialConfig.mockRejectedValue(new Error('boom'));
    await expect(shouldSkipPersonalOnboarding(NOW)).resolves.toBe(false);
  });

  it('records the skip on the user document', async () => {
    (doc as jest.Mock).mockReturnValue('users/uid-1');
    (setDoc as jest.Mock).mockResolvedValue(undefined);
    await markPersonalOnboardingSkipped('uid-1');
    expect(doc).toHaveBeenCalledWith(expect.anything(), 'users', 'uid-1');
    expect(setDoc).toHaveBeenCalledWith(
      'users/uid-1',
      { hasCompletedPersonalOnboarding: true },
      { merge: true }
    );
  });

  it('does not throw when recording the skip fails', async () => {
    (setDoc as jest.Mock).mockRejectedValue(new Error('offline'));
    await expect(markPersonalOnboardingSkipped('uid-1')).resolves.toBeUndefined();
  });
});
