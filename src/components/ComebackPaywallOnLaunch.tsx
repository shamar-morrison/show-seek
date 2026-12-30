import { useAuth } from '@/src/context/auth';
import { usePremium } from '@/src/context/PremiumContext';
import { useWhatsNew } from '@/src/hooks/useWhatsNew';
import { trackComebackPaywall } from '@/src/services/analytics';
import {
  decideComebackPaywall,
  dropOwedPaywall,
  noteAppLeft,
  noteAppOpened,
  notePaywallShown,
  setReviewHold,
} from '@/src/services/comebackPaywallService';
import { isMainTabScreen } from '@/src/utils/comebackPaywall';
import { useRouter, useSegments } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';

/** Lets a link, reminder or widget tap open its screen before looking at where the user is. */
const SETTLE_MS = 1000;
/** Later than this the user has started something, so the paywall waits for the next visit. */
const GIVE_UP_AFTER_MS = 5000;

/**
 * Opens the Premium screen for a free user who comes back after some days away (see
 * docs/comeback-paywall.md). Renders nothing. Mounted beside the tab navigator, so it never
 * runs during sign-in, onboarding or an import. Android only: purchases aren't set up on iOS.
 */
export function ComebackPaywallOnLaunch() {
  const { user } = useAuth();
  const userId = Platform.OS === 'android' && user && !user.isAnonymous ? user.uid : null;
  // Remounted per account, so nothing carries over from the last one.
  return userId ? <ComebackPaywall key={userId} userId={userId} /> : null;
}

function ComebackPaywall({ userId }: { userId: string }) {
  const router = useRouter();
  const segments = useSegments();
  const { isPremium, isLoading, prices, reverseTrial } = usePremium();
  const { shouldShow: isWhatsNewShowing } = useWhatsNew();

  const route = segments.join('/');
  const segmentsRef = useRef<readonly string[]>(segments);
  segmentsRef.current = segments;

  /** The screen the user is waiting on, once settled; null while there's nothing to decide. */
  const [waitingOn, setWaitingOn] = useState<string | null>(null);
  const visitRef = useRef(0);

  useEffect(() => {
    let timers: ReturnType<typeof setTimeout>[] = [];

    /** Leaves whatever is owed for the next visit. */
    const endVisit = () => {
      visitRef.current += 1;
      timers.forEach(clearTimeout);
      timers = [];
      setWaitingOn(null);
      setReviewHold(null);
    };

    const startVisit = async () => {
      endVisit();
      const visit = visitRef.current;
      const mayOwePaywall = await noteAppOpened(userId);
      if (!mayOwePaywall || visit !== visitRef.current) {
        return;
      }
      setReviewHold('deciding');
      timers = [
        setTimeout(() => {
          if (isMainTabScreen(segmentsRef.current)) {
            setWaitingOn(segmentsRef.current.join('/'));
          } else {
            endVisit();
          }
        }, SETTLE_MS),
        setTimeout(endVisit, GIVE_UP_AFTER_MS),
      ];
    };

    if (AppState.currentState !== 'background') {
      void startVisit();
    }
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void startVisit();
      } else if (state === 'background') {
        endVisit();
        void noteAppLeft(userId);
      }
    });

    return () => {
      subscription.remove();
      endVisit();
    };
  }, [userId]);

  const hasPrices = prices.monthly !== null && prices.yearly !== null;
  const isOnSameScreen = waitingOn !== null && waitingOn === route;
  const canDecide =
    isOnSameScreen &&
    !isLoading &&
    // null while What's New is still deciding; true when it shows this launch.
    isWhatsNewShowing === false &&
    // Premium needs no prices: it only clears what is owed.
    (isPremium || hasPrices);

  useEffect(() => {
    if (!canDecide) {
      return;
    }
    if (isPremium) {
      // A subscription or the running trial: time away before it ends owes nothing later.
      setWaitingOn(null);
      setReviewHold(null);
      void dropOwedPaywall(userId);
      return;
    }

    let isCurrent = true;
    void decideComebackPaywall(userId, { hasTrialEnded: reverseTrial.hasEnded }).then(
      (decision) => {
        // The user moved on, left or ran out the clock meanwhile: the next visit decides.
        if (!isCurrent) {
          return;
        }
        setWaitingOn(null);
        if (decision === 'show') {
          setReviewHold('shown');
          void notePaywallShown(userId);
          void trackComebackPaywall({ action: 'shown' });
          router.push({ pathname: '/premium', params: { source: 'comeback' } });
          return;
        }
        setReviewHold(null);
        if (decision === 'drop') {
          void dropOwedPaywall(userId);
        }
      }
    );
    return () => {
      isCurrent = false;
    };
  }, [canDecide, isPremium, reverseTrial.hasEnded, router, userId]);

  return null;
}
