import { retryClaimedOnboardingAnswers } from '@/src/services/onboardingSetup';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

/** Save, in the background, onboarding answers an earlier launch couldn't save to this account. */
export function useOnboardingAnswersRetry(userId: string | null): void {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (userId) {
      void retryClaimedOnboardingAnswers(userId, queryClient);
    }
  }, [queryClient, userId]);
}
