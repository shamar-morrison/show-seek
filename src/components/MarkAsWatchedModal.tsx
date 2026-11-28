import { CustomDatePicker } from '@/src/components/CustomDatePicker';
import { ModalBackground } from '@/src/components/ui/ModalBackground';
import {
  ACTIVE_OPACITY,
  BORDER_RADIUS,
  COLORS,
  FONT_FAMILY,
  FONT_SIZE,
  SPACING,
} from '@/src/constants/theme';
import { useAccentColor } from '@/src/context/AccentColorProvider';
import { useTrakt } from '@/src/context/TraktContext';
import { modalHeaderStyles, modalLayoutStyles } from '@/src/styles/modalStyles';
import { formatTmdbDate, parseTmdbDate } from '@/src/utils/dateUtils';
import { maybeWarnTraktManagedWatchedEdit } from '@/src/utils/traktManagedEdits';
import { AppIcon } from '@/src/components/ui/AppIcon';
import {
  Calendar03Icon,
  Cancel01Icon,
  Clock01Icon,
  Delete02Icon,
} from '@hugeicons/core-free-icons';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

interface MarkAsWatchedModalProps {
  /** Whether the modal is visible */
  visible: boolean;
  /** Callback when the modal should close */
  onClose: () => void;
  /** Title shown under the header (a movie, or a show and episode code) */
  movieTitle: string;
  /** Release date (YYYY-MM-DD format); an episode passes its air date */
  releaseDate: string | null;
  /** Label for the release date option (defaults to "Release date") */
  releaseDateLabel?: string;
  /** Number of times already watched */
  watchCount: number;
  /** Callback when user selects a watch date */
  onMarkAsWatched: (date: Date) => Promise<void>;
  /** Toast after a watch is saved (defaults to "Marked as watched"); null when the caller shows its own */
  successMessage?: string | null;
  /** Callback when user wants to clear all watch history; without it, the option is hidden */
  onClearAll?: () => Promise<void>;
  /** Callback to show a toast message */
  onShowToast?: (message: string) => void;
}

/**
 * Bottom sheet modal for selecting when a movie was watched.
 * Options: Right now, Release Date (premium), Clear all (if applicable)
 */
