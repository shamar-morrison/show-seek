import {
  AddToCalendarButton,
  BaseReminderModal,
  DevModeBanner,
  MOVIE_TIMING_OPTIONS,
  ReminderActionButtons,
  ReminderErrorBanner,
  ReminderInfoBanner,
  ReminderTimingOptions,
  ReminderWarningBanner,
  useReminderModalStyles,
} from '@/src/components/reminder';
import { COLORS, SPACING } from '@/src/constants/theme';
import type { PhoneCalendarEvent } from '@/src/utils/phoneCalendar';
import { ReminderTiming } from '@/src/types/reminder';
import { formatTmdbDate } from '@/src/utils/dateUtils';
import {
  isFreemiumLimitError,
  isPremiumStatusPendingError,
  MAX_FREE_REMINDERS,
} from '@/src/utils/freemiumLimits';
import { showFreemiumLimitAlert } from '@/src/utils/premiumAlert';
import { isNotificationTimeInPast, isReleaseToday } from '@/src/utils/reminderHelpers';
import { AppIcon } from '@/src/components/ui/AppIcon';
import { Calendar03Icon } from '@hugeicons/core-free-icons';
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';

interface ReminderModalProps {
  visible: boolean;
  onClose: () => void;
  movieTitle: string;
  releaseDate: string | null;
  currentTiming?: ReminderTiming;
  hasReminder?: boolean;
  onSetReminder: (timing: ReminderTiming) => Promise<void>;
  onCancelReminder: () => Promise<void>;
  onShowToast?: (message: string) => void;
  /**
   * Checks before setting a reminder (sign-in, the free reminder limit). Returning false stops
   * quietly: the check has already told the user why.
   */
  onBeforeSet?: () => Promise<boolean> | boolean;
  /** The release as a phone calendar event, for Add to calendar. */
  calendarEvent?: PhoneCalendarEvent | null;
}

export default function ReminderModal({
  visible,
  onClose,
  movieTitle,
  releaseDate,
  currentTiming,
  hasReminder = false,
  onSetReminder,
  onCancelReminder,
  onShowToast,
  onBeforeSet,
  calendarEvent,
}: ReminderModalProps) {
  const { t } = useTranslation();
  const sharedStyles = useReminderModalStyles();
  const [selectedTiming, setSelectedTiming] = useState<ReminderTiming>(
    currentTiming || 'on_release_day'
  );
  const [isLoading, setIsLoading] = useState(false);

  const disabledTimings = useMemo(() => {
    if (!releaseDate) return new Set<ReminderTiming>();
    const disabled = new Set<ReminderTiming>();
    MOVIE_TIMING_OPTIONS.forEach((option) => {
      if (isNotificationTimeInPast(releaseDate, option.value)) {
        disabled.add(option.value);
      }
    });
    return disabled;
  }, [releaseDate]);

  const availableTimings = useMemo(() => {
    return MOVIE_TIMING_OPTIONS.filter((option) => !disabledTimings.has(option.value));
  }, [disabledTimings]);

  const allOptionsDisabled = availableTimings.length === 0;

  // Auto-select first available option if current selection is disabled
  useEffect(() => {
    if (disabledTimings.has(selectedTiming) && availableTimings.length > 0) {
      setSelectedTiming(availableTimings[0].value);
    }
  }, [disabledTimings, selectedTiming, availableTimings]);

  const isReleasingToday = useMemo(() => {
    if (!releaseDate) return false;
    return isReleaseToday(releaseDate);
  }, [releaseDate]);

  const willSkipCurrentNotification = useMemo(() => {
    return hasReminder && currentTiming && disabledTimings.has(currentTiming);
  }, [hasReminder, currentTiming, disabledTimings]);

  const handleSetReminder = async () => {
    try {
      setIsLoading(true);
      if (onBeforeSet && !(await onBeforeSet())) return;
      await onSetReminder(selectedTiming);
      onShowToast?.(t('reminder.setSuccess'));
      onClose();
    } catch (error) {
      if (isPremiumStatusPendingError(error)) {
        return;
      }

      if (isFreemiumLimitError(error)) {
        showFreemiumLimitAlert('reminders', MAX_FREE_REMINDERS);
        return;
      }

      onShowToast?.(error instanceof Error ? error.message : t('reminder.failedToSet'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleCancelReminder = async () => {
    try {
      setIsLoading(true);
      await onCancelReminder();
      onShowToast?.(t('reminder.reminderRemoved'));
      onClose();
    } catch (error) {
      onShowToast?.(error instanceof Error ? error.message : t('reminder.failedToCancel'));
    } finally {
      setIsLoading(false);
    }
  };

  const formatReleaseDate = (date: string) => {
    return formatTmdbDate(date, { month: 'long', day: 'numeric', year: 'numeric' });
  };

  return (
    <BaseReminderModal visible={visible} onClose={onClose}>
      <DevModeBanner />

      {/* Movie Title */}
      <Text style={sharedStyles.mediaTitle} numberOfLines={2}>
        {movieTitle}
      </Text>

      {/* Release Date Display */}
      {releaseDate && (
        <View style={sharedStyles.dateContainer}>
          <AppIcon icon={Calendar03Icon} size={16} color={COLORS.textSecondary} />
          <Text style={sharedStyles.dateText}>
            {t('reminder.releasesOn', { date: formatReleaseDate(releaseDate) })}
          </Text>
        </View>
      )}

      {/* Warning Banner for Past Options */}
      {!allOptionsDisabled && disabledTimings.size > 0 && <ReminderWarningBanner />}

      {/* Timing Change Info */}
      {willSkipCurrentNotification && (
        <ReminderInfoBanner message={t('reminder.timingChangeInfo')} />
      )}

      {/* All Options Disabled Warning */}
      {allOptionsDisabled && (
        <ReminderErrorBanner
          message={
            isReleasingToday
              ? t('reminder.releasesTodayPastTimesMovie')
              : t('reminder.allTimesPassedMovie')
          }
        />
      )}

      {/* Timing Options */}
      {!allOptionsDisabled && (
        <View style={sharedStyles.section}>
          <Text style={sharedStyles.sectionTitle}>{t('reminder.notifyMe')}</Text>
          <ReminderTimingOptions
            options={MOVIE_TIMING_OPTIONS}
            selectedValue={selectedTiming}
            disabledValues={disabledTimings}
            onSelect={setSelectedTiming}
            disabled={isLoading}
          />
        </View>
      )}

      {/* Action Buttons */}
      <ReminderActionButtons
        hasReminder={hasReminder}
        isLoading={isLoading}
        canSet={!allOptionsDisabled}
        isUpdateDisabled={selectedTiming === currentTiming}
        onSet={handleSetReminder}
        onCancel={handleCancelReminder}
      />

      <AddToCalendarButton
        event={calendarEvent}
        onError={onShowToast}
        style={{ marginTop: SPACING.m }}
      />
    </BaseReminderModal>
  );
}
