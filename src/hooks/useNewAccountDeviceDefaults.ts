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
  // The signed-in account right now: setRegion/setLanguage write to whoever is signed in
  // when they run, so work started for one account must stop if another signs in meanwhile.
  const currentUserIdRef = useRef(userId);
  currentUserIdRef.current = userId;
  // Each run gets a number; a run that a later one has replaced (even for the same account,
  // e.g. A → B → A) stops before writing anything more.
  const latestRunRef = useRef(0);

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
      const run = ++latestRunRef.current;

      const locale = readDeviceLocale();
      const region = resolveDeviceRegion(locale, isSupportedRegionCode);
      const language = resolveDeviceContentLanguage(locale);
      const isCurrentRun = () =>
        latestRunRef.current === run && currentUserIdRef.current === userId;
      const stop = () => {
        // Leave the flag so this account gets its defaults when it signs in again. Only free
        // the account for a retry if no later run has taken over.
        if (latestRunRef.current === run && appliedForRef.current === userId) {
          appliedForRef.current = null;
        }
      };

      // Each default on its own, so one failing doesn't skip the other. The setters update
      // the screen before saving, so a rejection means the choice wasn't kept.
      const apply = async (write: () => Promise<void>, what: string): Promise<boolean> => {
        try {
          await write();
          return true;
        } catch (error) {
          console.warn(`[useNewAccountDeviceDefaults] Could not save the device ${what}:`, error);
          return false;
        }
      };

      let allSaved = true;
      if (region) {
        if (!isCurrentRun()) return stop();
        allSaved = (await apply(() => setRegion(region), 'region')) && allSaved;
      }
      if (language) {
        if (!isCurrentRun()) return stop();
        allSaved = (await apply(() => setLanguage(language), 'language')) && allSaved;
      }

      if (!isCurrentRun()) return stop();
      // Keep the flag when a default didn't save, so the next launch tries again.
      if (allSaved) {
        await clearDeviceDefaultsFlag(userId);
      }
    })();

    return () => {
      isActive = false;
    };
  }, [flaggedUserId, isLanguageReady, isRegionReady, setLanguage, setRegion, userId]);
}
