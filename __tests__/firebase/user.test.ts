import { createUserDocument } from '@/src/firebase/user';
import * as userDocumentCache from '@/src/services/UserDocumentCache';
import { updateProfile } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';

const mockShouldSkipPersonalOnboarding = jest.fn();
const mockMarkNewAccountNeedsDeviceDefaults = jest.fn();
jest.mock('@/src/services/reverseTrialOnboarding', () => ({
  shouldSkipPersonalOnboarding: (...args: unknown[]) => mockShouldSkipPersonalOnboarding(...args),
}));
const mockTrackReverseTrial = jest.fn();
const mockTrackOnboardingAccount = jest.fn();
jest.mock('@/src/services/analytics', () => ({
  trackReverseTrial: (...args: unknown[]) => mockTrackReverseTrial(...args),
  trackOnboardingAccount: (...args: unknown[]) => mockTrackOnboardingAccount(...args),
}));
const mockClaimOnboardingDraft = jest.fn();
jest.mock('@/src/utils/onboardingDraft', () => ({
  claimOnboardingDraft: (...args: unknown[]) => mockClaimOnboardingDraft(...args),
}));
const mockClaimOnboardingImport = jest.fn();
jest.mock('@/src/utils/onboardingImport', () => ({
  claimOnboardingImport: (...args: unknown[]) => mockClaimOnboardingImport(...args),
}));
jest.mock('@/src/utils/newAccountDeviceDefaults', () => ({
  markNewAccountNeedsDeviceDefaults: (...args: unknown[]) =>
    mockMarkNewAccountNeedsDeviceDefaults(...args),
}));

const mockDoc = doc as jest.Mock;
const mockGetDoc = getDoc as jest.Mock;
const mockSetDoc = setDoc as jest.Mock;
const mockServerTimestamp = serverTimestamp as jest.Mock;
const mockUpdateProfile = updateProfile as jest.Mock;

