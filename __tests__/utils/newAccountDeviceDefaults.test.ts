import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  clearDeviceDefaultsFlag,
  markNewAccountNeedsDeviceDefaults,
  needsDeviceDefaults,
  onNewAccountFlagged,
  resolveDeviceContentLanguage,
  resolveDeviceRegion,
} from '@/src/utils/newAccountDeviceDefaults';

const locale = (languageTag: string | null, languageCode: string | null, regionCode: string | null) => ({
  languageTag,
  languageCode,
  regionCode,
});

describe('new account device defaults', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (AsyncStorage.getItem as jest.Mock).mockResolvedValue(null);
    (AsyncStorage.setItem as jest.Mock).mockResolvedValue(undefined);
    (AsyncStorage.removeItem as jest.Mock).mockResolvedValue(undefined);
  });

  describe('content language', () => {
    it('uses the exact tag when supported', () => {
      expect(resolveDeviceContentLanguage(locale('fr-FR', 'fr', 'FR'))).toBe('fr-FR');
    });

    it('matches the language in the phone region', () => {
      expect(resolveDeviceContentLanguage(locale('pt-BR', 'pt', 'BR'))).toBe('pt-BR');
      expect(resolveDeviceContentLanguage(locale('pt-AO', 'pt', 'PT'))).toBe('pt-PT');
    });

    it('falls back to the first variant of the language', () => {
      expect(resolveDeviceContentLanguage(locale('en-JM', 'en', 'JM'))).toBe('en-US');
    });

    it('gives nothing for unsupported languages or a missing locale', () => {
      expect(resolveDeviceContentLanguage(locale('xx-YY', 'xx', 'YY'))).toBeNull();
      expect(resolveDeviceContentLanguage(null)).toBeNull();
    });
  });

  describe('region', () => {
    const isSupported = (region: string) => ['GB', 'US', 'JM'].includes(region);

    it('uses the phone region when supported', () => {
      expect(resolveDeviceRegion(locale('en-GB', 'en', 'gb'), isSupported)).toBe('GB');
    });

    it('gives nothing for an unsupported or missing region', () => {
      expect(resolveDeviceRegion(locale('en-AQ', 'en', 'AQ'), isSupported)).toBeNull();
      expect(resolveDeviceRegion(locale('en', 'en', null), isSupported)).toBeNull();
      expect(resolveDeviceRegion(null, isSupported)).toBeNull();
    });
  });

  describe('flag', () => {
    it('stores the flag per account and tells listeners', async () => {
      const listener = jest.fn();
      const unsubscribe = onNewAccountFlagged(listener);

      await markNewAccountNeedsDeviceDefaults('uid-1');

      expect(AsyncStorage.setItem).toHaveBeenCalledWith('newAccountDeviceDefaults_uid-1', 'true');
      expect(listener).toHaveBeenCalledWith('uid-1');
      unsubscribe();

      await markNewAccountNeedsDeviceDefaults('uid-2');
      expect(listener).toHaveBeenCalledTimes(1);
    });

    it('reads and clears the flag', async () => {
      (AsyncStorage.getItem as jest.Mock).mockResolvedValueOnce('true');
      await expect(needsDeviceDefaults('uid-1')).resolves.toBe(true);
      await expect(needsDeviceDefaults('uid-1')).resolves.toBe(false);

      await clearDeviceDefaultsFlag('uid-1');
      expect(AsyncStorage.removeItem).toHaveBeenCalledWith('newAccountDeviceDefaults_uid-1');
    });
  });
});