export default function MarkAsWatchedModal({
  visible,
  onClose,
  movieTitle,
  releaseDate,
  releaseDateLabel,
  watchCount,
  onMarkAsWatched,
  successMessage,
  onClearAll,
  onShowToast,
}: MarkAsWatchedModalProps) {
  const { t } = useTranslation();
  const { accentColor } = useAccentColor();
  const { isConnected: isTraktConnected } = useTrakt();
  const [isLoading, setIsLoading] = useState(false);
  const [showDatePicker, setShowDatePicker] = useState(false);

  // Reset modal state when closed to prevent stale UI on reopen
  useEffect(() => {
    if (!visible) {
      setIsLoading(false);
      setShowDatePicker(false);
    }
  }, [visible]);

  // Parse release date using timezone-safe utility
  let parsedReleaseDate: Date | null = null;
  let hasValidReleaseDate = false;

  if (releaseDate) {
    try {
      parsedReleaseDate = parseTmdbDate(releaseDate);
      // Only allow release dates that are today or in the past
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      hasValidReleaseDate = parsedReleaseDate <= today;
    } catch {
      // Invalid date format
      hasValidReleaseDate = false;
    }
  }

  const handleRightNow = async () => {
    try {
      setIsLoading(true);
      maybeWarnTraktManagedWatchedEdit(
        isTraktConnected,
        onShowToast,
        t('trakt.localWatchedEditWarning')
      );
      await onMarkAsWatched(new Date());
      if (successMessage !== null) onShowToast?.(successMessage ?? t('library.markedAsWatched'));
      onClose();
    } catch (error) {
      onShowToast?.(error instanceof Error ? error.message : t('errors.saveFailed'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleReleaseDate = async () => {
    if (!parsedReleaseDate) return;

    try {
      setIsLoading(true);
      maybeWarnTraktManagedWatchedEdit(
        isTraktConnected,
        onShowToast,
        t('trakt.localWatchedEditWarning')
      );
      await onMarkAsWatched(parsedReleaseDate);
      if (successMessage !== null) onShowToast?.(successMessage ?? t('library.markedAsWatched'));
      onClose();
    } catch (error) {
      onShowToast?.(error instanceof Error ? error.message : t('errors.saveFailed'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleCustomDate = (date: Date) => {
    setShowDatePicker(false);
    // Mark as watched with the selected date
    (async () => {
      try {
        setIsLoading(true);
        maybeWarnTraktManagedWatchedEdit(
          isTraktConnected,
          onShowToast,
          t('trakt.localWatchedEditWarning')
        );
        await onMarkAsWatched(date);
        if (successMessage !== null) onShowToast?.(successMessage ?? t('library.markedAsWatched'));
        onClose();
      } catch (error) {
        onShowToast?.(error instanceof Error ? error.message : t('errors.saveFailed'));
      } finally {
        setIsLoading(false);
      }
    })();
  };

  const handleClearAll = () => {
    Alert.alert(t('watched.clearWatchHistoryTitle'), t('watched.clearWatchHistoryMessage'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.clearAll'),
        style: 'destructive',
        onPress: async () => {
          try {
            setIsLoading(true);
            maybeWarnTraktManagedWatchedEdit(
              isTraktConnected,
              onShowToast,
              t('trakt.localWatchedEditWarning')
            );
            await onClearAll?.();
            onShowToast?.(t('watched.watchHistoryCleared'));
            onClose();
          } catch (error) {
            onShowToast?.(error instanceof Error ? error.message : t('watched.failedToClear'));
          } finally {
            setIsLoading(false);
          }
        },
      },
    ]);
  };

  const getFormattedReleaseDate = (): string => {
    if (!releaseDate) return '';
    return formatTmdbDate(releaseDate, {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={modalLayoutStyles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ModalBackground />
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          activeOpacity={ACTIVE_OPACITY}
          onPress={onClose}
        />
        <View style={styles.content}>
          {/* Header */}
          <View style={modalHeaderStyles.header}>
            <Text style={modalHeaderStyles.title}>{t('watched.whenDidYouWatch')}</Text>
            <TouchableOpacity onPress={onClose} style={styles.closeButton}>
              <AppIcon icon={Cancel01Icon} size={24} color={COLORS.text} />
            </TouchableOpacity>
          </View>

          {/* Movie Title */}
          <Text style={styles.movieTitle} numberOfLines={2}>
            {movieTitle}
          </Text>

          <ScrollView showsVerticalScrollIndicator={false}>
            {/* Date Options */}
            <View style={styles.optionsContainer}>
              {/* Right Now */}
              <Pressable
                style={({ pressed }) => [styles.option, pressed && styles.optionPressed]}
                onPress={handleRightNow}
                disabled={isLoading}
              >
                <View style={styles.optionIcon}>
                  <AppIcon icon={Clock01Icon} size={20} color={accentColor} />
                </View>
                <View style={styles.optionContent}>
                  <Text style={styles.optionTitle}>{t('watched.rightNow')}</Text>
                  <Text style={styles.optionDescription}>{t('watched.useCurrentDateTime')}</Text>
                </View>
              </Pressable>

              {/* Release Date (if available) */}
              {hasValidReleaseDate && (
                <Pressable
                  style={({ pressed }) => [styles.option, pressed && styles.optionPressed]}
                  onPress={handleReleaseDate}
                  disabled={isLoading}
                >
                  <View style={styles.optionIcon}>
                    <AppIcon icon={Calendar03Icon} size={20} color={accentColor} />
                  </View>
                  <View style={styles.optionContent}>
                    <Text style={styles.optionTitle}>
                      {releaseDateLabel ?? t('watched.releaseDate')}
                    </Text>
                    <Text style={styles.optionDescription}>{getFormattedReleaseDate()}</Text>
                  </View>
                </Pressable>
              )}

              {/* Custom Date */}
              <Pressable
                style={({ pressed }) => [styles.option, pressed && styles.optionPressed]}
                onPress={() => setShowDatePicker(true)}
                disabled={isLoading}
              >
                <View style={styles.optionIcon}>
                  <AppIcon icon={Calendar03Icon} size={20} color={accentColor} />
                </View>
                <View style={styles.optionContent}>
                  <Text style={styles.optionTitle}>{t('watched.customDate')}</Text>
                  <Text style={styles.optionDescription}>{t('watched.chooseSpecificDate')}</Text>
                </View>
              </Pressable>

              {/* Clear All (only if watched at least once) */}
              {watchCount > 0 && onClearAll && (
                <>
                  <View style={styles.divider} />
                  <Pressable
                    style={({ pressed }) => [
                      styles.option,
                      styles.dangerOption,
                      pressed && styles.optionPressed,
                    ]}
                    onPress={handleClearAll}
                    disabled={isLoading}
                  >
                    <View style={styles.optionIcon}>
                      <AppIcon icon={Delete02Icon} size={20} color={COLORS.error} />
                    </View>
                    <View style={styles.optionContent}>
                      <Text style={[styles.optionTitle, styles.dangerText]}>
                        {t('watched.clearAllWatchHistory')}
                      </Text>
                      <Text style={styles.optionDescription}>
                        {t('watched.removeAllWatches', { count: watchCount })}
                      </Text>
                    </View>
                  </Pressable>
                </>
              )}
            </View>
          </ScrollView>

          {/* Loading Overlay */}
          {isLoading && (
            <View style={styles.loadingOverlay}>
              <ActivityIndicator size="large" color={accentColor} />
            </View>
          )}
        </View>
      </KeyboardAvoidingView>

      {/* Custom Date Picker Modal */}
      <Modal
        visible={showDatePicker}
        transparent
        animationType="fade"
        onRequestClose={() => setShowDatePicker(false)}
      >
        <KeyboardAvoidingView
          style={modalLayoutStyles.container}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ModalBackground />
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={() => setShowDatePicker(false)}
          />
          <View style={styles.datePickerContainer}>
            <CustomDatePicker
              selectedDate={new Date()}
              onDateSelect={handleCustomDate}
              onCancel={() => setShowDatePicker(false)}
            />
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </Modal>
  );
}

const styles = StyleSheet.create({
  content: {
    backgroundColor: COLORS.surface,
    borderRadius: BORDER_RADIUS.l,
    padding: SPACING.l,
    width: '100%',
    maxWidth: 400,
    maxHeight: '85%',
  },
  closeButton: {
    padding: SPACING.xs,
  },
  movieTitle: {
    fontSize: FONT_SIZE.m,
    color: COLORS.textSecondary,
    marginBottom: SPACING.l,
  },
  optionsContainer: {
    gap: SPACING.s,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: SPACING.m,
    backgroundColor: COLORS.surfaceLight,
    borderRadius: BORDER_RADIUS.m,
    gap: SPACING.m,
  },
  optionPressed: {
    opacity: ACTIVE_OPACITY,
  },
  optionIcon: {
    width: 40,
    height: 40,
    borderRadius: BORDER_RADIUS.round,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionContent: {
    flex: 1,
  },
  optionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.s,
  },
  optionTitle: {
    fontSize: FONT_SIZE.m,
    fontFamily: FONT_FAMILY.semiBold,
    color: COLORS.text,
    marginBottom: 2,
  },
  optionDescription: {
    fontSize: FONT_SIZE.s,
    color: COLORS.textSecondary,
  },
  divider: {
    height: 1,
    backgroundColor: COLORS.surfaceLight,
    marginVertical: SPACING.s,
  },
  dangerOption: {
    borderWidth: 1,
    borderColor: COLORS.error,
    backgroundColor: 'transparent',
  },
  dangerText: {
    color: COLORS.error,
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: BORDER_RADIUS.l,
  },
  datePickerContainer: {
    width: '100%',
    maxWidth: 400,
  },
});