describe('createUserDocument', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockDoc.mockReturnValue('user-ref');
    mockServerTimestamp.mockReturnValue('__serverTimestamp__');
    mockUpdateProfile.mockResolvedValue(undefined);
    mockShouldSkipPersonalOnboarding.mockResolvedValue(false);
    mockClaimOnboardingDraft.mockResolvedValue(null);
    mockClaimOnboardingImport.mockResolvedValue(null);
    mockMarkNewAccountNeedsDeviceDefaults.mockResolvedValue(undefined);
  });

  it('creates new accounts already onboarded while the reverse trial is on', async () => {
    mockShouldSkipPersonalOnboarding.mockResolvedValue(true);
    mockGetDoc.mockResolvedValue({ exists: () => false });

    await createUserDocument({
      uid: 'uid-trial',
      displayName: 'Trial User',
      email: 'trial@example.com',
      photoURL: null,
    } as any);

    expect(mockSetDoc).toHaveBeenCalledWith(
      'user-ref',
      expect.objectContaining({
        createdAt: '__serverTimestamp__',
        hasCompletedPersonalOnboarding: true,
      })
    );
    expect(mockMarkNewAccountNeedsDeviceDefaults).toHaveBeenCalledWith('uid-trial');
    expect(mockTrackReverseTrial).toHaveBeenCalledWith({ action: 'started' });
  });

  it('leaves new accounts to the paywall while the reverse trial is off', async () => {
    mockGetDoc.mockResolvedValue({ exists: () => false });

    await createUserDocument({
      uid: 'uid-off',
      displayName: 'Paywall User',
      email: 'paywall@example.com',
      photoURL: null,
    } as any);

    expect(mockSetDoc).toHaveBeenCalledWith(
      'user-ref',
      expect.objectContaining({ hasCompletedPersonalOnboarding: false })
    );
    // Without onboarding answers it starts from the phone's region and language either way.
    expect(mockMarkNewAccountNeedsDeviceDefaults).toHaveBeenCalledWith('uid-off');
    expect(mockTrackReverseTrial).not.toHaveBeenCalled();
  });

  it('claims the onboarding answers for a new account before creating its document', async () => {
    mockClaimOnboardingDraft.mockResolvedValue({ claimedBy: 'uid-answers' });
    mockGetDoc.mockResolvedValue({ exists: () => false });

    await createUserDocument({ uid: 'uid-answers', displayName: 'A', email: 'a@b.c' } as any);

    expect(mockClaimOnboardingDraft.mock.invocationCallOrder[0]).toBeLessThan(
      mockSetDoc.mock.invocationCallOrder[0]
    );
    expect(mockTrackOnboardingAccount).toHaveBeenCalledWith({ action: 'account_created' });
    // The phone's region and language must not replace the answers.
    expect(mockMarkNewAccountNeedsDeviceDefaults).not.toHaveBeenCalled();
  });

  it('claims a chosen import for a new account before creating its document', async () => {
    mockClaimOnboardingImport.mockResolvedValue({ userId: 'uid-import' });
    mockGetDoc.mockResolvedValue({ exists: () => false });

    await createUserDocument({ uid: 'uid-import', displayName: 'A', email: 'a@b.c' } as any);

    expect(mockClaimOnboardingImport).toHaveBeenCalledWith('uid-import', { isNewAccount: true });
    expect(mockClaimOnboardingImport.mock.invocationCallOrder[0]).toBeLessThan(
      mockSetDoc.mock.invocationCallOrder[0]
    );
    // It skips the questions, so the phone decides the region and language.
    expect(mockMarkNewAccountNeedsDeviceDefaults).toHaveBeenCalledWith('uid-import');
  });

  it('shares one run between callers at sign-in', async () => {
    mockGetDoc.mockResolvedValue({ exists: () => false });
    const user = { uid: 'uid-shared', displayName: 'A', email: 'a@b.c' } as any;
    await Promise.all([createUserDocument(user), createUserDocument(user)]);
    expect(mockSetDoc).toHaveBeenCalledTimes(1);
  });

  it('never changes onboarding for an existing account', async () => {
    mockShouldSkipPersonalOnboarding.mockResolvedValue(true);
    jest
      .spyOn(userDocumentCache, 'getCachedUserDocument')
      .mockResolvedValueOnce({ displayName: 'Old', photoURL: null } as any);

    await createUserDocument({
      uid: 'uid-existing',
      displayName: 'Old',
      email: 'old@example.com',
      photoURL: null,
    } as any);

    expect(mockShouldSkipPersonalOnboarding).not.toHaveBeenCalled();
    expect(mockClaimOnboardingDraft).not.toHaveBeenCalled();
    expect(mockMarkNewAccountNeedsDeviceDefaults).not.toHaveBeenCalled();
  });

  it('creates a new user document with fallback displayName from email prefix', async () => {
    mockGetDoc.mockResolvedValue({
      exists: () => false,
    });

    await createUserDocument({
      uid: 'uid-1',
      displayName: null,
      email: 'new.user@example.com',
      photoURL: null,
    } as any);

    expect(mockSetDoc).toHaveBeenCalledWith('user-ref', {
      uid: 'uid-1',
      displayName: 'new.user',
      email: 'new.user@example.com',
      photoURL: null,
      createdAt: '__serverTimestamp__',
      hasCompletedPersonalOnboarding: false,
    });
    expect(mockUpdateProfile).toHaveBeenCalledWith(expect.objectContaining({ uid: 'uid-1' }), {
      displayName: 'new.user',
    });
  });

  it('creates a new user document with empty email fallback when email is null', async () => {
    mockGetDoc.mockResolvedValue({
      exists: () => false,
    });

    await createUserDocument({
      uid: 'uid-2',
      displayName: null,
      email: null,
      photoURL: 'https://image.example/avatar.png',
    } as any);

    expect(mockSetDoc).toHaveBeenCalledWith('user-ref', {
      uid: 'uid-2',
      displayName: 'User',
      email: '',
      photoURL: 'https://image.example/avatar.png',
      createdAt: '__serverTimestamp__',
      hasCompletedPersonalOnboarding: false,
    });
    expect(mockUpdateProfile).not.toHaveBeenCalled();
  });

  it('merges createdAt into cache immediately after creating a user document', async () => {
    const getCachedSpy = jest.spyOn(userDocumentCache, 'getCachedUserDocument');
    const mergeSpy = jest.spyOn(userDocumentCache, 'mergeUserDocumentCache');
    getCachedSpy.mockResolvedValueOnce(null);

    await createUserDocument({
      uid: 'uid-created-at',
      displayName: 'User Name',
      email: 'user@example.com',
      photoURL: null,
    } as any);

    // The written value is the serverTimestamp() placeholder; the cache holds a local estimate.
    expect(mergeSpy).toHaveBeenCalledWith(
      'uid-created-at',
      expect.objectContaining({
        createdAt: expect.any(Date),
        hasCompletedPersonalOnboarding: false,
      })
    );

    getCachedSpy.mockRestore();
    mergeSpy.mockRestore();
  });

  it('updates existing document when normalized displayName or photoURL changed', async () => {
    mockGetDoc.mockResolvedValue({
      exists: () => true,
      data: () => ({
        displayName: 'Old Name',
        photoURL: null,
      }),
    });

    await createUserDocument({
      uid: 'uid-3',
      displayName: '  New Name  ',
      email: 'person@example.com',
      photoURL: 'https://image.example/new.png',
    } as any);

    expect(mockSetDoc).toHaveBeenCalledWith(
      'user-ref',
      {
        displayName: 'New Name',
        photoURL: 'https://image.example/new.png',
      },
      { merge: true }
    );
    expect(mockUpdateProfile).not.toHaveBeenCalled();
  });

  it('does not write when existing document values are already normalized and unchanged', async () => {
    mockGetDoc.mockResolvedValue({
      exists: () => true,
      data: () => ({
        displayName: 'new.user',
        photoURL: 'https://image.example/avatar.png',
      }),
    });

    await createUserDocument({
      uid: 'uid-4',
      displayName: 'new.user',
      email: 'new.user@example.com',
      photoURL: 'https://image.example/avatar.png',
    } as any);

    expect(mockSetDoc).not.toHaveBeenCalled();
  });

  it('skips Firestore user-document creation for anonymous users', async () => {
    await createUserDocument({
      uid: 'anon-1',
      isAnonymous: true,
      displayName: null,
      email: null,
      photoURL: null,
    } as any);

    expect(mockSetDoc).not.toHaveBeenCalled();
    expect(mockUpdateProfile).not.toHaveBeenCalled();
  });
});
