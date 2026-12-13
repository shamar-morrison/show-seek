import { useLanguage } from '@/src/context/LanguageProvider';
import { isSupportedRegionCode, useRegion } from '@/src/context/RegionProvider';
import {
  clearDeviceDefaultsFlag,
  needsDeviceDefaults,
  onNewAccountFlagged,
  readDeviceLocale,
  resolveDeviceContentLanguage,
  resolveDeviceRegion,
} from '@/src/utils/newAccountDeviceDefaults';
import { useEffect, useRef, useState } from 'react';

/**
 * Give a new account that skipped the personalized onboarding the phone's region and content
 * language (see src/utils/newAccountDeviceDefaults.ts). Runs once per flagged account.
 */
export function useNewAccountDeviceDefaults(userId: string | null): void {
  const { isLanguageReady, setLanguage } = useLanguage();
  const { isRegionReady, setRegion } = useRegion();
  const [flaggedUserId, setFlaggedUserId] = useState<string | null>(null);
  const appliedForRef = useRef<string | null>(null);

  useEffect(() => onNewAccountFlagged(setFlaggedUserId), []);

  useEffect(() => {
    if (!userId || !isLanguageReady || !isRegionReady || appliedForRef.current === userId) {
      return;
    }

    let isActive = true;

    void (async () => {
      if (!(await needsDeviceDefaults(userId)) || !isActive || appliedForRef.current === userId) {
        return;
      }
      appliedForRef.current = userId;

      const locale = readDeviceLocale();
      const region = resolveDeviceRegion(locale, isSupportedRegionCode);
      const language = resolveDeviceContentLanguage(locale);

      try {
        if (region) {
          await setRegion(region);
        }
        if (language) {
          await setLanguage(language);
        }
      } catch (error) {
        console.warn('[useNewAccountDeviceDefaults] Could not apply device defaults:', error);
      } finally {
        await clearDeviceDefaultsFlag(userId);
      }
    })();

    return () => {
      isActive = false;
    };
  }, [flaggedUserId, isLanguageReady, isRegionReady, setLanguage, setRegion, userId]);
}
