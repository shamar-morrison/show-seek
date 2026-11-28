import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Whether reminder notifications leave out episode titles (Spoiler protection). Notification text
 * is fixed when it's scheduled, so this records the value the scheduled notifications were built
 * with. It's kept on the device rather than read from preferences so a reminder scheduled at
 * startup, before preferences load, still gets it right.
 */
const STORAGE_KEY = 'reminderEpisodeTitlesHidden';

let cachedValue: boolean | null = null;

export async function getReminderEpisodeTitlesHidden(): Promise<boolean> {
  if (cachedValue !== null) return cachedValue;
  try {
    cachedValue = (await AsyncStorage.getItem(STORAGE_KEY)) === 'true';
  } catch {
    cachedValue = false;
  }
  return cachedValue;
}

export async function setReminderEpisodeTitlesHidden(hidden: boolean): Promise<void> {
  cachedValue = hidden;
  await AsyncStorage.setItem(STORAGE_KEY, String(hidden));
}

/** For tests: forget the cached value so the next read goes to storage. */
export function resetReminderEpisodeTitlesHiddenCache(): void {
  cachedValue = null;
}
