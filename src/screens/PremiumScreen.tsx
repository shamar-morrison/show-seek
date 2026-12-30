import {
  PremiumFeaturesSection,
  PremiumPaywallFooter,
  PremiumPaywallScreenShell,
  type PremiumPaywallPlanOption,
} from '@/src/components/premium/PremiumPaywallLayout';
import { resolvePremiumBillingDisclosure } from '@/src/components/premium/premiumPaywallCopy';
import { FullScreenLoading } from '@/src/components/ui/FullScreenLoading';
import { COLORS, FONT_FAMILY, SPACING } from '@/src/constants/theme';
import { useAccentColor } from '@/src/context/AccentColorProvider';
import { useAuth } from '@/src/context/auth';
import { isPremiumAuthRequiredError, resolvePremiumSavingsPercent, type PremiumPlan } from '@/src/context/premiumBilling';
import { usePremium } from '@/src/context/PremiumContext';
import { useAccountRequired } from '@/src/hooks/useAccountRequired';
import { trackComebackPaywall, trackPremiumPaywallView } from '@/src/services/analytics';
import { notePaywallShown } from '@/src/services/comebackPaywallService';
import { screenStyles } from '@/src/styles/screenStyles';
import { resolvePreferredDisplayName } from '@/src/utils/userUtils';
import { AppIcon } from '@/src/components/ui/AppIcon';
import { CheckmarkCircle02Icon } from '@hugeicons/core-free-icons';
import { useRouter } from 'expo-router';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

interface PremiumScreenProps {
  /** Opened by the app after days away, not by the user (docs/comeback-paywall.md). */
  isComeback?: boolean;
}

