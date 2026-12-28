import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  claimOnboardingImport,
  clearOnboardingImport,
  discardUnclaimedOnboardingImport,
  leaveOnboardingImport,
  readOnboardingImport,
  saveOnboardingImport,
} from '@/src/utils/onboardingImport';

const storage = new Map<string, string>();

beforeEach(() => {
  jest.clearAllMocks();
  storage.clear();
  (AsyncStorage.getItem as jest.Mock).mockImplementation(async (key) => storage.get(key) ?? null);
  (AsyncStorage.setItem as jest.Mock).mockImplementation(async (key, value) => {
    storage.set(key, value);
  });
  (AsyncStorage.removeItem as jest.Mock).mockImplementation(async (key) => {
    storage.delete(key);
  });
});

describe('the import chosen on the first launch', () => {
  it('goes to the first account that signs in, which keeps its first claim', async () => {
    await saveOnboardingImport({ source: 'showly', stage: 'sign-in' });

    const claimed = await claimOnboardingImport('user-1', { isNewAccount: true });
    expect(claimed).toEqual({
      source: 'showly',
      stage: 'import',
      userId: 'user-1',
      isNewAccount: true,
    });

    // Once the document exists the account no longer looks new.
    expect(await claimOnboardingImport('user-1', { isNewAccount: false })).toEqual(claimed);
    expect(await claimOnboardingImport('user-2', { isNewAccount: true })).toBeNull();
    expect(await readOnboardingImport()).toEqual(claimed);
  });

  it('is only removed by its own account once claimed', async () => {
    await saveOnboardingImport({ source: 'imdb', stage: 'import', userId: 'user-1' });
    await discardUnclaimedOnboardingImport();
    await clearOnboardingImport('user-2');
    expect(await readOnboardingImport()).not.toBeNull();

    await clearOnboardingImport('user-1');
    expect(await readOnboardingImport()).toBeNull();
  });

  it('ignores something else stored under its key', async () => {
    storage.set('onboardingImport', '{"source":"letterboxd","stage":"import"}');
    expect(await readOnboardingImport()).toBeNull();
    storage.set('onboardingImport', 'not json');
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await readOnboardingImport()).toBeNull();
  });

  it('leads to the questions only for a new account without anything imported', () => {
    const record = { source: 'trakt', stage: 'import', userId: 'user-1' } as const;
    expect(leaveOnboardingImport({ ...record, isNewAccount: true })?.stage).toBe('questions');
    expect(leaveOnboardingImport({ ...record, isNewAccount: true, hasImported: true })).toBeNull();
    expect(leaveOnboardingImport({ ...record, isNewAccount: false })).toBeNull();
  });
});
