import {
  SUPPORTED_LANGUAGES,
  isSupportedLanguageCode,
  type SupportedLanguageCode,
} from '@/src/constants/supportedLanguages';
import { newAccountDeviceDefaultsKey } from '@/src/utils/reverseTrialStorageKeys';
import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * A new account made without the onboarding questions ("I already have an account") never
 * picks a region or content language, so it starts from the phone's settings instead.
 * createUserDocument flags the account; useNewAccountDeviceDefaults applies the defaults
 * once the region and language providers are ready, then clears the flag.
 */

const flagKey = newAccountDeviceDefaultsKey;
const listeners = new Set<(userId: string) => void>();

export async function markNewAccountNeedsDeviceDefaults(userId: string): Promise<void> {
  try {
    await AsyncStorage.setItem(flagKey(userId), 'true');
  } catch (error) {
    console.warn('[newAccountDeviceDefaults] Could not flag the new account:', error);
  }
  listeners.forEach((listener) => listener(userId));
}

export async function needsDeviceDefaults(userId: string): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(flagKey(userId))) === 'true';
  } catch {
    return false;
  }
}

export async function clearDeviceDefaultsFlag(userId: string): Promise<void> {
  try {
    await AsyncStorage.removeItem(flagKey(userId));
  } catch {
    // A leftover flag applies the phone's settings once more on the next launch, over a choice
    // made since. Not worth guarding: phone storage has to fail, and Settings can change it back.
  }
}

/** Called when an account is flagged (it may be after the hook first looked). */
export function onNewAccountFlagged(listener: (userId: string) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

interface DeviceLocale {
  languageCode: string | null;
  languageTag: string | null;
  regionCode: string | null;
}

/** The phone's first preferred locale, or null when expo-localization isn't available. */
export function readDeviceLocale(): DeviceLocale | null {
  try {
    // Loaded lazily like in src/i18n: a build without the native module gets no defaults.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Localization = require('expo-localization') as typeof import('expo-localization');
    const locale = Localization.getLocales?.()[0];
    if (!locale) {
      return null;
    }
    return {
      languageCode: locale.languageCode ?? null,
      languageTag: locale.languageTag ?? null,
      regionCode: locale.regionCode ?? null,
    };
  } catch {
    return null;
  }
}

/**
 * The content language closest to the phone's: its exact tag, then the same language in
 * the phone's region (pt + BR → pt-BR), then the first variant of that language.
 */
export function resolveDeviceContentLanguage(
  locale: DeviceLocale | null
): SupportedLanguageCode | null {
  if (!locale) {
    return null;
  }
  if (locale.languageTag && isSupportedLanguageCode(locale.languageTag)) {
    return locale.languageTag;
  }

  const languageCode = (locale.languageCode ?? locale.languageTag?.split('-')[0] ?? '').toLowerCase();
  if (!languageCode) {
    return null;
  }

  const sameRegion = `${languageCode}-${(locale.regionCode ?? '').toUpperCase()}`;
  if (isSupportedLanguageCode(sameRegion)) {
    return sameRegion;
  }

  const firstVariant = SUPPORTED_LANGUAGES.find((language) =>
    language.code.toLowerCase().startsWith(`${languageCode}-`)
  );
  return firstVariant?.code ?? null;
}

/** The phone's region when the app supports it. */
export function resolveDeviceRegion(
  locale: DeviceLocale | null,
  isSupported: (region: string) => boolean
): string | null {
  const region = locale?.regionCode?.toUpperCase();
  return region && isSupported(region) ? region : null;
}
