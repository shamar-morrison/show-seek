import { useAuth } from '@/src/context/auth';
import { usePremium } from '@/src/context/PremiumContext';
import { accountDeletionService } from '@/src/services/AccountDeletionService';
import {
  clearLocalAccountData,
  isPolarDeleteBlocked,
  isPolarSubscriptionActiveError,
} from '@/src/utils/accountDeletion';
import { clearAppCache } from '@/src/utils/appCache';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Linking } from 'react-native';

const SHOWSEEK_WEB_URL = 'https://show-seek.app/';
const DISCORD_INVITE_URL = 'https://discord.gg/gBDWgTtgFj';
const PACKAGE_ID = 'app.horizon.showseek';
const PLAY_STORE_URL = `market://details?id=${PACKAGE_ID}`;

/**
 * Custom hook that encapsulates all profile screen business logic.
 * Returns state and handlers for the profile screen.
 */
export function useProfileLogic() {
  const { t } = useTranslation();
  const { user, resetSession, signOut } = useAuth();
  const {
    isPremium,
    isPaidPremium,
    reverseTrial,
    isLoading: isPremiumLoading,
    premiumProvider,
    premiumSubscriptionState,
    premiumSource,
  } = usePremium();
  const router = useRouter();

  const [isSigningOut, setIsSigningOut] = useState(false);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [isClearingCache, setIsClearingCache] = useState(false);
  const [showWebAppModal, setShowWebAppModal] = useState(false);

  const handleRateApp = useCallback(async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      await Linking.openURL(PLAY_STORE_URL);
    } catch {
      try {
        await Linking.openURL(`https://play.google.com/store/apps/details?id=${PACKAGE_ID}`);
      } catch {
        Alert.alert(t('common.errorTitle'), t('profile.unableToOpenPlayStore'));
      }
    }
  }, [t]);

  const handleOpenWebApp = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setShowWebAppModal(true);
  }, []);

  const handleJoinDiscord = useCallback(async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      await Linking.openURL(DISCORD_INVITE_URL);
    } catch {
      Alert.alert(t('common.errorTitle'), t('profile.unableToOpenDiscord'));
    }
  }, [t]);

  const handleConfirmOpenWebApp = useCallback(async () => {
    setShowWebAppModal(false);
    try {
      await Linking.openURL(SHOWSEEK_WEB_URL);
    } catch {
      Alert.alert(t('common.errorTitle'), t('profile.unableToOpenWebsite'));
    }
  }, [t]);

  const handleCloseWebAppModal = useCallback(() => {
    setShowWebAppModal(false);
  }, []);

  const handleExportData = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push('/(tabs)/profile/export-data' as any);
  }, [router]);

  const handleImdbImport = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push('/(tabs)/profile/imdb-import' as any);
  }, [router]);

  const handleTvTimeImport = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push('/(tabs)/profile/tvtime-import' as any);
  }, [router]);

  const handleSimklImport = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push('/(tabs)/profile/simkl-import' as any);
  }, [router]);

  const handleShowlyImport = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push('/(tabs)/profile/showly-import' as any);
  }, [router]);

  const handleClearCache = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    Alert.alert(t('profile.clearCacheTitle'), t('profile.clearCacheMessage'), [
      {
        text: t('common.cancel'),
        style: 'cancel',
      },
      {
        text: t('common.clearAll'),
        style: 'destructive',
        onPress: async () => {
          setIsClearingCache(true);
          try {
            await clearAppCache();
            Alert.alert(t('common.success'), t('profile.cacheCleared'));
          } catch (error) {
            console.error('[profile] Failed to clear cache:', error);
            Alert.alert(t('common.errorTitle'), t('profile.clearCacheFailed'));
          } finally {
            setIsClearingCache(false);
          }
        },
      },
    ]);
  }, [t]);

  const handleSignOut = useCallback(async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setIsSigningOut(true);
    try {
      await signOut();
    } catch {
      Alert.alert(t('common.errorTitle'), t('auth.signOutFailed'));
    } finally {
      setIsSigningOut(false);
    }
  }, [signOut, t]);

  const executeDeleteAccount = useCallback(async () => {
    if (!user?.uid) {
      return;
    }

    setIsDeletingAccount(true);

    try {
      await accountDeletionService.deleteAccount();

      try {
        await clearLocalAccountData(user.uid);
      } catch (cleanupError) {
        console.warn(
          '[profile] Failed to clear local account data after remote deletion:',
          cleanupError
        );
      }

      try {
        await signOut();
      } catch (signOutError) {
        console.warn('[profile] Failed to sign out after account deletion:', signOutError);
        resetSession();
      }

      router.replace('/(auth)/sign-in');
    } catch (error) {
      console.error('[profile] Failed to delete account:', error);
      if (isPolarSubscriptionActiveError(error)) {
        Alert.alert(
          t('profile.deleteAccountPolarActiveTitle'),
          t('profile.deleteAccountPolarActiveMessage')
        );
      } else {
        Alert.alert(t('common.errorTitle'), t('profile.deleteAccountFailed'));
      }
    } finally {
      setIsDeletingAccount(false);
    }
  }, [resetSession, router, signOut, t, user?.uid]);

  const handleDeleteAccount = useCallback(() => {
    if (!user?.uid || isDeletingAccount) {
      return;
    }

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    // Only block from live listener data. Cached/fallback data may be stale,
    // so skip the pre-check there and let the callable decide instead.
    if (
      premiumSource === 'live' &&
      isPolarDeleteBlocked({
        isPremium: isPaidPremium,
        provider: premiumProvider,
        subscriptionState: premiumSubscriptionState,
      })
    ) {
      Alert.alert(
        t('profile.deleteAccountPolarActiveTitle'),
        t('profile.deleteAccountPolarActiveMessage')
      );
      return;
    }

    Alert.alert(t('profile.deleteAccountTitle'), t('profile.deleteAccountMessage'), [
      {
        text: t('common.cancel'),
        style: 'cancel',
      },
      {
        text: t('profile.deleteAccountContinue'),
        style: 'destructive',
        onPress: () => {
          Alert.alert(t('profile.deleteAccountFinalTitle'), t('profile.deleteAccountFinalMessage'), [
            {
              text: t('common.cancel'),
              style: 'cancel',
            },
            {
              text: t('profile.deleteAccountAction'),
              style: 'destructive',
              onPress: () => {
                void executeDeleteAccount();
              },
            },
          ]);
        },
      },
    ]);
  }, [
    executeDeleteAccount,
    isDeletingAccount,
    isPaidPremium,
    premiumProvider,
    premiumSource,
    premiumSubscriptionState,
    t,
    user?.uid,
  ]);

  const handleUpgradePress = useCallback(() => {
    router.push('/premium');
  }, [router]);

  const handleAccountPress = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push('/(tabs)/profile/account' as any);
  }, [router]);

  const handleLanguagePress = useCallback(() => {
    router.push('/(tabs)/profile/language' as any);
  }, [router]);

  const handleRegionPress = useCallback(() => {
    router.push('/(tabs)/profile/region' as any);
  }, [router]);

  const handleColorPress = useCallback(() => {
    router.push('/(tabs)/profile/colors' as any);
  }, [router]);

  const handleLaunchScreenPress = useCallback(() => {
    router.push('/(tabs)/profile/default-launch-screen' as any);
  }, [router]);

  const handleActionButtonsPress = useCallback(() => {
    router.push('/(tabs)/profile/action-buttons' as any);
  }, [router]);

  const handleContinueWatchingFromPress = useCallback(() => {
    router.push('/(tabs)/profile/continue-watching-from' as any);
  }, [router]);

  const handleHiddenTitlesPress = useCallback(() => {
    router.push('/(tabs)/profile/hidden-titles' as any);
  }, [router]);

  const handleTipsPress = useCallback(() => {
    router.push('/(tabs)/profile/tips' as any);
  }, [router]);

  const handleTraktPress = useCallback(() => {
    router.push('/(tabs)/profile/trakt-settings');
  }, [router]);

  const handleStremioPress = useCallback(() => {
    router.push('/(tabs)/profile/stremio-settings' as any);
  }, [router]);

  const handleAboutPress = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push('/(tabs)/profile/about' as any);
  }, [router]);

  const handlePremiumPress = useCallback(() => {
    router.push('/premium');
  }, [router]);

  return {
    // User
    user,
    isPremium,
    isPaidPremium,
    reverseTrial,
    isPremiumLoading,

    // Modal states
    isSigningOut,
    isDeletingAccount,
    isClearingCache,
    showWebAppModal,

    // Handlers
    handleRateApp,
    handleJoinDiscord,
    handleOpenWebApp,
    handleConfirmOpenWebApp,
    handleCloseWebAppModal,
    handleImdbImport,
    handleTvTimeImport,
    handleSimklImport,
    handleShowlyImport,
    handleExportData,
    handleClearCache,
    handleDeleteAccount,
    handleSignOut,
    handleUpgradePress,
    handleAccountPress,
    handleLanguagePress,
    handleRegionPress,
    handleColorPress,
    handleLaunchScreenPress,
    handleActionButtonsPress,
    handleContinueWatchingFromPress,
    handleHiddenTitlesPress,
    handleTipsPress,
    handleTraktPress,
    handleStremioPress,
    handleAboutPress,
    handlePremiumPress,
  };
}
