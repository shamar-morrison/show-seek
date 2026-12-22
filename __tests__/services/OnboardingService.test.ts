import { EMPTY_ONBOARDING_SELECTIONS, type OnboardingSelections } from '@/src/types/onboarding';

const mockUpdateProfile = jest.fn();
const mockSetDoc = jest.fn();
const mockDoc = jest.fn(() => ({ path: 'users/test-user-id' }));
const mockUpdatePreference = jest.fn();
const mockAddToList = jest.fn();
const mockAddFavoritePerson = jest.fn();
const mockMergeUserDocumentCache = jest.fn();

let mockCurrentUser: { uid: string; displayName: string | null; email: string | null } | null =
  null;

jest.mock('@/src/firebase/config', () => ({
  auth: {
    get currentUser() {
      return mockCurrentUser;
    },
  },
  db: {},
}));

jest.mock('firebase/auth', () => ({
  updateProfile: (...args: any[]) => mockUpdateProfile.apply(null, args),
}));

jest.mock('firebase/firestore', () => ({
  doc: (...args: any[]) => mockDoc.apply(null, args),
  setDoc: (...args: any[]) => mockSetDoc.apply(null, args),
}));

jest.mock('@/src/services/PreferencesService', () => ({
  preferencesService: {
    updatePreference: (...args: any[]) => mockUpdatePreference.apply(null, args),
  },
}));

jest.mock('@/src/services/ListService', () => ({
  listService: {
    addToList: (...args: any[]) => mockAddToList.apply(null, args),
  },
}));

jest.mock('@/src/services/FavoritePersonsService', () => ({
  favoritePersonsService: {
    addFavoritePerson: (...args: any[]) => mockAddFavoritePerson.apply(null, args),
  },
}));

jest.mock('@/src/services/UserDocumentCache', () => ({
  mergeUserDocumentCache: (...args: any[]) => mockMergeUserDocumentCache.apply(null, args),
}));

import { onboardingService } from '@/src/services/OnboardingService';
import { forgetOnboardingName } from '@/src/utils/onboardingDraft';

