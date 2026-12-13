import { usePreferences } from '@/src/hooks/usePreferences';
import { useSpoilerProtection } from '@/src/hooks/useSpoilerProtection';
import { reminderService } from '@/src/services/ReminderService';
import {
  getReminderEpisodeTitlesHidden,
  setReminderEpisodeTitlesHidden,
} from '@/src/services/reminderSpoilers';
import { useEffect } from 'react';

/**
 * Keeps reminder notifications in step with Spoiler protection. When the setting differs from the
 * value the scheduled notifications were built with, it records the new value and reschedules
 * active per-episode reminders, so their text gains or drops episode titles. Nothing happens on a
 * launch where the two already match.
 */
export function useSpoilerSafeReminders(userId: string | null) {
  const { hasLoaded } = usePreferences();
  // Follows Spoiler protection as it applies now, so reminders show titles again if Premium ends.
  const { enabled: hideEpisodeTitles } = useSpoilerProtection();

  useEffect(() => {
    // Until preferences load the value is only the default, which may not be the user's choice.
    if (!userId || !hasLoaded) return;

    let cancelled = false;
    void (async () => {
      const applied = await getReminderEpisodeTitlesHidden();
      if (cancelled || applied === hideEpisodeTitles) return;
      await setReminderEpisodeTitlesHidden(hideEpisodeTitles);
      await reminderService.rescheduleEpisodeReminders(userId);
    })().catch((error) => {
      console.error('[useSpoilerSafeReminders] Failed to update reminders', error);
    });

    return () => {
      cancelled = true;
    };
  }, [hasLoaded, hideEpisodeTitles, userId]);
}
