import AsyncStorage from '@react-native-async-storage/async-storage';
import { EMPTY_ONBOARDING_SELECTIONS, hasOnboardingPicks } from '@/src/types/onboarding';
import {
  claimOnboardingDraft,
  clearClaimedOnboardingDraft,
  discardUnclaimedOnboardingDraft,
  forgetOnboardingName,
  isOnboardingNameForgotten,
  isWaitingForAccount,
  ONBOARDING_DRAFT_KEY,
  readOnboardingDraft,
  saveOnboardingDraft,
  updateClaimedOnboardingDraft,
  type OnboardingDraft,
} from '@/src/utils/onboardingDraft';

const storage = new Map<string, string>();

const draft = (changes: Partial<OnboardingDraft> = {}): OnboardingDraft => ({
  status: 'completed',
  stepId: 'accent-color',
  selections: { ...EMPTY_ONBOARDING_SELECTIONS, displayName: 'Jordan' },
  selectedViaOther: false,
  hasAnsweredNotifications: true,
  hasPicks: true,
  ...changes,
});

describe('onboardingDraft', () => {
  beforeEach(() => {
    storage.clear();
    (AsyncStorage.getItem as jest.Mock).mockImplementation(async (key) => storage.get(key) ?? null);
    (AsyncStorage.setItem as jest.Mock).mockImplementation(async (key, value) => {
      storage.set(key, value);
    });
    (AsyncStorage.removeItem as jest.Mock).mockImplementation(async (key) => {
      storage.delete(key);
    });
  });

  it('gives finished answers to a new account, once', async () => {
    await saveOnboardingDraft(draft());

    expect((await claimOnboardingDraft('new-user'))?.claimedBy).toBe('new-user');
    // Signing in claims from two places; the second gets the same answers.
    expect((await claimOnboardingDraft('new-user'))?.claimedBy).toBe('new-user');
    // Someone else on this phone gets nothing.
    expect(await claimOnboardingDraft('someone-else')).toBeNull();
    expect((await readOnboardingDraft())?.claimedBy).toBe('new-user');
  });

  it('does not give away unfinished answers', async () => {
    await saveOnboardingDraft(draft({ status: 'in-progress' }));
    expect(await claimOnboardingDraft('new-user')).toBeNull();
    expect(isWaitingForAccount(await readOnboardingDraft())).toBe(false);
  });

  it('discards only answers nobody owns', async () => {
    await saveOnboardingDraft(draft({ claimedBy: 'owner' }));
    await discardUnclaimedOnboardingDraft();
    expect(await readOnboardingDraft()).not.toBeNull();

    await clearClaimedOnboardingDraft('someone-else');
    expect(await readOnboardingDraft()).not.toBeNull();

    await clearClaimedOnboardingDraft('owner');
    expect(await readOnboardingDraft()).toBeNull();

    await saveOnboardingDraft(draft());
    await discardUnclaimedOnboardingDraft();
    expect(await readOnboardingDraft()).toBeNull();
  });

  it('does not bring back cleared answers when a claim or update comes late', async () => {
    await saveOnboardingDraft(draft({ claimedBy: 'owner' }));
    const cleared = clearClaimedOnboardingDraft('owner');
    const lateClaim = claimOnboardingDraft('owner');
    const lateUpdate = updateClaimedOnboardingDraft('owner', { saveAttempts: 2 });
    await Promise.all([cleared, lateClaim, lateUpdate]);

    expect(await lateClaim).toBeNull();
    expect(storage.has(ONBOARDING_DRAFT_KEY)).toBe(false);
  });

  it('keeps the answers with their new account when the claim cannot be stored', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    await saveOnboardingDraft(draft());
    (AsyncStorage.setItem as jest.Mock).mockRejectedValueOnce(new Error('storage full'));

    expect((await claimOnboardingDraft('new-user'))?.claimedBy).toBe('new-user');
    // The account document exists by now, which looks like an existing account.
    await discardUnclaimedOnboardingDraft();
    expect((await readOnboardingDraft())?.claimedBy).toBe('new-user');
    expect(await claimOnboardingDraft('someone-else')).toBeNull();

    // Forgotten with the answers, so the next ones on this phone are free to claim.
    await clearClaimedOnboardingDraft('new-user');
    await saveOnboardingDraft(draft());
    expect((await readOnboardingDraft())?.claimedBy).toBeUndefined();
  });

  it('forgets only the name, and only for the account that changed it', async () => {
    const selections = { ...draft().selections, region: 'CA' };
    await saveOnboardingDraft(draft({ claimedBy: 'owner', selections }));

    await forgetOnboardingName('someone-else');
    expect((await readOnboardingDraft())?.selections).toEqual(selections);

    await forgetOnboardingName('owner');
    expect((await readOnboardingDraft())?.selections).toEqual({ ...selections, displayName: '' });
  });

  it('does not store the old name again when a running save hands it back', async () => {
    const selections = { ...draft().selections, region: 'CA' };
    await saveOnboardingDraft(draft({ claimedBy: 'renamed', selections }));
    expect(isOnboardingNameForgotten('renamed')).toBe(false);

    await Promise.all([
      forgetOnboardingName('renamed'),
      updateClaimedOnboardingDraft('renamed', { selections }),
    ]);

    expect(isOnboardingNameForgotten('renamed')).toBe(true);
    expect((await readOnboardingDraft())?.selections).toEqual({ ...selections, displayName: '' });
  });

  it('does not fail a profile change when the name cannot be dropped', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    await saveOnboardingDraft(draft({ claimedBy: 'owner' }));
    (AsyncStorage.setItem as jest.Mock).mockRejectedValueOnce(new Error('storage full'));
    await expect(forgetOnboardingName('owner')).resolves.toBeUndefined();
  });

  it.each(['not json', '{}', '{"status":"completed","stepId":"region"}', 'null'])(
    'treats unreadable stored answers as none: %s',
    async (stored) => {
      jest.spyOn(console, 'warn').mockImplementation(() => {});
      storage.set(ONBOARDING_DRAFT_KEY, stored);
      expect(await readOnboardingDraft()).toBeNull();
    }
  );

  it('keeps working after a write fails, and reports it', async () => {
    (AsyncStorage.setItem as jest.Mock).mockRejectedValueOnce(new Error('storage full'));
    await expect(saveOnboardingDraft(draft())).rejects.toThrow('storage full');
    await expect(saveOnboardingDraft(draft())).resolves.toBeUndefined();
  });

  it('counts language alone as nothing personal', () => {
    expect(hasOnboardingPicks({ ...EMPTY_ONBOARDING_SELECTIONS, language: 'fr-FR' })).toBe(false);
    expect(hasOnboardingPicks({ ...EMPTY_ONBOARDING_SELECTIONS, displayName: '  ' })).toBe(false);
    expect(hasOnboardingPicks({ ...EMPTY_ONBOARDING_SELECTIONS, region: 'CA' })).toBe(true);
    expect(hasOnboardingPicks({ ...EMPTY_ONBOARDING_SELECTIONS, selectedGenreIds: [18] })).toBe(
      true
    );
  });
});