describe('OnboardingService', () => {
  const selections = {
    displayName: 'Test User',
    homeScreenLists: [{ id: 'watchlist', type: 'tmdb' as const, label: 'Watchlist' }],
    language: 'es-ES',
    selectedGenreIds: [],
    selectedTVGenreIds: [],
    streamingProviderIds: [],
    selectedTVShows: [
      {
        id: 1,
        name: 'Show One',
        poster_path: '/show.jpg',
        vote_average: 8.1,
        first_air_date: '2024-01-01',
        genre_ids: [],
      },
    ],
    selectedMovies: [
      {
        id: 2,
        title: 'Movie One',
        poster_path: '/movie.jpg',
        vote_average: 7.4,
        release_date: '2024-01-02',
        genre_ids: [],
      },
    ],
    selectedActors: [
      {
        id: 3,
        name: 'Actor One',
        profile_path: '/actor.jpg',
        known_for_department: 'Acting',
      },
    ],
    region: 'US',
    accentColor: '#E50914',
  } as unknown as OnboardingSelections;

  beforeEach(() => {
    jest.clearAllMocks();
    mockCurrentUser = {
      uid: 'test-user-id',
      displayName: null,
      email: 'fallback.user@example.com',
    };
    mockUpdateProfile.mockResolvedValue(undefined);
    mockSetDoc.mockResolvedValue(undefined);
    mockUpdatePreference.mockResolvedValue(undefined);
    mockAddToList.mockResolvedValue(undefined);
    mockAddFavoritePerson.mockResolvedValue(undefined);
    mockMergeUserDocumentCache.mockReturnValue(undefined);
  });

  it('resolves when every onboarding write succeeds', async () => {
    await expect(onboardingService.saveOnboarding('test-user-id', selections)).resolves.toBeNull();

    expect(mockUpdateProfile).toHaveBeenCalledTimes(1);
    expect(mockSetDoc).toHaveBeenCalledTimes(1);
    expect(mockUpdatePreference).toHaveBeenCalledTimes(1);
    expect(mockAddToList).toHaveBeenCalledTimes(3);
    expect(mockAddFavoritePerson).toHaveBeenCalledTimes(1);
    expect(mockSetDoc).toHaveBeenCalledWith(
      { path: 'users/test-user-id' },
      { displayName: 'Test User', language: 'es-ES', region: 'US', accentColor: '#E50914' },
      { merge: true }
    );
  });

  it('hands back only the answers that failed, without losing the rest', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    mockUpdatePreference.mockRejectedValue(new Error('permission denied'));
    mockAddToList.mockImplementation(async (listId: string) => {
      if (listId === 'favorites') throw new Error('permission denied');
    });

    const leftover = await onboardingService.saveOnboarding('test-user-id', selections);

    expect(leftover).toEqual({
      ...EMPTY_ONBOARDING_SELECTIONS,
      language: 'es-ES',
      homeScreenLists: selections.homeScreenLists,
      selectedMovies: selections.selectedMovies,
    });
    expect(mockSetDoc).toHaveBeenCalledTimes(1);
    expect(mockAddFavoritePerson).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('hands back name, region and accent color when the profile write fails', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    mockSetDoc.mockRejectedValue(new Error('permission denied'));

    expect(await onboardingService.saveOnboarding('test-user-id', selections)).toEqual({
      ...EMPTY_ONBOARDING_SELECTIONS,
      language: 'es-ES',
      displayName: 'Test User',
      region: 'US',
      accentColor: '#E50914',
    });
    warn.mockRestore();
  });

  it('reports each answer once it is dealt with, saved or not', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    mockSetDoc.mockRejectedValue(new Error('permission denied'));
    const steps: number[] = [];

    await onboardingService.saveOnboarding('test-user-id', selections, (progress) =>
      steps.push(progress)
    );

    expect(steps.length).toBeGreaterThan(1);
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
    expect(steps[steps.length - 1]).toBe(1);
    warn.mockRestore();
  });

  it('leaves a name alone that was changed while the save was running', async () => {
    mockCurrentUser = { uid: 'renamed', displayName: 'New Name', email: 'a@example.com' };
    await forgetOnboardingName('renamed');

    expect(await onboardingService.saveOnboarding('renamed', selections)).toBeNull();

    expect(mockUpdateProfile).not.toHaveBeenCalled();
    expect(mockSetDoc).toHaveBeenCalledWith(
      expect.anything(),
      { language: 'es-ES', region: 'US', accentColor: '#E50914' },
      { merge: true }
    );
  });

  it('leaves a name alone that is changed during the profile write', async () => {
    mockCurrentUser = { uid: 'renamed-midway', displayName: null, email: 'a@example.com' };
    mockUpdateProfile.mockImplementationOnce(() => forgetOnboardingName('renamed-midway'));

    await onboardingService.saveOnboarding('renamed-midway', selections);

    expect(mockSetDoc.mock.calls[0][1]).not.toHaveProperty('displayName');
  });

  it('writes nothing when a different account is signed in', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    mockCurrentUser = { uid: 'someone-else', displayName: null, email: null };

    expect(await onboardingService.saveOnboarding('test-user-id', selections)).not.toBeNull();

    for (const write of [
      mockUpdateProfile,
      mockSetDoc,
      mockUpdatePreference,
      mockAddToList,
      mockAddFavoritePerson,
    ]) {
      expect(write).not.toHaveBeenCalled();
    }
    warn.mockRestore();
  });

  it('retries an optional timeout once and resolves when the retry succeeds', async () => {
    const consoleWarnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    mockAddFavoritePerson
      .mockRejectedValueOnce(new Error('Request timed out'))
      .mockResolvedValueOnce(undefined);

    await expect(onboardingService.saveOnboarding('test-user-id', selections)).resolves.toBeNull();

    expect(mockAddFavoritePerson).toHaveBeenCalledTimes(2);
    expect(consoleWarnSpy).not.toHaveBeenCalled();

    consoleWarnSpy.mockRestore();
  });

  it('logs optional timeout failures after one retry and still resolves', async () => {
    const consoleWarnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    mockAddFavoritePerson.mockRejectedValue(new Error('Request timed out'));

    await expect(onboardingService.saveOnboarding('test-user-id', selections)).resolves.toEqual({
      ...EMPTY_ONBOARDING_SELECTIONS,
      language: 'es-ES',
      selectedActors: selections.selectedActors,
    });

    expect(mockAddFavoritePerson).toHaveBeenCalledTimes(2);
    expect(consoleWarnSpy).toHaveBeenCalledWith(
      '[OnboardingService] Some onboarding answers were not saved:',
      expect.arrayContaining([
        expect.objectContaining({
          label: 'actor-3',
          reason: expect.any(Error),
        }),
      ])
    );

    consoleWarnSpy.mockRestore();
  });

  it('logs non-retryable optional failures without blocking completion', async () => {
    const consoleWarnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    mockAddFavoritePerson.mockRejectedValue(new Error('permission denied'));

    await expect(onboardingService.saveOnboarding('test-user-id', selections)).resolves.toEqual({
      ...EMPTY_ONBOARDING_SELECTIONS,
      language: 'es-ES',
      selectedActors: selections.selectedActors,
    });

    expect(mockAddFavoritePerson).toHaveBeenCalledTimes(1);
    expect(consoleWarnSpy).toHaveBeenCalledWith(
      '[OnboardingService] Some onboarding answers were not saved:',
      expect.arrayContaining([
        expect.objectContaining({
          label: 'actor-3',
          reason: expect.any(Error),
        }),
      ])
    );

    consoleWarnSpy.mockRestore();
  });

  it('backfills a fallback display name from the auth email when the onboarding input is blank', async () => {
    await expect(
      onboardingService.saveOnboarding('test-user-id', {
        ...selections,
        displayName: '   ',
      })
    ).resolves.toBeNull();

    expect(mockUpdateProfile).toHaveBeenCalledWith(
      expect.objectContaining({ uid: 'test-user-id' }),
      { displayName: 'fallback.user' }
    );
    expect(mockSetDoc).toHaveBeenCalledWith(
      { path: 'users/test-user-id' },
      {
        displayName: 'fallback.user',
        language: 'es-ES',
        region: 'US',
        accentColor: '#E50914',
      },
      { merge: true }
    );
    expect(mockMergeUserDocumentCache).toHaveBeenCalledWith('test-user-id', {
      displayName: 'fallback.user',
      language: 'es-ES',
      region: 'US',
      accentColor: '#E50914',
    });
  });
});
