const mockLogEvent = jest.fn();
const mockLogScreenView = jest.fn();
const mockSetAnalyticsCollectionEnabled = jest.fn();

jest.mock('@react-native-firebase/analytics', () => ({
  __esModule: true,
  default: () => ({
    logEvent: (...args: unknown[]) => mockLogEvent(...args),
    logScreenView: (...args: unknown[]) => mockLogScreenView(...args),
    setAnalyticsCollectionEnabled: (...args: unknown[]) =>
      mockSetAnalyticsCollectionEnabled(...args),
  }),
}));

describe('analytics.android wrappers', () => {
  beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
    mockSetAnalyticsCollectionEnabled.mockResolvedValue(undefined);
    mockLogEvent.mockResolvedValue(undefined);
    mockLogScreenView.mockResolvedValue(undefined);
  });

  const loadModule = () =>
    require('@/src/services/analytics.android') as typeof import('@/src/services/analytics.android');

  // Verifies each audited analytics wrapper emits the exact Firebase event name expected by downstream dashboards.
  it('uses the expected Firebase event names for audited wrappers', async () => {
    const analytics = loadModule();

    await analytics.trackSignOut();
    await analytics.trackPurchaseSuccess({
      plan: 'monthly',
      productId: 'monthly_showseek_sub',
      price: 3,
      currency: 'USD',
    });
    await analytics.trackPurchaseFailure({
      plan: 'monthly',
      productId: 'monthly_showseek_sub',
      reason: 'cancelled',
      code: 'USER_CANCELLED',
    });
    await analytics.trackRestoreSuccess({
      productId: 'monthly_showseek_sub',
      restoredPremium: true,
    });
    await analytics.trackRestoreFailure({
      reason: 'network',
      code: 'NETWORK',
    });
    await analytics.trackOnboardingComplete({
      language: 'en-US',
      region: 'US',
      favoriteMovieGenreCount: 2,
      favoriteTVGenreCount: 1,
      favoriteShowCount: 3,
    });
    await analytics.trackTraktConnect();
    await analytics.trackTraktSyncComplete({ itemsSynced: 42 });
    await analytics.trackTraktSyncFailure({ category: 'rate_limited' });
    await analytics.trackImdbImportComplete({
      processedActions: 10,
      processedEntities: 6,
    });
    await analytics.trackImdbImportFailure({ errorCode: 'UPLOAD_FAILED' });
    await analytics.trackAuthInteraction({ option: 'google', action: 'tap' });
    await analytics.trackOnboardingStepView({ stepIndex: 0, stepId: 'region' });

    expect(mockLogEvent.mock.calls.map(([eventName]) => eventName)).toEqual([
      'sign_out',
      'purchase_success',
      'purchase_failure',
      'restore_success',
      'restore_failure',
      'onboarding_complete',
      'trakt_connect',
      'trakt_sync_complete',
      'trakt_sync_failure',
      'imdb_import_complete',
      'imdb_import_failure',
      'auth_option_interaction',
      'onboarding_step_view',
    ]);
  });

  // Verifies each wrapper maps its input fields into the correct Firebase parameter keys and value types.
  it('maps wrapper parameters into the expected Firebase analytics params', async () => {
    const analytics = loadModule();

    await analytics.trackPurchaseSuccess({
      plan: 'yearly',
      productId: 'showseek_yearly_sub',
      price: 12,
      currency: 'USD',
    });
    await analytics.trackPurchaseFailure({
      plan: 'monthly',
      productId: null,
      reason: 'network',
      code: null,
    });
    await analytics.trackRestoreSuccess({
      productId: null,
      restoredPremium: false,
    });
    await analytics.trackRestoreFailure({
      reason: 'timeout',
      code: 'TIMEOUT',
    });
    await analytics.trackOnboardingComplete({
      language: 'fr-FR',
      region: 'CA',
      favoriteMovieGenreCount: 3,
      favoriteTVGenreCount: 2,
      favoriteShowCount: 4,
    });
    await analytics.trackTraktSyncComplete({ itemsSynced: 9 });
    await analytics.trackTraktSyncFailure({ category: 'locked_account' });
    await analytics.trackImdbImportComplete({
      processedActions: 18,
      processedEntities: 7,
    });
    await analytics.trackImdbImportFailure({ errorCode: 'PARSE_FAILED' });
    await analytics.trackAuthInteraction({ option: 'screen', action: 'dismiss' });
    await analytics.trackOnboardingStepView({ stepIndex: 7, stepId: 'notifications' });

    expect(mockLogEvent).toHaveBeenNthCalledWith(1, 'purchase_success', {
      currency: 'USD',
      plan: 'yearly',
      price: 12,
      product_id: 'showseek_yearly_sub',
    });
    expect(mockLogEvent).toHaveBeenNthCalledWith(2, 'purchase_failure', {
      code: 'unknown',
      plan: 'monthly',
      product_id: 'unknown',
      reason: 'network',
    });
    expect(mockLogEvent).toHaveBeenNthCalledWith(3, 'restore_success', {
      product_id: 'unknown',
      restored_premium: 0,
    });
    expect(mockLogEvent).toHaveBeenNthCalledWith(4, 'restore_failure', {
      code: 'TIMEOUT',
      reason: 'timeout',
    });
    expect(mockLogEvent).toHaveBeenNthCalledWith(5, 'onboarding_complete', {
      favorite_movie_genre_count: 3,
      favorite_show_count: 4,
      favorite_tv_genre_count: 2,
      language: 'fr-FR',
      region: 'CA',
    });
    expect(mockLogEvent).toHaveBeenNthCalledWith(6, 'trakt_sync_complete', {
      items_synced: 9,
    });
    expect(mockLogEvent).toHaveBeenNthCalledWith(7, 'trakt_sync_failure', {
      category: 'locked_account',
    });
    expect(mockLogEvent).toHaveBeenNthCalledWith(8, 'imdb_import_complete', {
      processed_actions: 18,
      processed_entities: 7,
    });
    expect(mockLogEvent).toHaveBeenNthCalledWith(9, 'imdb_import_failure', {
      error_code: 'PARSE_FAILED',
    });
    expect(mockLogEvent).toHaveBeenNthCalledWith(10, 'auth_option_interaction', {
      auth_option: 'screen',
      auth_action: 'dismiss',
    });
    expect(mockLogEvent).toHaveBeenNthCalledWith(11, 'onboarding_step_view', {
      step_index: 7,
      step_id: 'notifications',
    });
  });

  // Verifies events do not fire before Firebase analytics initialization succeeds and are safely ignored when init fails.
  it('waits for Firebase initialization before logging and skips events if init fails', async () => {
    const analytics = loadModule();
    const initController: { resolve: (() => void) | null } = {
      resolve: null,
    };
    mockSetAnalyticsCollectionEnabled.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          initController.resolve = () => resolve();
        })
    );

    const pendingTrackOne = analytics.trackSignOut();
    const pendingTrackTwo = analytics.trackSignOut();

    expect(mockSetAnalyticsCollectionEnabled).toHaveBeenCalledTimes(1);
    expect(mockLogEvent).not.toHaveBeenCalled();

    if (typeof initController.resolve === 'function') {
      initController.resolve();
    }
    await Promise.all([pendingTrackOne, pendingTrackTwo]);

    expect(mockLogEvent).toHaveBeenCalledTimes(2);
    expect(mockLogEvent).toHaveBeenNthCalledWith(1, 'sign_out', undefined);
    expect(mockLogEvent).toHaveBeenNthCalledWith(2, 'sign_out', undefined);

    jest.resetModules();
    mockLogEvent.mockClear();
    mockSetAnalyticsCollectionEnabled.mockRejectedValueOnce(new Error('init failed'));

    const failedAnalytics = loadModule();
    await failedAnalytics.trackSignOut();

    expect(mockLogEvent).not.toHaveBeenCalled();
  });

  // Verifies the paywall-step instrumentation emits the paywall_interaction
  // event with the paywall_action param for each supported action.
  it('tracks paywall interactions with the paywall_action param', async () => {
    const analytics = loadModule();

    await analytics.trackPaywallInteraction({ action: 'purchase_attempt' });
    await analytics.trackPaywallInteraction({ action: 'purchase_error' });
    await analytics.trackPaywallInteraction({ action: 'dismiss' });
    await analytics.trackPaywallInteraction({ action: 'purchase_cancel' });
    await analytics.trackPaywallInteraction({ action: 'purchase_success' });
    await analytics.trackPaywallInteraction({ action: 'purchase_not_completed' });

    expect(mockLogEvent).toHaveBeenCalledTimes(6);
    expect(mockLogEvent).toHaveBeenNthCalledWith(1, 'paywall_interaction', {
      paywall_action: 'purchase_attempt',
    });
    expect(mockLogEvent).toHaveBeenNthCalledWith(2, 'paywall_interaction', {
      paywall_action: 'purchase_error',
    });
    expect(mockLogEvent).toHaveBeenNthCalledWith(3, 'paywall_interaction', {
      paywall_action: 'dismiss',
    });
    expect(mockLogEvent).toHaveBeenNthCalledWith(4, 'paywall_interaction', {
      paywall_action: 'purchase_cancel',
    });
    expect(mockLogEvent).toHaveBeenNthCalledWith(5, 'paywall_interaction', {
      paywall_action: 'purchase_success',
    });
    expect(mockLogEvent).toHaveBeenNthCalledWith(6, 'paywall_interaction', {
      paywall_action: 'purchase_not_completed',
    });
  });

  it('tracks reverse trial milestones with the trial_action param', async () => {
    const analytics = loadModule();
    const actions = [
      'started',
      'ended_prompt_shown',
      'ended_prompt_upgrade',
      'ended_prompt_dismiss',
      'purchased_during_trial',
      'purchased_after_trial',
    ] as const;

    for (const action of actions) {
      await analytics.trackReverseTrial({ action });
    }

    expect(mockLogEvent).toHaveBeenCalledTimes(actions.length);
    actions.forEach((action, index) => {
      expect(mockLogEvent).toHaveBeenNthCalledWith(index + 1, 'reverse_trial', {
        trial_action: action,
      });
    });
  });

  // auth_error_code is attached only to error actions and is always a short
  // code string: free text falls back to 'unknown' so no user data leaks.
  it('sends auth_error_code only for auth error actions', async () => {
    const analytics = loadModule();

    await analytics.trackAuthInteraction({
      option: 'email',
      action: 'error',
      errorCode: 'auth/network-request-failed',
    });
    await analytics.trackAuthInteraction({ option: 'guest', action: 'error' });
    await analytics.trackAuthInteraction({
      option: 'google',
      action: 'error',
      errorCode: 'Sign in failed for user@example.com',
    });
    await analytics.trackAuthInteraction({
      option: 'google',
      action: 'tap',
      errorCode: 'auth/network-request-failed',
    });
    await analytics.trackAuthInteraction({
      option: 'google',
      action: 'dismiss',
      errorCode: 'auth/popup-closed-by-user',
    });

    expect(mockLogEvent.mock.calls).toEqual([
      [
        'auth_option_interaction',
        {
          auth_option: 'email',
          auth_action: 'error',
          auth_error_code: 'auth/network-request-failed',
        },
      ],
      [
        'auth_option_interaction',
        { auth_option: 'guest', auth_action: 'error', auth_error_code: 'unknown' },
      ],
      [
        'auth_option_interaction',
        { auth_option: 'google', auth_action: 'error', auth_error_code: 'unknown' },
      ],
      ['auth_option_interaction', { auth_option: 'google', auth_action: 'tap' }],
      ['auth_option_interaction', { auth_option: 'google', auth_action: 'dismiss' }],
    ]);
  });

  it('getAuthErrorCode reads only a short code field', () => {
    const analytics = loadModule();

    expect(analytics.getAuthErrorCode({ code: 'auth/too-many-requests' })).toBe(
      'auth/too-many-requests'
    );
    expect(analytics.getAuthErrorCode({ message: 'auth/too-many-requests' })).toBe('unknown');
    expect(analytics.getAuthErrorCode({ code: 'a b' })).toBe('unknown');
    expect(analytics.getAuthErrorCode({ code: 'x'.repeat(65) })).toBe('unknown');
    expect(analytics.getAuthErrorCode({ code: 42 })).toBe('unknown');
    expect(analytics.getAuthErrorCode(null)).toBe('unknown');
    expect(analytics.getAuthErrorCode(undefined)).toBe('unknown');
  });
});