export default function PremiumScreen({ isComeback = false }: PremiumScreenProps) {
  const {
    isPaidPremium,
    reverseTrial,
    isLoading,
    monthlyTrial,
    billingDetails,
    purchasePremium,
    restorePurchases,
    prices,
  } = usePremium();
  const router = useRouter();
  const { t } = useTranslation();
  const { accentColor } = useAccentColor();
  const { loading: isAuthLoading, user } = useAuth();
  const requireAccount = useAccountRequired();
  const [isRestoring, setIsRestoring] = React.useState(false);
  const [selectedPlan, setSelectedPlan] = React.useState<PremiumPlan>('monthly');
  const wasPremiumRef = React.useRef(isPaidPremium);
  const isGuestBlocked = !user || user.isAnonymous;
  const userId = user?.uid;
  const hasPaidRef = React.useRef(isPaidPremium);

  React.useEffect(() => {
    if (isAuthLoading || !isGuestBlocked) {
      return;
    }

    if (requireAccount()) {
      router.back();
    }
  }, [isAuthLoading, isGuestBlocked, requireAccount, router]);

  React.useEffect(() => {
    if (!isAuthLoading && !isGuestBlocked && !isLoading && !isPaidPremium) {
      void trackPremiumPaywallView();
      if (userId) {
        void notePaywallShown(userId);
      }
    }
  }, [isAuthLoading, isGuestBlocked, isLoading, isPaidPremium, userId]);

  React.useEffect(() => {
    if (isPaidPremium) {
      hasPaidRef.current = true;
    }
  }, [isPaidPremium]);

  // On leaving, so the close button, Android's back button and a swipe all count.
  React.useEffect(() => {
    if (!isComeback) {
      return;
    }
    return () => {
      if (!hasPaidRef.current) {
        void trackComebackPaywall({ action: 'dismissed' });
      }
    };
  }, [isComeback]);

  const monthlyPrice = prices.monthly || t('premium.monthlyPriceFallback');
  const yearlyPrice = prices.yearly || t('premium.yearlyPriceFallback');
  const selectedPlanDisclosure = resolvePremiumBillingDisclosure({
    billingDetails: billingDetails[selectedPlan],
    fallbackPrice: selectedPlan === 'monthly' ? monthlyPrice : yearlyPrice,
    isMonthlyTrialEligible: monthlyTrial.isEligible,
    plan: selectedPlan,
    t,
  });
  const resolvedDisplayName = resolvePreferredDisplayName(user?.displayName, null, user?.email);
  const readyTitle = resolvedDisplayName
    ? t('premium.readyTitle', { name: resolvedDisplayName })
    : t('premium.readyTitleFallback');
  // The free trial only applies to the monthly plan, so the CTA reflects the
  // trial only while monthly is selected and the user is eligible.
  const subscribeButtonLabel =
    selectedPlan === 'monthly' && monthlyTrial.isEligible
      ? t('premium.freeTrialSubscribeButton')
      : t('premium.subscribeButton');

  React.useEffect(() => {
    if (!wasPremiumRef.current && isPaidPremium) {
      Alert.alert(t('premium.successTitle'), t('premium.successMessage'), [
        { text: t('common.ok'), onPress: () => router.back() },
      ]);
    }
    wasPremiumRef.current = isPaidPremium;
  }, [isPaidPremium, router, t]);

  const handlePurchase = async () => {
    try {
      const purchased = await purchasePremium(selectedPlan);
      if (purchased) {
        hasPaidRef.current = true;
        if (isComeback) {
          void trackComebackPaywall({ action: 'purchased' });
        }
      }
    } catch (error: any) {
      if (isPremiumAuthRequiredError(error)) {
        requireAccount();
        return;
      }

      const code = String(error?.code || '').toLowerCase();
      const message = String(error?.message || '').toLowerCase();
      const isUserCanceled =
        code === 'e_user_cancelled' ||
        code === 'user-cancelled' ||
        message === 'user canceled' ||
        message.includes('user cancelled');

      if (!isUserCanceled) {
        Alert.alert(t('premium.purchaseFailedTitle'), error.message || t('errors.generic'));
      }
    }
  };

  const handleRestore = async () => {
    if (isRestoring) return;

    setIsRestoring(true);
    try {
      const restored = await restorePurchases();
      if (restored) {
        Alert.alert(t('premium.restoreCompleteTitle'), t('premium.restoreCompleteMessage'));
      } else {
        Alert.alert(t('premium.noPurchasesTitle'), t('premium.noPurchasesMessage'));
      }
    } catch (error: any) {
      if (isPremiumAuthRequiredError(error)) {
        requireAccount();
        return;
      }
      Alert.alert(t('premium.restoreFailedTitle'), error?.message || t('errors.generic'));
    } finally {
      setIsRestoring(false);
    }
  };

  if (isAuthLoading || isLoading) {
    return <FullScreenLoading />;
  }

  if (isGuestBlocked) {
    return null;
  }

  if (isPaidPremium) {
    return (
      <SafeAreaView style={screenStyles.container}>
        <View style={styles.content}>
          <AppIcon icon={CheckmarkCircle02Icon} size={80} color={accentColor} />
          <Text style={styles.title}>{t('premium.alreadyPremiumTitle')}</Text>
          <Text style={styles.description}>{t('premium.alreadyPremiumDescription')}</Text>
          <TouchableOpacity
            style={[styles.button, { backgroundColor: accentColor }]}
            onPress={() => router.back()}
          >
            <Text style={styles.buttonText}>{t('common.goBack')}</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  // Only one badge at a time: the trial badge when the user is eligible,
  // otherwise the yearly savings replacing the generic best-value badge.
  const yearlySavingsPercent = resolvePremiumSavingsPercent({
    monthlyPriceAmount: billingDetails.monthly.priceAmount,
    yearlyPriceAmount: billingDetails.yearly.priceAmount,
  });
  const yearlyBadgeText = monthlyTrial.isEligible
    ? undefined
    : yearlySavingsPercent != null
      ? t('premium.saveBadge', { percent: yearlySavingsPercent })
      : t('premium.bestValueBadge');
  const yearlyMonthlyEquivalent = billingDetails.yearly.pricePerMonthDisplay;

  // Reverse trial: how long is left (or that it ended) in place of the generic subtitle.
  const paywallSubtitle = reverseTrial.isActive
    ? reverseTrial.daysLeft === 1
      ? t('reverseTrial.bannerLastDay')
      : t('reverseTrial.bannerDaysLeft', { count: reverseTrial.daysLeft })
    : reverseTrial.hasEnded
      ? t('reverseTrial.bannerEnded')
      : t('premium.unlockSubtitle');

  const plans: PremiumPaywallPlanOption[] = [
    {
      testID: 'plan-monthly',
      badgeTestID: 'plan-monthly-badge',
      badgeText: monthlyTrial.isEligible ? t('premium.trialBadge') : undefined,
      isSelected: selectedPlan === 'monthly',
      onPress: () => setSelectedPlan('monthly'),
      planName: t('premium.monthlyPlanName'),
      planPeriod: t('premium.perMonth'),
      planPrice: monthlyPrice,
    },
    {
      testID: 'plan-yearly',
      badgeTestID: 'plan-yearly-badge',
      badgeText: yearlyBadgeText,
      isSelected: selectedPlan === 'yearly',
      onPress: () => setSelectedPlan('yearly'),
      planName: t('premium.yearlyPlanName'),
      planPeriod: yearlyMonthlyEquivalent ? t('premium.perMonth') : t('premium.perYear'),
      planPrice: yearlyMonthlyEquivalent ?? yearlyPrice,
      secondaryPriceText: yearlyMonthlyEquivalent
        ? t('premium.billedAs', {
            period: t('premium.periodYearLabel'),
            price: yearlyPrice,
          })
        : undefined,
    },
  ];

  return (
    <PremiumPaywallScreenShell
      closeButtonTestID="premium-close-button"
      footer={
        <PremiumPaywallFooter
          accentColor={accentColor}
          billingDisclosure={selectedPlanDisclosure}
          isRestoring={isRestoring}
          onRestore={handleRestore}
          onSubscribe={handlePurchase}
          plans={plans}
          subscribeButtonLabel={subscribeButtonLabel}
          subscribeButtonTestID="subscribe-button"
        />
      }
      onClose={() => router.back()}
      subtitle={paywallSubtitle}
      title={readyTitle}
    >
      <PremiumFeaturesSection />
    </PremiumPaywallScreenShell>
  );
}

const styles = StyleSheet.create({
  content: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  title: {
    fontSize: 28,
    fontFamily: FONT_FAMILY.bold,
    color: COLORS.text,
    textAlign: 'center',
    marginTop: SPACING.m,
    marginBottom: 8,
  },
  description: {
    fontSize: 18,
    color: COLORS.text,
    textAlign: 'center',
    marginTop: SPACING.m,
    marginBottom: SPACING.xl,
  },
  button: {
    width: '100%',
    paddingVertical: SPACING.m,
    borderRadius: 12,
    alignItems: 'center',
  },
  buttonText: {
    color: COLORS.black,
    fontSize: 18,
    fontFamily: FONT_FAMILY.bold,
  },
});
