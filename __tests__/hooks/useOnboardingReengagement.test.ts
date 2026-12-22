import { act, renderHook } from '@testing-library/react-native';
import * as Notifications from 'expo-notifications';
import { AppState, type AppStateStatus } from 'react-native';

jest.mock('expo-notifications', () => ({
  scheduleNotificationAsync: jest.fn(),
  cancelScheduledNotificationAsync: jest.fn(),
  SchedulableTriggerInputTypes: { DATE: 'date' },
  AndroidNotificationPriority: { HIGH: 'high' },
}));
const mockTrackScheduled = jest.fn();
jest.mock('@/src/services/analytics', () => ({
  trackOnboardingReengagementScheduled: (...args: unknown[]) => mockTrackScheduled(...args),
}));

import { useOnboardingReengagement } from '@/src/hooks/useOnboardingReengagement';

const schedule = Notifications.scheduleNotificationAsync as jest.Mock;
const cancel = Notifications.cancelScheduledNotificationAsync as jest.Mock;

describe('useOnboardingReengagement', () => {
  let changeAppState: (state: AppStateStatus) => void;
  const mockRemove = jest.fn();
  const go = (state: AppStateStatus) =>
    act(async () => {
      changeAppState(state);
    });

  beforeEach(() => {
    jest.clearAllMocks();
    schedule.mockResolvedValue('onboarding-reengagement');
    cancel.mockResolvedValue(undefined);
    (AppState as any).currentState = 'active';
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_event: any, handler: any) => {
      changeAppState = handler;
      return { remove: mockRemove } as any;
    });
  });

  it('schedules one reminder for the current step when the user leaves', async () => {
    const { rerender } = renderHook(({ step }: { step: number }) => useOnboardingReengagement(step), {
      initialProps: { step: 0 },
    });
    rerender({ step: 2 });
    await go('inactive');
    await go('background');

    expect(schedule).toHaveBeenCalledTimes(1);
    expect(schedule).toHaveBeenCalledWith(
      expect.objectContaining({
        identifier: 'onboarding-reengagement',
        content: expect.objectContaining({
          title: expect.stringMatching(/\S/),
          body: expect.stringMatching(/\S/),
          data: { type: 'onboarding_reengagement', stepIndex: 2 },
        }),
      })
    );
    expect(mockTrackScheduled).toHaveBeenCalledWith({
      stepIndex: 2,
      stepId: 'streaming-providers',
    });
  });

  it('cancels it when the user comes back', async () => {
    renderHook(() => useOnboardingReengagement(1));
    await go('background');
    cancel.mockClear();
    await go('active');
    expect(cancel).toHaveBeenCalledWith('onboarding-reengagement');
  });

  it('leaves no reminder behind when the user returns while it is being scheduled', async () => {
    let finishScheduling!: () => void;
    schedule.mockReturnValue(new Promise<void>((resolve) => (finishScheduling = resolve)));
    renderHook(() => useOnboardingReengagement(1));
    await go('background');
    await go('active');
    cancel.mockClear();

    await act(async () => finishScheduling());

    expect(cancel).toHaveBeenCalledTimes(1);
    expect(mockTrackScheduled).not.toHaveBeenCalled();
  });

  it('stops listening once onboarding is left', () => {
    renderHook(() => useOnboardingReengagement(1)).unmount();
    expect(mockRemove).toHaveBeenCalledTimes(1);
  });
});
