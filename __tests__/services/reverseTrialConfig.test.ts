import AsyncStorage from '@react-native-async-storage/async-storage';
import { getDoc } from 'firebase/firestore';

import { REVERSE_TRIAL_DEFAULT_CONFIG } from '@/functions/src/shared/reverseTrial';
import {
  __resetReverseTrialConfigForTests,
  fetchReverseTrialConfig,
  readLastReverseTrialConfig,
} from '@/src/services/reverseTrialConfig';

const LAUNCH = Date.UTC(2027, 0, 10, 12, 0, 0);

const configDoc = (data: Record<string, unknown> | null) => ({
  exists: () => data !== null,
  data: () => data ?? undefined,
});

describe('reverse trial switch', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    __resetReverseTrialConfigForTests();
    (AsyncStorage.getItem as jest.Mock).mockResolvedValue(null);
    (AsyncStorage.setItem as jest.Mock).mockResolvedValue(undefined);
    jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('reads the switch and remembers it', async () => {
    (getDoc as jest.Mock).mockResolvedValueOnce(
      configDoc({ enabledFrom: { toMillis: () => LAUNCH }, disabledFrom: null })
    );

    await expect(fetchReverseTrialConfig()).resolves.toEqual({
      enabledFrom: LAUNCH,
      disabledFrom: null,
    });
    expect(AsyncStorage.setItem).toHaveBeenCalledWith(
      'reverseTrial:lastConfig',
      JSON.stringify({ enabledFrom: LAUNCH, disabledFrom: null })
    );
  });

  it('treats a missing document as switched off', async () => {
    (getDoc as jest.Mock).mockResolvedValueOnce(configDoc(null));
    await expect(fetchReverseTrialConfig()).resolves.toEqual(REVERSE_TRIAL_DEFAULT_CONFIG);
  });

  it('falls back to the last switch seen when offline', async () => {
    (getDoc as jest.Mock).mockRejectedValueOnce(new Error('offline'));
    (AsyncStorage.getItem as jest.Mock).mockResolvedValueOnce(
      JSON.stringify({ enabledFrom: LAUNCH, disabledFrom: null })
    );

    await expect(fetchReverseTrialConfig()).resolves.toEqual({
      enabledFrom: LAUNCH,
      disabledFrom: null,
    });
  });

  it('is switched off when offline and nothing was ever seen', async () => {
    (getDoc as jest.Mock).mockRejectedValueOnce(new Error('offline'));
    await expect(fetchReverseTrialConfig()).resolves.toEqual(REVERSE_TRIAL_DEFAULT_CONFIG);
  });

  it('ignores a corrupt remembered value', async () => {
    (AsyncStorage.getItem as jest.Mock).mockResolvedValueOnce('{not json');
    await expect(readLastReverseTrialConfig()).resolves.toBeNull();
  });

  it('reads Firestore once per launch and shares a read in flight', async () => {
    (getDoc as jest.Mock).mockResolvedValue(
      configDoc({ enabledFrom: { toMillis: () => LAUNCH } })
    );

    const [first, second] = await Promise.all([fetchReverseTrialConfig(), fetchReverseTrialConfig()]);
    const third = await fetchReverseTrialConfig();

    expect(first).toEqual(second);
    expect(third).toEqual(first);
    expect(getDoc).toHaveBeenCalledTimes(1);

    await fetchReverseTrialConfig({ force: true });
    expect(getDoc).toHaveBeenCalledTimes(2);
  });
});
