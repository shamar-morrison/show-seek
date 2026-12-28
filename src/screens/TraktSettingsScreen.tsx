/**
 * Trakt Settings Screen
 *
 * Dedicated screen for Trakt integration settings with four states:
 * 1. Not connected - Connect button with sync info
 * 2. Connected, not synced - Import button
 * 3. Syncing - Progress spinner
 * 4. Synced - Stats display with sync/disconnect options
 */

import { TraktLogo } from '@/src/components/icons/TraktLogo';
import {
  CollapsibleCategory,
  CollapsibleFeatureItem,
} from '@/src/components/ui/CollapsibleCategory';
import { FullScreenLoading } from '@/src/components/ui/FullScreenLoading';
import { PremiumBadge } from '@/src/components/ui/PremiumBadge';
import {
  ACTIVE_OPACITY,
  BORDER_RADIUS,
  COLORS,
  FONT_FAMILY,
  FONT_SIZE,
  hexToRGBA,
  SPACING,
} from '@/src/constants/theme';
import { useAccentColor } from '@/src/context/AccentColorProvider';
import {
  ONBOARDING_IMPORT_TRAKT_ZIP_ROUTE,
  useOnboardingImportHost,
} from '@/src/context/OnboardingImportHostContext';
import { usePremium } from '@/src/context/PremiumContext';
import { useTrakt } from '@/src/context/TraktContext';
import { TraktRequestError } from '@/src/services/TraktService';
import { screenStyles } from '@/src/styles/screenStyles';
import { formatDistanceToNow } from 'date-fns';
import { enUS, es, fr, pt, ptBR, tr } from 'date-fns/locale';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { AppIcon } from '@/src/components/ui/AppIcon';
import {
  AlertCircleIcon,
  ArrowLeft01Icon,
  ArrowRight01Icon,
  ArrowRight02Icon,
  CheckmarkCircle02Icon,
  CloudDownloadIcon,
  FileZipIcon,
  InformationCircleIcon,
  Link02Icon,
  Login01Icon,
  RefreshIcon,
  Tick02Icon,
  Unlink01Icon,
  UserAiIcon,
} from '@hugeicons/core-free-icons';
import React, { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function TraktSettingsScreen() {
  const router = useRouter();
  // Opened in onboarding, where back goes to the list of apps instead of Settings.
  const onboardingHost = useOnboardingImportHost();
  const goBack = onboardingHost?.goToSourceList ?? router.back;
  const { t, i18n } = useTranslation();
  const { accentColor } = useAccentColor();
  const {
    isConnected,
    isSyncing,
    isEnriching,
    isZipImporting,
    isZipImportRateLimited,
    nextAllowedZipImportAt,
    lastSyncedAt,
    lastEnrichedAt,
    syncStatus,
    isLoading,
    connectTrakt,
    disconnectTrakt,
    syncNow,
    enrichData,
  } = useTrakt();

  const { isPremium, isLoading: isPremiumLoading } = usePremium();

  const [isConnecting, setIsConnecting] = useState(false);
  const [isDisconnecting, setIsDisconnecting] = useState(false);

  const distanceLocale = useMemo(() => {
    switch (i18n.language) {
      case 'es-ES':
      case 'es-MX':
        return es;
      case 'fr':
      case 'fr-FR':
        return fr;
      case 'pt-BR':
        return ptBR;
      case 'pt-PT':
        return pt;
      case 'tr-TR':
        return tr;
      default:
        return enUS;
    }
  }, [i18n.language]);

  const getPreferredMessage = useCallback(
    (translationKey: string, fallback?: string) => {
      const translated = t(translationKey);
      return translated !== translationKey ? translated : (fallback ?? translated);
    },
    [t]
  );

  const formatRetryTimeMessage = useCallback(
    (nextAllowedAt?: string) => {
      if (!nextAllowedAt) {
        return undefined;
      }

      return t('trakt.rateLimitedRetryAt', {
        time: formatDistanceToNow(new Date(nextAllowedAt), {
          addSuffix: true,
          locale: distanceLocale,
        }),
      });
    },
    [distanceLocale, t]
  );

  const showRateLimitAlert = useCallback(
    (title: string, primaryMessage?: string, nextAllowedAt?: string) => {
      const alertMessage = [primaryMessage, formatRetryTimeMessage(nextAllowedAt)]
        .filter((message): message is string => Boolean(message))
        .join('\n\n');

      Alert.alert(title, alertMessage || undefined);
    },
    [formatRetryTimeMessage]
  );

  const getZipImportCardSubtitle = useCallback(
    (baseSubtitleKey: string) => {
      if (isZipImporting) {
        return t('trakt.zipImportCard.subtitleImporting', {
          defaultValue: 'An import is currently in progress. Tap to view live progress.',
        });
      }
      if (isZipImportRateLimited) {
        return t('trakt.zipImportCard.subtitleRateLimited', {
          defaultValue: 'Import cooldown active. You can start another import {{time}}.',
          time: nextAllowedZipImportAt
            ? formatDistanceToNow(nextAllowedZipImportAt, {
                addSuffix: true,
                locale: distanceLocale,
              })
            : '',
        });
      }
      return t(baseSubtitleKey);
    },
    [distanceLocale, isZipImportRateLimited, isZipImporting, nextAllowedZipImportAt, t]
  );

  const handleConnect = useCallback(async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setIsConnecting(true);
    try {
      await connectTrakt();
    } catch (error) {
      console.error('Failed to connect Trakt:', error);
      Alert.alert(t('trakt.connectionFailedTitle'), t('trakt.connectionFailedMessage'));
    } finally {
      setIsConnecting(false);
    }
  }, [connectTrakt, t]);

  const handleConnectPress = useCallback(() => {
    if (isPremiumLoading) {
      return;
    }

    if (!isPremium) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      router.push('/premium');
      return;
    }

    void handleConnect();
  }, [handleConnect, isPremium, isPremiumLoading, router]);

  const handleZipImportPress = useCallback(() => {
    if (isPremiumLoading) {
      return;
    }

    if (!isPremium) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      router.push('/premium');
      return;
    }

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push(
      onboardingHost ? ONBOARDING_IMPORT_TRAKT_ZIP_ROUTE : '/(tabs)/profile/trakt-zip-import'
    );
  }, [isPremium, isPremiumLoading, onboardingHost, router]);

  const handleSync = useCallback(async () => {
    if (isZipImporting) {
      Alert.alert(
        t('trakt.zipImportRunningTitle', { defaultValue: 'Trakt Zip Import In Progress' }),
        t('trakt.zipImportRunningDescription', {
          defaultValue:
            'A Trakt zip archive is currently being imported. Please wait for it to finish before starting a sync.',
        })
      );
      return;
    }

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      await syncNow();
    } catch (error) {
      console.error('Failed to sync:', error);
      if (error instanceof TraktRequestError && error.category === 'rate_limited') {
        showRateLimitAlert(
          t('trakt.rateLimitedTitle'),
          getPreferredMessage('trakt.rateLimitedMessage', error.message),
          error.nextAllowedSyncAt
        );
        return;
      }

      Alert.alert(t('trakt.syncFailedTitle'), t('trakt.syncFailedMessage'));
    }
  }, [getPreferredMessage, isZipImporting, showRateLimitAlert, syncNow, t]);

  const handleDisconnect = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    Alert.alert(t('trakt.disconnectTitle'), t('trakt.disconnectMessage'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('trakt.disconnectButton'),
        style: 'destructive',
        onPress: async () => {
          setIsDisconnecting(true);
          try {
            await disconnectTrakt();
          } catch (error) {
            console.error('Failed to disconnect:', error);
            Alert.alert(t('trakt.disconnectFailedTitle'), t('trakt.disconnectFailedMessage'));
          } finally {
            setIsDisconnecting(false);
          }
        },
      },
    ]);
  }, [disconnectTrakt, t]);

  const handleEnrich = useCallback(async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      await enrichData();
    } catch (error) {
      console.error('Failed to enrich:', error);

      if (error instanceof TraktRequestError && error.category === 'rate_limited') {
        showRateLimitAlert(
          error.message || t('trakt.enrichmentFailedTitle'),
          undefined,
          error.nextAllowedEnrichAt
        );
        return;
      }

      Alert.alert(t('trakt.enrichmentFailedTitle'), t('trakt.enrichmentFailedMessage'));
    }
  }, [enrichData, showRateLimitAlert, t]);

  if (isLoading) {
    return (
      <SafeAreaView style={screenStyles.container} edges={['top', 'left', 'right']}>
        <FullScreenLoading />
      </SafeAreaView>
    );
  }

  const isLockedAccount = syncStatus?.errorCategory === 'locked_account';
  const isRateLimited = syncStatus?.errorCategory === 'rate_limited';
  const isReauthRequired = syncStatus?.errorCategory === 'reauth_required';
  const isRetryingSync = syncStatus?.status === 'retrying';
  // TMDB, not Trakt, held up the episodes in some lists; everything else synced.
  const isTmdbUnavailable = syncStatus?.errorCategory === 'tmdb_unavailable';
  const getSyncErrorMessage = (fallback?: string) => {
    if (syncStatus?.errorCategory === 'storage_limit') {
      return getPreferredMessage('trakt.storageLimitMessage', fallback);
    }
    if (isTmdbUnavailable) {
      return t('trakt.tmdbUnavailableMessage');
    }

    return fallback ?? t('trakt.firstImportFailedMessage');
  };
  const isInitialSyncFailure =
    !lastSyncedAt &&
    syncStatus?.status === 'failed' &&
    !isLockedAccount &&
    !isRateLimited &&
    !isReauthRequired;
  const initialSyncFailureMessage = getSyncErrorMessage(
    syncStatus?.errorMessage ?? syncStatus?.errors?.[0]
  );
  const retryAttemptText =
    syncStatus?.attempt && isRetryingSync
      ? t('trakt.retryingAttempt', {
          attempt: syncStatus.attempt,
          maxAttempts: syncStatus.maxAttempts ?? 5,
        })
      : null;
  const retryNextAttemptText =
    syncStatus?.nextRetryAt && isRetryingSync
      ? t('trakt.retryingNextAttempt', {
          time: formatDistanceToNow(new Date(syncStatus.nextRetryAt), {
            addSuffix: true,
            locale: distanceLocale,
          }),
        })
      : null;

  const reauthBanner = isReauthRequired ? (
    <View
      style={[
        styles.errorsContainer,
        styles.lockedStateContainer,
        { backgroundColor: hexToRGBA(COLORS.error, 0.1) },
      ]}
    >
      <View style={styles.lockedStateHeader}>
        <AppIcon icon={AlertCircleIcon} size={18} color={COLORS.error} />
        <Text style={styles.errorsTitle}>{t('trakt.reauthRequiredTitle')}</Text>
      </View>
      <Text style={styles.errorText}>{t('trakt.reauthRequiredMessage')}</Text>
      <TouchableOpacity
        style={[styles.primaryButton, styles.reauthButton, { backgroundColor: COLORS.trakt }]}
        onPress={handleConnectPress}
        activeOpacity={ACTIVE_OPACITY}
        disabled={isConnecting || isPremiumLoading}
      >
        {isConnecting ? (
          <ActivityIndicator color={COLORS.white} />
        ) : (
          <>
            <AppIcon icon={Link02Icon} size={20} color={COLORS.white} />
            <Text style={styles.primaryButtonText}>{t('trakt.reconnectButton')}</Text>
          </>
        )}
      </TouchableOpacity>
    </View>
  ) : null;

  const syncStatusBanner = isReauthRequired ? (
    reauthBanner
  ) : isLockedAccount ? (
    <View
      style={[
        styles.errorsContainer,
        styles.lockedStateContainer,
        { backgroundColor: hexToRGBA(COLORS.error, 0.1) },
      ]}
    >
      <View style={styles.lockedStateHeader}>
        <AppIcon icon={AlertCircleIcon} size={18} color={COLORS.error} />
        <Text style={styles.errorsTitle}>{t('trakt.lockedAccountTitle')}</Text>
      </View>
      <Text style={styles.errorText}>
        {getPreferredMessage('trakt.lockedAccountMessage', syncStatus?.errorMessage)}
      </Text>
    </View>
  ) : isRateLimited ? (
    <View
      style={[
        styles.errorsContainer,
        styles.lockedStateContainer,
        { backgroundColor: hexToRGBA(COLORS.warning, 0.12) },
      ]}
    >
      <View style={styles.lockedStateHeader}>
        <AppIcon icon={AlertCircleIcon} size={18} color={COLORS.warning} />
        <Text style={[styles.errorsTitle, { color: COLORS.warning }]}>
          {t('trakt.rateLimitedTitle')}
        </Text>
      </View>
      <Text style={[styles.errorText, { color: COLORS.warning }]}>
        {getPreferredMessage('trakt.rateLimitedMessage', syncStatus?.errorMessage)}
      </Text>
      {syncStatus?.nextAllowedSyncAt && (
        <Text style={[styles.errorText, { color: COLORS.warning }]}>
          {t('trakt.rateLimitedRetryAt', {
            time: formatDistanceToNow(new Date(syncStatus.nextAllowedSyncAt), {
              addSuffix: true,
              locale: distanceLocale,
            }),
          })}
        </Text>
      )}
    </View>
  ) : null;

  const zipImportBanner = isZipImporting ? (
    <View
      style={[
        styles.errorsContainer,
        styles.lockedStateContainer,
        { backgroundColor: hexToRGBA(COLORS.trakt, 0.12) },
      ]}
    >
      <View style={styles.lockedStateHeader}>
        <AppIcon icon={FileZipIcon} size={18} color={COLORS.trakt} />
        <Text style={[styles.errorsTitle, { color: COLORS.trakt }]}>
          {t('trakt.zipImportRunningTitle', { defaultValue: 'Trakt Zip Import In Progress' })}
        </Text>
      </View>
      <Text style={[styles.errorText, { color: COLORS.trakt }]}>
        {t('trakt.zipImportRunningDescription', {
          defaultValue:
            'A Trakt zip archive is currently being imported. Please wait for it to finish before starting a sync.',
        })}
      </Text>
    </View>
  ) : null;

  // State: Syncing
  if (isSyncing) {
    return (
      <SafeAreaView style={screenStyles.container} edges={['top', 'left', 'right']}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => goBack()} activeOpacity={ACTIVE_OPACITY}>
            <AppIcon icon={ArrowLeft01Icon} size={24} color={COLORS.white} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>
            {isRetryingSync ? t('trakt.retryingHeader') : t('trakt.syncingHeader')}
          </Text>
        </View>
        <View style={styles.syncingContainer}>
          <View style={styles.syncingIconContainer}>
            <AppIcon icon={RefreshIcon} size={48} color={COLORS.trakt} />
          </View>
          <Text style={styles.syncingTitle}>
            {isRetryingSync ? t('trakt.retryingTitle') : t('trakt.syncingTitle')}
          </Text>
          <Text style={styles.syncingSubtitle}>
            {isRetryingSync
              ? t(isTmdbUnavailable ? 'trakt.tmdbRetryingSubtitle' : 'trakt.retryingSubtitle')
              : t('trakt.syncingSubtitle')}
          </Text>
          <ActivityIndicator size="large" color={COLORS.trakt} style={styles.syncingSpinner} />

          <View style={styles.estimateContainer}>
            <Text style={styles.estimateText}>
              {isRetryingSync ? t('trakt.retryingEstimate') : t('trakt.syncingEstimate')}
            </Text>
            {retryAttemptText ? <Text style={styles.retryMetaText}>{retryAttemptText}</Text> : null}
            {retryNextAttemptText ? (
              <Text style={styles.retryMetaText}>{retryNextAttemptText}</Text>
            ) : null}
          </View>
        </View>
      </SafeAreaView>
    );
  }

  // State: Enriching
  if (isEnriching) {
    return (
      <SafeAreaView style={screenStyles.container} edges={['top', 'left', 'right']}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => goBack()} activeOpacity={ACTIVE_OPACITY}>
            <AppIcon icon={ArrowLeft01Icon} size={24} color={COLORS.white} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>{t('trakt.enrichingHeader')}</Text>
        </View>
        <View style={styles.syncingContainer}>
          <View style={styles.syncingIconContainer}>
            <AppIcon icon={UserAiIcon} size={48} color={COLORS.warning} />
          </View>
          <Text style={styles.syncingTitle}>{t('trakt.enrichingTitle')}</Text>
          <Text style={styles.syncingSubtitle}>{t('trakt.enrichingSubtitle')}</Text>
          <ActivityIndicator size="large" color={COLORS.warning} style={styles.syncingSpinner} />

          <View style={styles.estimateContainer}>
            <Text style={styles.estimateText}>{t('trakt.enrichingEstimate')}</Text>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  // State: Not connected
  if (!isConnected) {
    return (
      <SafeAreaView style={screenStyles.container} edges={['top', 'left', 'right']}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => goBack()} activeOpacity={ACTIVE_OPACITY}>
            <AppIcon icon={ArrowLeft01Icon} size={24} color={COLORS.white} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>{t('trakt.connectHeader')}</Text>
        </View>
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <View style={styles.heroSection}>
            <View style={styles.syncIconsContainer}>
              <TraktLogo size={52} />
              <AppIcon
                icon={ArrowRight02Icon}
                size={24}
                color={COLORS.textSecondary}
                style={styles.arrowIcon}
              />
              <View style={styles.showSeekIconCircle}>
                <Image
                  source={require('@/assets/images/icon.png')}
                  style={styles.showSeekIcon}
                  contentFit="contain"
                />
              </View>
            </View>
            <Text style={styles.heroTitle}>{t('trakt.connectHeroTitle')}</Text>
            <Text style={styles.heroSubtitle}>{t('trakt.connectHeroSubtitle')}</Text>
          </View>

          {reauthBanner}

          <TouchableOpacity
            style={[styles.primaryButton, { backgroundColor: COLORS.trakt }]}
            onPress={handleConnectPress}
            activeOpacity={ACTIVE_OPACITY}
            disabled={isConnecting || isPremiumLoading}
          >
            {isConnecting ? (
              <ActivityIndicator color={COLORS.white} />
            ) : (
              <>
                <AppIcon icon={Link02Icon} size={20} color={COLORS.white} />
                <Text style={styles.primaryButtonText}>{t('trakt.connectButton')}</Text>
                {!isPremium && !isPremiumLoading && <PremiumBadge />}
              </>
            )}
          </TouchableOpacity>

          {/* Alternative Zip Import Card */}
          <TouchableOpacity
            style={styles.zipImportCard}
            onPress={handleZipImportPress}
            activeOpacity={ACTIVE_OPACITY}
            disabled={isPremiumLoading}
          >
            <View
              style={[
                styles.zipImportIconCircle,
                { backgroundColor: hexToRGBA(accentColor, 0.15) },
              ]}
            >
              <AppIcon icon={FileZipIcon} size={22} color={accentColor} />
            </View>
            <View style={styles.zipImportCardContent}>
              <View style={styles.zipImportTitleRow}>
                <Text style={styles.zipImportCardTitle}>{t('trakt.zipImportCard.title')}</Text>
              </View>
              <Text style={styles.zipImportCardSubtitle}>
                {getZipImportCardSubtitle('trakt.zipImportCard.subtitleDisconnected')}
              </Text>
            </View>
            <AppIcon icon={ArrowRight01Icon} size={20} color={COLORS.textSecondary} />
          </TouchableOpacity>

          <CollapsibleCategory title={t('trakt.whatWillBeSyncedTitle')} defaultExpanded>
            <CollapsibleFeatureItem
              text={t('trakt.willSync.watchedMoviesAndShows')}
              icon={CheckmarkCircle02Icon}
            />
            <CollapsibleFeatureItem text={t('library.ratings')} icon={CheckmarkCircle02Icon} />
            <CollapsibleFeatureItem
              text={t('trakt.willSync.customLists')}
              icon={CheckmarkCircle02Icon}
            />
            <CollapsibleFeatureItem text={t('library.watchlist')} icon={CheckmarkCircle02Icon} />
            <CollapsibleFeatureItem text={t('library.favorites')} icon={CheckmarkCircle02Icon} />
            <CollapsibleFeatureItem
              text={t('trakt.willSync.episodeProgress')}
              icon={CheckmarkCircle02Icon}
            />
          </CollapsibleCategory>

          <CollapsibleCategory title={t('trakt.howItWorksTitle')}>
            <CollapsibleFeatureItem
              text={t('trakt.howItWorks.connectTitle')}
              description={t('trakt.howItWorks.connectDescription')}
              icon={Login01Icon}
            />
            <CollapsibleFeatureItem
              text={t('trakt.howItWorks.importTitle')}
              description={t('trakt.howItWorks.importDescription')}
              icon={CloudDownloadIcon}
            />
            <CollapsibleFeatureItem
              text={t('trakt.howItWorks.enrichTitle')}
              description={t('trakt.howItWorks.enrichDescription')}
              icon={UserAiIcon}
            />
            <CollapsibleFeatureItem
              text={t('trakt.howItWorks.conflictsTitle')}
              description={t('trakt.howItWorks.conflictsDescription')}
              icon={InformationCircleIcon}
            />
          </CollapsibleCategory>
        </ScrollView>
      </SafeAreaView>
    );
  }

  // State: Connected but not synced yet
  if (!lastSyncedAt) {
    return (
      <SafeAreaView style={screenStyles.container} edges={['top', 'left', 'right']}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => goBack()} activeOpacity={ACTIVE_OPACITY}>
            <AppIcon icon={ArrowLeft01Icon} size={24} color={COLORS.white} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>{t('trakt.connectedHeader')}</Text>
        </View>
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <View style={styles.heroSection}>
            <View style={[styles.iconCircle, { backgroundColor: COLORS.success }]}>
              <AppIcon icon={Tick02Icon} size={32} color={COLORS.white} />
            </View>
            <Text style={styles.heroTitle}>{t('trakt.connectedTitle')}</Text>
            <Text style={styles.heroSubtitle}>{t('trakt.connectedSubtitle')}</Text>
          </View>

          {syncStatusBanner}
          {zipImportBanner}

          {isInitialSyncFailure ? (
            <View
              style={[
                styles.errorsContainer,
                styles.lockedStateContainer,
                { backgroundColor: hexToRGBA(COLORS.error, 0.1) },
              ]}
            >
              <View style={styles.lockedStateHeader}>
                <AppIcon icon={AlertCircleIcon} size={18} color={COLORS.error} />
                <Text style={styles.errorsTitle}>{t('trakt.firstImportFailedTitle')}</Text>
              </View>
              <Text style={styles.errorText}>{initialSyncFailureMessage}</Text>
              <Text style={styles.retryHintText}>{t('trakt.firstImportFailedHint')}</Text>
            </View>
          ) : null}

          <TouchableOpacity
            style={[
              styles.primaryButton,
              { backgroundColor: isZipImporting ? COLORS.surfaceLight : COLORS.trakt },
            ]}
            onPress={handleSync}
            activeOpacity={ACTIVE_OPACITY}
            disabled={isZipImporting}
          >
            <AppIcon
              icon={RefreshIcon}
              size={20}
              color={isZipImporting ? COLORS.textSecondary : COLORS.white}
            />
            <Text
              style={[styles.primaryButtonText, isZipImporting && { color: COLORS.textSecondary }]}
            >
              {t('trakt.importButton')}
            </Text>
          </TouchableOpacity>

          {/* Alternative Zip Import Card */}
          <TouchableOpacity
            style={styles.zipImportCard}
            onPress={handleZipImportPress}
            activeOpacity={ACTIVE_OPACITY}
            disabled={isPremiumLoading}
          >
            <View
              style={[
                styles.zipImportIconCircle,
                { backgroundColor: hexToRGBA(accentColor, 0.15) },
              ]}
            >
              <AppIcon icon={FileZipIcon} size={22} color={accentColor} />
            </View>
            <View style={styles.zipImportCardContent}>
              <View style={styles.zipImportTitleRow}>
                <Text style={styles.zipImportCardTitle}>{t('trakt.zipImportCard.title')}</Text>
              </View>
              <Text style={styles.zipImportCardSubtitle}>
                {getZipImportCardSubtitle('trakt.zipImportCard.subtitleConnected')}
              </Text>
            </View>
            <AppIcon icon={ArrowRight01Icon} size={20} color={COLORS.textSecondary} />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.disconnectButton}
            onPress={handleDisconnect}
            activeOpacity={ACTIVE_OPACITY}
            disabled={isDisconnecting}
          >
            {isDisconnecting ? (
              <ActivityIndicator color={COLORS.error} />
            ) : (
              <>
                <AppIcon icon={Unlink01Icon} size={18} color={COLORS.error} />
                <Text style={styles.disconnectButtonText}>{t('trakt.disconnectButton')}</Text>
              </>
            )}
          </TouchableOpacity>
        </ScrollView>
      </SafeAreaView>
    );
  }

  // State: Connected and synced
  const itemsSynced = syncStatus?.itemsSynced;
  const hasChangedItems = Boolean(
    itemsSynced && Object.values(itemsSynced).some((count) => count > 0)
  );
  const statsTitle =
    syncStatus?.summaryMode === 'bootstrap'
      ? t('trakt.importedItemsTitle')
      : syncStatus?.summaryMode === 'incremental'
        ? t('trakt.syncedItemsTitle')
        : t('trakt.syncedItemsFallbackTitle');
  const statsDescription =
    syncStatus?.summaryMode === 'bootstrap' ? t('trakt.importedItemsDescription') : null;

  return (
    <SafeAreaView style={screenStyles.container} edges={['top', 'left', 'right']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => goBack()} activeOpacity={ACTIVE_OPACITY}>
          <AppIcon icon={ArrowLeft01Icon} size={24} color={COLORS.white} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('trakt.connectedScreenHeader')}</Text>
      </View>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.statusSection}>
          <View style={[styles.iconCircle, { backgroundColor: COLORS.success }]}>
            <AppIcon icon={Tick02Icon} size={32} color={COLORS.white} />
          </View>
          <Text style={styles.lastSyncText}>
            {t('trakt.lastSynced', {
              time: formatDistanceToNow(lastSyncedAt, { addSuffix: true, locale: distanceLocale }),
            })}
          </Text>
        </View>

        {itemsSynced && hasChangedItems && (
          <View style={styles.statsContainer}>
            <Text style={styles.statsTitle}>{statsTitle}</Text>
            {statsDescription && <Text style={styles.statsDescription}>{statsDescription}</Text>}
            <View style={styles.statsGrid}>
              {itemsSynced.movies > 0 && (
                <StatItem label={t('media.movies')} value={itemsSynced.movies} />
              )}
              {itemsSynced.shows > 0 && (
                <StatItem label={t('media.tvShows')} value={itemsSynced.shows} />
              )}
              {itemsSynced.episodes > 0 && (
                <StatItem label={t('media.episodes')} value={itemsSynced.episodes} />
              )}
              {itemsSynced.ratings > 0 && (
                <StatItem label={t('library.ratings')} value={itemsSynced.ratings} />
              )}
              {itemsSynced.lists > 0 && (
                <StatItem label={t('library.lists')} value={itemsSynced.lists} />
              )}
              {itemsSynced.favorites > 0 && (
                <StatItem label={t('library.favorites')} value={itemsSynced.favorites} />
              )}
              {itemsSynced.watchlistItems > 0 && (
                <StatItem label={t('library.watchlist')} value={itemsSynced.watchlistItems} />
              )}
            </View>
          </View>
        )}

        {syncStatus?.status === 'completed' && !hasChangedItems && (
          <View style={styles.noChangesContainer}>
            <Text style={styles.noChangesTitle}>{t('trakt.noChangesTitle')}</Text>
            <Text style={styles.noChangesDescription}>{t('trakt.noChangesDescription')}</Text>
          </View>
        )}

        {syncStatusBanner}
        {zipImportBanner}

        {!isLockedAccount &&
          !isRateLimited &&
          syncStatus?.errors &&
          syncStatus.errors.length > 0 && (
            <View
              style={[styles.errorsContainer, { backgroundColor: hexToRGBA(accentColor, 0.1) }]}
            >
              <Text style={styles.errorsTitle}>{t('trakt.syncErrorsTitle')}</Text>
              {syncStatus.errors.slice(0, 3).map((error, index) => (
                <Text key={index} style={styles.errorText}>
                  • {getSyncErrorMessage(error)}
                </Text>
              ))}
              {syncStatus.errors.length > 3 && (
                <Text style={styles.errorText}>
                  {t('trakt.moreErrors', { count: syncStatus.errors.length - 3 })}
                </Text>
              )}
            </View>
          )}

        <TouchableOpacity
          style={[
            styles.primaryButton,
            { backgroundColor: isZipImporting ? COLORS.surfaceLight : COLORS.trakt },
          ]}
          onPress={handleSync}
          activeOpacity={ACTIVE_OPACITY}
          disabled={isZipImporting}
        >
          <AppIcon
            icon={RefreshIcon}
            size={20}
            color={isZipImporting ? COLORS.textSecondary : COLORS.white}
          />
          <Text
            style={[styles.primaryButtonText, isZipImporting && { color: COLORS.textSecondary }]}
          >
            {t('trakt.syncNowButton')}
          </Text>
        </TouchableOpacity>

        {/* Enrichment Section - show if synced but not enriched yet, or always in dev mode */}
        {lastSyncedAt && !onboardingHost && (
          <View style={styles.enrichmentSection}>
            <View style={styles.enrichmentHeader}>
              <AppIcon icon={UserAiIcon} size={24} color={COLORS.warning} />
              <Text style={styles.enrichmentTitle}>
                {__DEV__ && lastEnrichedAt
                  ? t('trakt.enrichment.devTitle')
                  : t('trakt.enrichment.title')}
              </Text>
            </View>
            <Text style={styles.enrichmentDescription}>
              {__DEV__ && lastEnrichedAt
                ? t('trakt.enrichment.devDescription')
                : t('trakt.enrichment.description')}
            </Text>
            <TouchableOpacity
              style={[styles.primaryButton, { backgroundColor: COLORS.warning }]}
              onPress={handleEnrich}
              activeOpacity={ACTIVE_OPACITY}
            >
              <AppIcon icon={UserAiIcon} size={20} color={COLORS.white} />
              <Text style={styles.primaryButtonText}>
                {__DEV__ && lastEnrichedAt
                  ? t('trakt.enrichment.devButton')
                  : t('trakt.enrichment.button')}
              </Text>
            </TouchableOpacity>
            <Text style={styles.enrichmentNote}>
              {__DEV__ ? t('trakt.enrichment.devNote') : t('trakt.enrichment.note')}
            </Text>
          </View>
        )}

        {/* Show enrichment status if already enriched */}
        {lastEnrichedAt && (
          <View style={styles.enrichedBadge}>
            <AppIcon icon={Tick02Icon} size={16} color={COLORS.success} />
            <Text style={styles.enrichedText}>
              {t('trakt.enriched', {
                time: formatDistanceToNow(lastEnrichedAt, {
                  addSuffix: true,
                  locale: distanceLocale,
                }),
              })}
            </Text>
          </View>
        )}

        {/* Alternative Zip Import Card */}
        <TouchableOpacity
          style={styles.zipImportCard}
          onPress={handleZipImportPress}
          activeOpacity={ACTIVE_OPACITY}
          disabled={isPremiumLoading}
        >
          <View
            style={[styles.zipImportIconCircle, { backgroundColor: hexToRGBA(accentColor, 0.15) }]}
          >
            <AppIcon icon={FileZipIcon} size={22} color={accentColor} />
          </View>
          <View style={styles.zipImportCardContent}>
            <View style={styles.zipImportTitleRow}>
              <Text style={styles.zipImportCardTitle}>{t('trakt.zipImportCard.title')}</Text>
            </View>
            <Text style={styles.zipImportCardSubtitle}>
              {getZipImportCardSubtitle('trakt.zipImportCard.subtitleSynced')}
            </Text>
          </View>
          <AppIcon icon={ArrowRight01Icon} size={20} color={COLORS.textSecondary} />
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.disconnectButton}
          onPress={handleDisconnect}
          activeOpacity={ACTIVE_OPACITY}
          disabled={isDisconnecting}
        >
          {isDisconnecting ? (
            <ActivityIndicator color={COLORS.error} />
          ) : (
            <>
              <AppIcon icon={Unlink01Icon} size={18} color={COLORS.error} />
              <Text style={styles.disconnectButtonText}>{t('trakt.disconnectTraktButton')}</Text>
            </>
          )}
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

