import { usePremium } from '@/src/context/PremiumContext';

/**
 * Whether saved Premium settings (Spoiler protection, Hide watched content) apply right now:
 * while the user has Premium, paid or reverse trial. When Premium ends they stop applying
 * (their switches are locked, so they couldn't be turned off otherwise), and the saved choice
 * is kept so upgrading brings them straight back.
 *
 * While Premium status is still loading they apply as saved, so a paying user never sees
 * spoilers or watched titles flash in at launch.
 */
export function usePremiumSettingsActive(): boolean {
  const { isPremium, isLoading } = usePremium();
  return isPremium || isLoading;
}
