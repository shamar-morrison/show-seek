import {
  PremiumFeaturesSection,
  PremiumPaywallFooter,
  PremiumPaywallScreenShell,
  type PremiumPaywallPlanOption,
} from '@/src/components/premium/PremiumPaywallLayout';
import { resolvePremiumBillingDisclosure } from '@/src/components/premium/premiumPaywallCopy';
import { FullScreenLoading } from '@/src/components/ui/FullScreenLoading';
import { useAccentColor } from '@/src/context/AccentColorProvider';
import { isPremiumAuthRequiredError, resolvePremiumSavingsPercent, type PremiumPlan } from '@/src/context/premiumBilling';
import { usePremium } from '@/src/context/PremiumContext';
import { useAccountRequired } from '@/src/hooks/useAccountRequired';
import { usePaywallExitGuard } from '@/src/hooks/usePaywallExitGuard';
import { trackPaywallInteraction } from '@/src/services/analytics';
import { WinbackOfferModal } from '@/src/components/WinbackOfferModal';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from 'react-native';

export const ONBOARDING_PAYWALL_CLOSE_BUTTON_REVEAL_DELAY_MS = 30_000;

interface OnboardingPaywallStepProps {
  displayName: string;
  onClose: () => void;
}

export default function OnboardingPaywallStep({
  displayName,
  onClose,
}: OnboardingPaywallStepProps) {
  const { t } = useTranslation();
  const { accentColor } = useAccentColor();
  const requireAccount = useAccountRequired();
  const {
    billingDetails,
    isPaidPremium,
    isLoading,
    monthlyTrial,
    purchasePremium,
    restorePurchases,
    prices,
  } = usePremium();
  const [selectedPlan, setSelectedPlan] = React.useState<PremiumPlan>('monthly');
  const [isRestoring, setIsRestoring] = React.useState(false);
  const wasPremiumRef = React.useRef(isPaidPremium);

  const {
    isWinbackModalVisible,
    handleDecline,
    handleCloseAttempt,
    dismissWinbackModal,
  } = usePaywallExitGuard({
    screenName: 'onboarding-paywall',
    onExit: onClose,
    // Instrumentation-only: every close-button tap or hardware back press on
    // this step funnels through the guard, so this is the single touchpoint
    // for exit-attempt tracking (complements the win-back shown/decision events).
    onExitAttempt: () => {
      void trackPaywallInteraction({ action: 'dismiss' });
    },
  });

  const monthlyPrice = prices.monthly || t('premium.monthlyPriceFallback');
  const yearlyPrice = prices.yearly || t('premium.yearlyPriceFallback');
  const selectedPlanDisclosure = resolvePremiumBillingDisclosure({
    billingDetails: billingDetails[selectedPlan],
    fallbackPrice: selectedPlan === 'monthly' ? monthlyPrice : yearlyPrice,
    isMonthlyTrialEligible: monthlyTrial.isEligible,
    plan: selectedPlan,
    t,
  });
  const trimmedDisplayName = displayName.trim();
  const readyTitle = trimmedDisplayName
    ? t('premium.readyTitle', { name: trimmedDisplayName })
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
        { text: t('common.ok'), onPress: onClose },
      ]);
    }
    wasPremiumRef.current = isPaidPremium;
  }, [isPaidPremium, onClose, t]);

  const handlePurchase = async () => {
    // Fire before the purchase flow resolves so attempts are captured
    // regardless of outcome (mirrors trackAuthInteraction tap-before-await).
    void trackPaywallInteraction({ action: 'purchase_attempt' });
    try {
      const purchased = await purchasePremium(selectedPlan);
      // Fire as soon as the purchase resolves with an active entitlement, before
      // any isPaidPremium-driven alert/navigation, so it never depends on later steps.
      // A `false` result is tracked with a neutral label, not as a cancel: it covers
      // RevenueCat cancels, Polar-blocked users, and purchases with no active entitlement.
      if (purchased) {
        void trackPaywallInteraction({ action: 'purchase_success' });
      } else {
        void trackPaywallInteraction({ action: 'purchase_not_completed' });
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

      if (isUserCanceled) {
        // User-initiated cancellation is tracked separately from genuine
        // failures, mirroring how trackAuthInteraction maps cancel to dismiss.
        void trackPaywallInteraction({ action: 'purchase_cancel' });
      } else {
        void trackPaywallInteraction({ action: 'purchase_error' });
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

  if (isLoading) {
    return <FullScreenLoading />;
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

  const plans: PremiumPaywallPlanOption[] = [
    {
      testID: 'onboarding-plan-monthly',
      badgeTestID: 'onboarding-plan-monthly-badge',
      badgeText: monthlyTrial.isEligible ? t('premium.trialBadge') : undefined,
      isSelected: selectedPlan === 'monthly',
      onPress: () => setSelectedPlan('monthly'),
      planName: t('premium.monthlyPlanName'),
      planPeriod: t('premium.perMonth'),
      planPrice: monthlyPrice,
    },
    {
      testID: 'onboarding-plan-yearly',
      badgeTestID: 'onboarding-plan-yearly-badge',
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
    <>
      <PremiumPaywallScreenShell
        closeButtonTestID="onboarding-paywall-close-button"
        closeButtonFadeDurationMs={450}
        closeButtonRevealDelayMs={ONBOARDING_PAYWALL_CLOSE_BUTTON_REVEAL_DELAY_MS}
        footer={
          <PremiumPaywallFooter
            accentColor={accentColor}
            billingDisclosure={selectedPlanDisclosure}
            isRestoring={isRestoring}
            onRestore={handleRestore}
            onSubscribe={handlePurchase}
            plans={plans}
            subscribeButtonLabel={subscribeButtonLabel}
            subscribeButtonTestID="onboarding-subscribe-button"
          />
        }
        onClose={handleCloseAttempt}
        subtitle={t('premium.onboardingUnlockSubtitle')}
        title={readyTitle}
      >
        <PremiumFeaturesSection />
      </PremiumPaywallScreenShell>

      <WinbackOfferModal
        visible={isWinbackModalVisible}
        onDecline={handleDecline}
        onSuccess={dismissWinbackModal}
        screenName="onboarding-paywall"
      />
    </>
  );
}
