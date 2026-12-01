import { CustomDatePicker } from '@/src/components/CustomDatePicker';
import { COLORS, FONT_FAMILY, FONT_SIZE, SPACING } from '@/src/constants/theme';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, StyleSheet, Text, TouchableWithoutFeedback, View } from 'react-native';

interface RewatchStartDateModalProps {
  visible: boolean;
  /** The session's current start. */
  startedAt: number | undefined;
  onSelect: (date: Date) => void;
  onClose: () => void;
}

/** Picks the day a rewatch started; watches from the start of that day count. */
export function RewatchStartDateModal({
  visible,
  startedAt,
  onSelect,
  onClose,
}: RewatchStartDateModalProps) {
  const { t } = useTranslation();

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <TouchableWithoutFeedback onPress={onClose}>
        <View style={styles.overlay}>
          <TouchableWithoutFeedback>
            <View style={styles.content} testID="rewatch-start-date-modal">
              <Text style={styles.title}>{t('rewatchSession.changeStartDate')}</Text>
              <CustomDatePicker
                selectedDate={startedAt !== undefined ? new Date(startedAt) : undefined}
                onDateSelect={onSelect}
                onCancel={onClose}
              />
            </View>
          </TouchableWithoutFeedback>
        </View>
      </TouchableWithoutFeedback>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.m,
  },
  content: {
    width: '100%',
    maxWidth: 400,
  },
  title: {
    fontSize: FONT_SIZE.l,
    fontFamily: FONT_FAMILY.semiBold,
    color: COLORS.text,
    textAlign: 'center',
    backgroundColor: COLORS.surface,
    paddingTop: SPACING.m,
    paddingBottom: SPACING.s,
    paddingHorizontal: SPACING.m,
  },
});
