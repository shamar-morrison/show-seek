import { EMPTY_ONBOARDING_SELECTIONS, type OnboardingSelections } from '@/src/types/onboarding';
import type { OnboardingDraft } from '@/src/utils/onboardingDraft';

let mockCurrentUser: { uid: string } | null = null;
let mockDraft: OnboardingDraft | null = null;
let mockIsStorageFull = false;
const mockCreateUserDocument = jest.fn();
const mockGetUserDocument = jest.fn();
const mockSaveOnboarding = jest.fn();
const mockTrack = jest.fn();

jest.mock('@/src/firebase/config', () => ({
  auth: {
    get currentUser() {
      return mockCurrentUser;
    },
  },
}));
jest.mock('@/src/firebase/user', () => ({
  createUserDocument: (...args: unknown[]) => mockCreateUserDocument(...args),
}));
jest.mock('@/src/services/UserDocumentCache', () => ({
  getCachedUserDocument: (...args: unknown[]) => mockGetUserDocument(...args),
}));
jest.mock('@/src/services/OnboardingService', () => ({
  onboardingService: { saveOnboarding: (...args: unknown[]) => mockSaveOnboarding(...args) },
}));
jest.mock('@/src/services/analytics', () => ({
  trackOnboardingAccount: (...args: unknown[]) => mockTrack(...args),
}));
const mockDevice = { region: 'CA', language: 'en-US', accentColor: '#E50914' };
jest.mock('@/src/utils/regionStorage', () => ({ getStoredRegion: async () => mockDevice.region }));
jest.mock('@/src/utils/languageStorage', () => ({
  getStoredLanguage: async () => mockDevice.language,
}));
jest.mock('@/src/utils/accentColorStorage', () => ({
  getStoredAccentColor: async () => mockDevice.accentColor,
}));
jest.mock('@/src/utils/onboardingDraft', () => ({
  readOnboardingDraft: async () => mockDraft,
  clearClaimedOnboardingDraft: async () => {
    mockDraft = null;
  },
  updateClaimedOnboardingDraft: async (_userId: string, changes: Partial<OnboardingDraft>) => {
    if (mockIsStorageFull) throw new Error('storage full');
    if (mockDraft) mockDraft = { ...mockDraft, ...changes };
  },
}));

import {
  MAX_ONBOARDING_SAVE_ATTEMPTS,
  retryClaimedOnboardingAnswers,
  saveClaimedOnboardingAnswers,
} from '@/src/services/onboardingSetup';

const selections: OnboardingSelections = {
  ...EMPTY_ONBOARDING_SELECTIONS,
  region: 'CA',
  accentColor: '#E50914',
  homeScreenLists: [{ id: 'popular-movies', type: 'tmdb', label: 'Popular' }],
  selectedGenreIds: [18],
};
const queryClient = { setQueryData: jest.fn(), invalidateQueries: jest.fn() } as any;

