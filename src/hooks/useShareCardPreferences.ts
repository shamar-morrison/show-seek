import {
  SHARE_CARD_FORMAT_KEYS,
  SHARE_CARD_LIST_STYLE_KEYS,
  SHARE_CARD_STYLE_KEYS,
  ShareCardFormat,
  ShareCardStyle,
} from '@/src/components/shareCard/shareCardTypes';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';

const STORAGE_KEY = 'shareCardPreferences';

export interface ShareCardPreferences {
  format: ShareCardFormat;
  showIdentity: boolean;
  /** The style of title, episode, progress and collection cards. */
  style: ShareCardStyle;
  /** List cards remember their own style, since only they offer Grid. */
  listStyle: ShareCardStyle;
  /** Rank numbers on Grid list cards. */
  showRankNumbers: boolean;
}

const DEFAULT_PREFERENCES: ShareCardPreferences = {
  format: 'portrait',
  showIdentity: true,
  style: 'classic',
  listStyle: 'grid',
  showRankNumbers: true,
};

function parsePreferences(raw: string | null): ShareCardPreferences {
  if (!raw) return DEFAULT_PREFERENCES;

  try {
    const parsed = JSON.parse(raw);
    return {
      format: SHARE_CARD_FORMAT_KEYS.includes(parsed?.format)
        ? parsed.format
        : DEFAULT_PREFERENCES.format,
      showIdentity:
        typeof parsed?.showIdentity === 'boolean'
          ? parsed.showIdentity
          : DEFAULT_PREFERENCES.showIdentity,
      style: SHARE_CARD_STYLE_KEYS.includes(parsed?.style)
        ? parsed.style
        : DEFAULT_PREFERENCES.style,
      listStyle: SHARE_CARD_LIST_STYLE_KEYS.includes(parsed?.listStyle)
        ? parsed.listStyle
        : DEFAULT_PREFERENCES.listStyle,
      showRankNumbers:
        typeof parsed?.showRankNumbers === 'boolean'
          ? parsed.showRankNumbers
          : DEFAULT_PREFERENCES.showRankNumbers,
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

/** Remembers the editor's size, style, numbers and name/photo choices on this device. */
export function useShareCardPreferences() {
  const [preferences, setPreferences] = useState(DEFAULT_PREFERENCES);
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;

    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (!cancelled) setPreferences(parsePreferences(raw));
      })
      .catch((error) => {
        console.warn('[useShareCardPreferences] Failed to load preferences:', error);
      })
      .finally(() => {
        if (!cancelled) setIsLoaded(true);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const updatePreferences = useCallback(
    (changes: Partial<ShareCardPreferences>) => {
      const next = { ...preferences, ...changes };
      setPreferences(next);
      AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch((error) => {
        console.warn('[useShareCardPreferences] Failed to save preferences:', error);
      });
    },
    [preferences]
  );

  return { ...preferences, isLoaded, updatePreferences };
}
