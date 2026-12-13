import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, renderHook, waitFor } from '@testing-library/react-native';

const mockSetLanguage = jest.fn();
const mockSetRegion = jest.fn();
let mockLanguage = 'en-US';
let mockRegion = 'US';
let mockIsLanguageReady = true;
let mockIsRegionReady = true;
let mockLocales: { languageTag: string; languageCode: string; regionCode: string | null }[] = [];

jest.mock('@/src/context/LanguageProvider', () => ({
  useLanguage: () => ({
    language: mockLanguage,
    isLanguageReady: mockIsLanguageReady,
    setLanguage: mockSetLanguage,
  }),
}));
jest.mock('@/src/context/RegionProvider', () => ({
  isSupportedRegionCode: (region: string) => ['GB', 'US', 'BR'].includes(region),
  useRegion: () => ({
    region: mockRegion,
    isRegionReady: mockIsRegionReady,
    setRegion: mockSetRegion,
  }),
}));
jest.mock('expo-localization', () => ({ getLocales: () => mockLocales }), { virtual: true });

import { useNewAccountDeviceDefaults } from '@/src/hooks/useNewAccountDeviceDefaults';
import { markNewAccountNeedsDeviceDefaults } from '@/src/utils/newAccountDeviceDefaults';

describe('useNewAccountDeviceDefaults', () => {
  let flags: Record<string, string>;

  beforeEach(() => {
    jest.clearAllMocks();
    mockLanguage = 'en-US';
    mockRegion = 'US';
    mockIsLanguageReady = true;
    mockIsRegionReady = true;
    mockLocales = [{ languageTag: 'pt-BR', languageCode: 'pt', regionCode: 'BR' }];
    flags = {};
    (AsyncStorage.getItem as jest.Mock).mockImplementation(async (key: string) => flags[key] ?? null);
    (AsyncStorage.setItem as jest.Mock).mockImplementation(async (key: string, value: string) => {
      flags[key] = value;
    });
    (AsyncStorage.removeItem as jest.Mock).mockImplementation(async (key: string) => {
      delete flags[key];
    });
    mockSetLanguage.mockResolvedValue(undefined);
    mockSetRegion.mockResolvedValue(undefined);
  });

  it('applies the phone region and language to a flagged new account, once', async () => {
    flags['newAccountDeviceDefaults_uid-1'] = 'true';

    const { rerender } = renderHook(
      ({ uid }: { uid: string | null }) => useNewAccountDeviceDefaults(uid),
      { initialProps: { uid: 'uid-1' } }
    );

    await waitFor(() => {
      expect(mockSetRegion).toHaveBeenCalledWith('BR');
      expect(mockSetLanguage).toHaveBeenCalledWith('pt-BR');
    });
    await waitFor(() => {
      expect(flags['newAccountDeviceDefaults_uid-1']).toBeUndefined();
    });

    rerender({ uid: 'uid-1' });
    expect(mockSetRegion).toHaveBeenCalledTimes(1);
  });

  it('stops, keeping the flag, when another account signs in midway', async () => {
    flags['newAccountDeviceDefaults_uid-1'] = 'true';
    let finishRegion: () => void = () => {};
    mockSetRegion.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finishRegion = resolve;
        })
    );

    const { rerender } = renderHook(
      ({ uid }: { uid: string | null }) => useNewAccountDeviceDefaults(uid),
      { initialProps: { uid: 'uid-1' } }
    );
    await waitFor(() => {
      expect(mockSetRegion).toHaveBeenCalledWith('BR');
    });

    rerender({ uid: 'uid-2' });
    await act(async () => {
      finishRegion();
      await Promise.resolve();
    });

    expect(mockSetLanguage).not.toHaveBeenCalled();
    expect(flags['newAccountDeviceDefaults_uid-1']).toBe('true');
  });

  it('stops a run that a later run replaced, even for the same account (A → B → A)', async () => {
    flags['newAccountDeviceDefaults_uid-a'] = 'true';
    flags['newAccountDeviceDefaults_uid-b'] = 'true';
    let finishFirstRegion: () => void = () => {};
    mockSetRegion.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finishFirstRegion = resolve;
        })
    );

    const { rerender } = renderHook(
      ({ uid }: { uid: string | null }) => useNewAccountDeviceDefaults(uid),
      { initialProps: { uid: 'uid-a' } }
    );
    await waitFor(() => expect(mockSetRegion).toHaveBeenCalledTimes(1));

    rerender({ uid: 'uid-b' });
    await waitFor(() => expect(flags['newAccountDeviceDefaults_uid-b']).toBeUndefined());

    rerender({ uid: 'uid-a' });
    await waitFor(() => expect(flags['newAccountDeviceDefaults_uid-a']).toBeUndefined());
    expect(mockSetLanguage).toHaveBeenCalledTimes(2);

    // The first A run resumes after the newer A run finished: it must not write again.
    await act(async () => {
      finishFirstRegion();
      await Promise.resolve();
    });
    expect(mockSetLanguage).toHaveBeenCalledTimes(2);
  });

  it('stops when the account changes and comes back while a save is pending (A → X → A)', async () => {
    flags['newAccountDeviceDefaults_uid-a'] = 'true';
    let finishRegion: () => void = () => {};
    mockSetRegion.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finishRegion = resolve;
        })
    );

    const { rerender } = renderHook(
      ({ uid }: { uid: string | null }) => useNewAccountDeviceDefaults(uid),
      { initialProps: { uid: 'uid-a' } }
    );
    await waitFor(() => expect(mockSetRegion).toHaveBeenCalledTimes(1));

    // An account without the flag, then back to A: no new run starts for either.
    rerender({ uid: 'uid-x' });
    await act(async () => {
      await Promise.resolve();
    });
    rerender({ uid: 'uid-a' });

    await act(async () => {
      finishRegion();
      await Promise.resolve();
    });
    expect(mockSetLanguage).not.toHaveBeenCalled();
    expect(flags['newAccountDeviceDefaults_uid-a']).toBe('true');
  });

  it('never overwrites a language the user picked while the region was saving', async () => {
    flags['newAccountDeviceDefaults_uid-1'] = 'true';
    let finishRegion: () => void = () => {};
    mockSetRegion.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finishRegion = resolve;
        })
    );

    const { rerender } = renderHook(() => useNewAccountDeviceDefaults('uid-1'));
    await waitFor(() => expect(mockSetRegion).toHaveBeenCalledTimes(1));

    mockLanguage = 'fr-FR';
    rerender({});

    await act(async () => {
      finishRegion();
      await Promise.resolve();
    });
    await waitFor(() => expect(flags['newAccountDeviceDefaults_uid-1']).toBeUndefined());
    expect(mockSetLanguage).not.toHaveBeenCalled();
  });

  it('still applies the language when saving the region fails, and keeps the flag', async () => {
    flags['newAccountDeviceDefaults_uid-1'] = 'true';
    mockSetRegion.mockRejectedValueOnce(new Error('storage full'));
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    renderHook(() => useNewAccountDeviceDefaults('uid-1'));

    await waitFor(() => expect(mockSetLanguage).toHaveBeenCalledWith('pt-BR'));
    await act(async () => {
      await Promise.resolve();
    });
    expect(flags['newAccountDeviceDefaults_uid-1']).toBe('true');
    warn.mockRestore();
  });

  it('keeps the flag when saving the language fails, so the next launch retries', async () => {
    flags['newAccountDeviceDefaults_uid-1'] = 'true';
    mockSetLanguage.mockRejectedValueOnce(new Error('storage full'));
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    renderHook(() => useNewAccountDeviceDefaults('uid-1'));

    await waitFor(() => expect(mockSetLanguage).toHaveBeenCalled());
    await act(async () => {
      await Promise.resolve();
    });
    expect(mockSetRegion).toHaveBeenCalledWith('BR');
    expect(flags['newAccountDeviceDefaults_uid-1']).toBe('true');
    warn.mockRestore();
  });

  it('leaves accounts that were not flagged alone', async () => {
    renderHook(() => useNewAccountDeviceDefaults('uid-old'));

    await act(async () => {
      await Promise.resolve();
    });
    expect(mockSetRegion).not.toHaveBeenCalled();
    expect(mockSetLanguage).not.toHaveBeenCalled();
  });

  it('picks up an account flagged after the hook first looked', async () => {
    renderHook(() => useNewAccountDeviceDefaults('uid-late'));
    await act(async () => {
      await Promise.resolve();
    });
    expect(mockSetRegion).not.toHaveBeenCalled();

    await act(async () => {
      await markNewAccountNeedsDeviceDefaults('uid-late');
    });

    await waitFor(() => {
      expect(mockSetRegion).toHaveBeenCalledWith('BR');
    });
  });

  it('waits until region and language are ready', async () => {
    flags['newAccountDeviceDefaults_uid-1'] = 'true';
    mockIsRegionReady = false;

    const { rerender } = renderHook(() => useNewAccountDeviceDefaults('uid-1'));
    await act(async () => {
      await Promise.resolve();
    });
    expect(mockSetRegion).not.toHaveBeenCalled();

    mockIsRegionReady = true;
    rerender({});

    await waitFor(() => {
      expect(mockSetRegion).toHaveBeenCalledWith('BR');
    });
  });

  it('skips settings the app does not support and still clears the flag', async () => {
    flags['newAccountDeviceDefaults_uid-1'] = 'true';
    mockLocales = [{ languageTag: 'xx-AQ', languageCode: 'xx', regionCode: 'AQ' }];

    renderHook(() => useNewAccountDeviceDefaults('uid-1'));

    await waitFor(() => {
      expect(flags['newAccountDeviceDefaults_uid-1']).toBeUndefined();
    });
    expect(mockSetRegion).not.toHaveBeenCalled();
    expect(mockSetLanguage).not.toHaveBeenCalled();
  });

  it('does nothing for guests and signed-out users', async () => {
    flags['newAccountDeviceDefaults_uid-1'] = 'true';
    renderHook(() => useNewAccountDeviceDefaults(null));
    await act(async () => {
      await Promise.resolve();
    });
    expect(mockSetRegion).not.toHaveBeenCalled();
  });
});