function StatItem({ label, value }: { label: string; value: number }) {
  return (
    <View style={styles.statItem}>
      <Text style={styles.statValue}>{value.toLocaleString()}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.l,
    paddingVertical: SPACING.m,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.surfaceLight,
    gap: SPACING.m,
  },
  backButton: {
    padding: SPACING.xs,
  },
  headerTitle: {
    fontSize: FONT_SIZE.l,
    fontFamily: FONT_FAMILY.bold,
    color: COLORS.white,
    flex: 1,
  },
  scrollContent: {
    padding: SPACING.l,
    paddingBottom: SPACING.xxl,
  },
  heroSection: {
    alignItems: 'center',
    marginBottom: SPACING.xl,
  },
  iconCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: SPACING.l,
  },
  syncIconsContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.l,
    gap: SPACING.m,
  },
  traktIconCircle: {
    width: 70,
    height: 70,
    borderRadius: 35,
    backgroundColor: COLORS.surface,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  arrowIcon: {
    marginHorizontal: SPACING.s,
    // Optically centers it: the ShowSeek logo has 20pt of empty space inside its circle.
    transform: [{ translateX: 10 }],
  },
  showSeekIconCircle: {
    width: 70,
    height: 70,
    borderRadius: 35,
    backgroundColor: COLORS.surface,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  showSeekIcon: {
    width: 93,
    height: 93,
  },
  heroTitle: {
    fontSize: FONT_SIZE.l,
    fontFamily: FONT_FAMILY.bold,
    color: COLORS.white,
    textAlign: 'center',
    marginBottom: SPACING.s,
  },
  heroSubtitle: {
    fontSize: FONT_SIZE.m,
    color: COLORS.textSecondary,
    textAlign: 'center',
    lineHeight: 22,
  },
  primaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: SPACING.m,
    paddingHorizontal: SPACING.xl,
    borderRadius: BORDER_RADIUS.l,
    gap: SPACING.s,
    marginBottom: SPACING.m,
  },
  primaryButtonText: {
    fontSize: FONT_SIZE.m,
    fontFamily: FONT_FAMILY.bold,
    color: COLORS.white,
  },
  reauthButton: {
    marginBottom: 0,
  },
  disconnectButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: SPACING.m,
    gap: SPACING.s,
    marginTop: SPACING.m,
  },
  disconnectButtonText: {
    fontSize: FONT_SIZE.m,
    color: COLORS.error,
    fontFamily: FONT_FAMILY.medium,
  },
  syncingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.xl,
  },
  syncingIconContainer: {
    marginBottom: SPACING.l,
  },
  syncingTitle: {
    fontSize: FONT_SIZE.l,
    fontFamily: FONT_FAMILY.bold,
    color: COLORS.white,
    textAlign: 'center',
    marginBottom: SPACING.s,
  },
  syncingSubtitle: {
    fontSize: FONT_SIZE.m,
    color: COLORS.textSecondary,
    textAlign: 'center',
    lineHeight: 22,
  },
  syncingSpinner: {
    marginTop: SPACING.xl,
  },
  estimateContainer: {
    marginTop: SPACING.xl,
    paddingHorizontal: SPACING.l,
    paddingVertical: SPACING.s,
    backgroundColor: COLORS.surfaceLight,
    borderRadius: BORDER_RADIUS.m,
  },
  estimateText: {
    fontSize: FONT_SIZE.s,
    color: COLORS.textSecondary,
  },
  retryMetaText: {
    fontSize: FONT_SIZE.s,
    color: COLORS.textSecondary,
    marginTop: SPACING.xs,
    textAlign: 'center',
  },
  statusSection: {
    alignItems: 'center',
    marginBottom: SPACING.xl,
  },
  lastSyncText: {
    fontSize: FONT_SIZE.m,
    color: COLORS.textSecondary,
    marginTop: SPACING.m,
  },
  statsContainer: {
    backgroundColor: COLORS.surface,
    borderRadius: BORDER_RADIUS.l,
    padding: SPACING.l,
    marginBottom: SPACING.l,
  },
  statsTitle: {
    fontSize: FONT_SIZE.m,
    fontFamily: FONT_FAMILY.semiBold,
    color: COLORS.text,
    marginBottom: SPACING.m,
  },
  statsDescription: {
    fontSize: FONT_SIZE.s,
    color: COLORS.textSecondary,
    lineHeight: 20,
    marginBottom: SPACING.m,
  },
  noChangesContainer: {
    backgroundColor: COLORS.surfaceLight,
    borderRadius: BORDER_RADIUS.m,
    padding: SPACING.l,
    marginBottom: SPACING.l,
    gap: SPACING.xs,
  },
  noChangesTitle: {
    fontSize: FONT_SIZE.m,
    fontFamily: FONT_FAMILY.semiBold,
    color: COLORS.text,
  },
  noChangesDescription: {
    fontSize: FONT_SIZE.s,
    color: COLORS.textSecondary,
    lineHeight: 20,
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.s,
  },
  statItem: {
    backgroundColor: COLORS.surfaceLight,
    borderRadius: BORDER_RADIUS.m,
    paddingVertical: SPACING.s,
    paddingHorizontal: SPACING.m,
    minWidth: 80,
    alignItems: 'center',
    flex: 1,
  },
  statValue: {
    fontSize: FONT_SIZE.l,
    fontFamily: FONT_FAMILY.bold,
    color: COLORS.white,
  },
  statLabel: {
    fontSize: FONT_SIZE.xs,
    color: COLORS.textSecondary,
    marginTop: 2,
    textAlign: 'center',
  },
  errorsContainer: {
    borderRadius: BORDER_RADIUS.m,
    padding: SPACING.m,
    marginBottom: SPACING.l,
  },
  lockedStateContainer: {
    gap: SPACING.s,
  },
  lockedStateHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: SPACING.s,
  },
  errorsTitle: {
    fontSize: FONT_SIZE.s,
    fontFamily: FONT_FAMILY.semiBold,
    color: COLORS.error,
    marginBottom: SPACING.s,
    flexShrink: 1, // wrap within its row instead of pushing siblings off
  },
  errorText: {
    fontSize: FONT_SIZE.s,
    color: COLORS.error,
    opacity: 0.8,
    lineHeight: 18,
  },
  retryHintText: {
    fontSize: FONT_SIZE.s,
    color: COLORS.textSecondary,
    lineHeight: 18,
  },
  enrichmentSection: {
    backgroundColor: COLORS.surface,
    borderRadius: BORDER_RADIUS.l,
    padding: SPACING.l,
    marginBottom: SPACING.l,
    borderWidth: 1,
    borderColor: COLORS.warning + '40',
  },
  enrichmentHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.s,
    marginBottom: SPACING.s,
  },
  enrichmentTitle: {
    fontSize: FONT_SIZE.m,
    fontFamily: FONT_FAMILY.semiBold,
    color: COLORS.warning,
    flexShrink: 1, // wrap within its row instead of pushing siblings off
  },
  enrichmentDescription: {
    fontSize: FONT_SIZE.s,
    color: COLORS.textSecondary,
    marginBottom: SPACING.m,
    lineHeight: 18,
  },
  enrichmentNote: {
    fontSize: FONT_SIZE.xs,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginTop: SPACING.s,
  },
  enrichedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs,
    paddingVertical: SPACING.s,
    paddingHorizontal: SPACING.m,
    backgroundColor: 'rgba(70, 211, 105, 0.1)',
    borderRadius: BORDER_RADIUS.m,
    marginBottom: SPACING.m,
  },
  enrichedText: {
    fontSize: FONT_SIZE.s,
    color: COLORS.success,
    flexShrink: 1, // wrap within its row instead of pushing siblings off
  },
  zipImportCard: {
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderColor: hexToRGBA(COLORS.white, 0.08),
    borderRadius: BORDER_RADIUS.l,
    borderWidth: 1,
    flexDirection: 'row',
    marginBottom: SPACING.l,
    padding: SPACING.m,
  },
  zipImportIconCircle: {
    alignItems: 'center',
    borderRadius: 20,
    height: 40,
    justifyContent: 'center',
    marginRight: SPACING.m,
    width: 40,
  },
  zipImportCardContent: {
    flex: 1,
    marginRight: SPACING.s,
  },
  zipImportTitleRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: SPACING.xs,
    marginBottom: 2,
  },
  zipImportCardTitle: {
    color: COLORS.white,
    fontSize: FONT_SIZE.m,
    fontFamily: FONT_FAMILY.semiBold,
    flexShrink: 1, // wrap within its row instead of pushing siblings off
  },
  zipImportCardSubtitle: {
    color: COLORS.textSecondary,
    fontSize: FONT_SIZE.xs,
    lineHeight: 16,
  },
});