describe('onboardingSetup', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    mockCurrentUser = { uid: 'user-1' };
    mockIsStorageFull = false;
    Object.assign(mockDevice, { region: 'CA', language: 'en-US', accentColor: '#E50914' });
    mockDraft = {
      status: 'completed',
      stepId: 'accent-color',
      selections,
      selectedViaOther: false,
      hasAnsweredNotifications: true,
      hasPicks: true,
      claimedBy: 'user-1',
    };
    mockCreateUserDocument.mockResolvedValue(undefined);
    mockGetUserDocument.mockResolvedValue({ uid: 'user-1' });
    mockSaveOnboarding.mockResolvedValue(null);
    queryClient.invalidateQueries.mockResolvedValue(undefined);
  });

  it('saves the answers once the user document exists, then forgets them', async () => {
    await saveClaimedOnboardingAnswers('user-1', queryClient);

    expect(mockCreateUserDocument.mock.invocationCallOrder[0]).toBeLessThan(
      mockSaveOnboarding.mock.invocationCallOrder[0]
    );
    expect(mockSaveOnboarding).toHaveBeenCalledWith('user-1', selections, expect.any(Function));
    expect(mockDraft).toBeNull();
    expect(mockTrack).toHaveBeenCalledWith({ action: 'answers_saved' });
    // Home shows the picked lists even if it already loaded the empty account.
    expect(queryClient.setQueryData).toHaveBeenCalledWith(
      ['preferences', 'user-1'],
      expect.any(Function)
    );
    expect(queryClient.invalidateQueries).toHaveBeenCalledWith({ queryKey: ['lists', 'user-1'] });
  });

  it('saves the settings a guest changed after onboarding', async () => {
    Object.assign(mockDevice, { region: 'GB', language: 'es-ES', accentColor: '#0000FF' });
    mockDraft!.selections = { ...selections, accentColor: null };

    await saveClaimedOnboardingAnswers('user-1', queryClient);

    expect(mockSaveOnboarding).toHaveBeenCalledWith(
      'user-1',
      {
        ...selections,
        region: 'GB',
        language: 'es-ES',
        // Never picked one in onboarding.
        accentColor: null,
      },
      expect.any(Function)
    );
  });

  it('reports real progress as the account and then the answers are done', async () => {
    mockSaveOnboarding.mockImplementation(async (_userId, _selections, onProgress) => {
      onProgress(0.5);
      onProgress(1);
      return null;
    });
    const steps: number[] = [];

    await saveClaimedOnboardingAnswers('user-1', queryClient, (progress) => steps.push(progress));

    expect(steps).toHaveLength(3);
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
    expect(steps[0]).toBeGreaterThan(0);
    expect(steps[2]).toBeLessThan(1);
  });

  it('shares one save between callers', async () => {
    await Promise.all([
      saveClaimedOnboardingAnswers('user-1', queryClient),
      saveClaimedOnboardingAnswers('user-1', queryClient),
    ]);
    expect(mockSaveOnboarding).toHaveBeenCalledTimes(1);
  });

  it('never writes answers that belong to another account', async () => {
    mockCurrentUser = { uid: 'user-2' };
    await saveClaimedOnboardingAnswers('user-2', queryClient);
    expect(mockSaveOnboarding).not.toHaveBeenCalled();
    expect(mockDraft?.claimedBy).toBe('user-1');
  });

  it('keeps only what failed for the next launch', async () => {
    const leftover = { ...EMPTY_ONBOARDING_SELECTIONS, selectedGenreIds: [18] };
    mockSaveOnboarding.mockResolvedValueOnce(leftover);

    await saveClaimedOnboardingAnswers('user-1', queryClient);

    expect(mockDraft).toEqual(expect.objectContaining({ selections: leftover, saveAttempts: 1 }));
    expect(mockTrack).toHaveBeenCalledWith({ action: 'answers_save_failed' });
  });

  it('resolves and keeps everything when the user document is not there', async () => {
    mockGetUserDocument.mockResolvedValue(null);
    await expect(saveClaimedOnboardingAnswers('user-1', queryClient)).resolves.toBeUndefined();
    expect(mockSaveOnboarding).not.toHaveBeenCalled();
    expect(mockDraft).toEqual(expect.objectContaining({ selections, saveAttempts: 1 }));
  });

  it('on a retry, leaves settings the account has by now as they are', async () => {
    mockDraft!.saveAttempts = 1;
    mockGetUserDocument.mockResolvedValue({
      region: 'GB',
      language: 'fr-FR',
      preferences: { homeScreenLists: [{ id: 'x' }] },
    });

    await retryClaimedOnboardingAnswers('user-1', queryClient);

    expect(mockSaveOnboarding).toHaveBeenCalledWith(
      'user-1',
      {
        ...selections,
        language: 'fr-FR',
        region: null,
        homeScreenLists: [],
      },
      expect.any(Function)
    );
  });

  it('on a retry, saves the current settings when the account has none', async () => {
    Object.assign(mockDevice, { region: 'GB', language: 'es-ES' });
    mockDraft!.saveAttempts = 1;

    await retryClaimedOnboardingAnswers('user-1', queryClient);

    expect(mockSaveOnboarding).toHaveBeenCalledWith(
      'user-1',
      {
        ...selections,
        region: 'GB',
        language: 'es-ES',
      },
      expect.any(Function)
    );
  });

  it('still saves when the attempt cannot be counted on the phone', async () => {
    mockIsStorageFull = true;
    await saveClaimedOnboardingAnswers('user-1', queryClient);
    expect(mockSaveOnboarding).toHaveBeenCalledWith('user-1', selections, expect.any(Function));
  });

  it('leaves the first save to the setup screen', async () => {
    await retryClaimedOnboardingAnswers('user-1', queryClient);
    expect(mockSaveOnboarding).not.toHaveBeenCalled();
  });

  it('gives up after enough launches', async () => {
    mockDraft!.saveAttempts = MAX_ONBOARDING_SAVE_ATTEMPTS;
    await retryClaimedOnboardingAnswers('user-1', queryClient);
    expect(mockSaveOnboarding).not.toHaveBeenCalled();
    expect(mockDraft).toBeNull();
  });
});
