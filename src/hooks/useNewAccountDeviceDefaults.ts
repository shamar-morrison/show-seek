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
  const { language, isLanguageReady, setLanguage } = useLanguage();
  const { region, isRegionReady, setRegion } = useRegion();
  const [flaggedUserId, setFlaggedUserId] = useState<string | null>(null);
  const appliedForRef = useRef<string | null>(null);
  // Counts account changes. setRegion/setLanguage write to whoever is signed in when they
  // run, so a run stops once the account has changed at all since it started, even if it
  // has changed back (A → B → A).
  const accountChangesRef = useRef(0);
  const lastUserIdRef = useRef(userId);
  if (lastUserIdRef.current !== userId) {
    lastUserIdRef.current = userId;
    accountChangesRef.current += 1;
  }
  // Each run gets a number; a run that a later one has replaced stops before writing.
  const latestRunRef = useRef(0);
  // The settings right now, so a run never overwrites one the user changed while it ran.
  const currentSettingsRef = useRef({ language, region });
  currentSettingsRef.current = { language, region };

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
      const accountChanges = accountChangesRef.current;
      const startingSettings = currentSettingsRef.current;

      const locale = readDeviceLocale();
      const deviceRegion = resolveDeviceRegion(locale, isSupportedRegionCode);
      const deviceLanguage = resolveDeviceContentLanguage(locale);
      const isCurrentRun = () =>
        latestRunRef.current === run && accountChangesRef.current === accountChanges;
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

      // A setting the user changed since the run started is their choice: leave it.
      let allSaved = true;
      if (deviceRegion) {
        if (!isCurrentRun()) return stop();
        if (currentSettingsRef.current.region === startingSettings.region) {
          allSaved = (await apply(() => setRegion(deviceRegion), 'region')) && allSaved;
        }
      }
      if (deviceLanguage) {
        if (!isCurrentRun()) return stop();
        if (currentSettingsRef.current.language === startingSettings.language) {
          allSaved = (await apply(() => setLanguage(deviceLanguage), 'language')) && allSaved;
        }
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
