import { AppIcon } from '@/src/components/ui/AppIcon';
import {
  ACTIVE_OPACITY,
  BORDER_RADIUS,
  COLORS,
  FONT_FAMILY,
  FONT_SIZE,
  SPACING,
} from '@/src/constants/theme';
import {
  addToPhoneCalendar,
  isPhoneCalendarAvailable,
  isUpcomingDate,
  type PhoneCalendarEvent,
} from '@/src/utils/phoneCalendar';
import { CalendarAdd01Icon } from '@hugeicons/core-free-icons';
import React, { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, TouchableOpacity, type StyleProp, type ViewStyle } from 'react-native';

interface AddToCalendarButtonProps {
  /** The release to add; nothing is shown without one, or once its date has passed. */
  event: PhoneCalendarEvent | null | undefined;
  /** Called when the calendar app couldn't be opened. */
  onError?: (message: string) => void;
  /** The button's text; "Add to calendar" by default. */
  label?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Opens the phone's calendar app with an upcoming release filled in (all day). Shown only on
 * builds that have the calendar module. See docs/add-to-calendar-plan.md.
 */
export function AddToCalendarButton({ event, onError, label, style }: AddToCalendarButtonProps) {
  const { t } = useTranslation();
  const [isOpening, setIsOpening] = useState(false);

  const handlePress = useCallback(async () => {
    if (!event || isOpening) return;
    setIsOpening(true);
    try {
      await addToPhoneCalendar(event);
    } catch (error) {
      console.warn('[AddToCalendarButton] Could not open the calendar app:', error);
      onError?.(t('phoneCalendar.failed'));
    } finally {
      setIsOpening(false);
    }
  }, [event, isOpening, onError, t]);

  if (!event || !isUpcomingDate(event.date) || !isPhoneCalendarAvailable()) return null;

  return (
    <TouchableOpacity
      style={[styles.button, style]}
      onPress={handlePress}
      disabled={isOpening}
      activeOpacity={ACTIVE_OPACITY}
      accessibilityRole="button"
      testID="add-to-calendar-button"
    >
      <AppIcon icon={CalendarAdd01Icon} size={18} color={COLORS.text} />
      <Text style={styles.text}>{label ?? t('phoneCalendar.addToCalendar')}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.s,
    minHeight: 48,
    paddingVertical: SPACING.m,
    paddingHorizontal: SPACING.l,
    borderRadius: BORDER_RADIUS.m,
    borderWidth: 1,
    borderColor: COLORS.surfaceLight,
  },
  text: {
    fontSize: FONT_SIZE.m,
    fontFamily: FONT_FAMILY.semiBold,
    color: COLORS.text,
  },
});
