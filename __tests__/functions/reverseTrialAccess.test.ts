import {
  REVERSE_TRIAL_IMPORT_GRACE_MS,
  __resetReverseTrialAccessCacheForTests,
  loadReverseTrialConfig,
  userHasPremiumAccess,
} from '../../functions/src/reverseTrialAccess';

const DAY = 24 * 60 * 60 * 1000;
const LAUNCH = Date.UTC(2027, 0, 10, 12, 0, 0);

const timestamp = (ms: number) => ({ toMillis: () => ms });

const createDb = (configData: Record<string, unknown> | null | Error) => {
  const get = jest.fn(async () => {
    if (configData instanceof Error) {
      throw configData;
    }
    return { exists: configData !== null, data: () => configData ?? undefined };
  });
  const doc = jest.fn(() => ({ get }));
  const collection = jest.fn(() => ({ doc }));
  return { db: { collection } as unknown as FirebaseFirestore.Firestore, collection, doc, get };
};

describe('reverse trial access (server)', () => {
  beforeEach(() => {
    __resetReverseTrialAccessCacheForTests();
    jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('lets paid users in without reading the switch', async () => {
    const { db, get } = createDb({ enabledFrom: timestamp(LAUNCH) });
    await expect(
      userHasPremiumAccess(db, { premium: { isPremium: true } }, { nowMs: LAUNCH })
    ).resolves.toBe(true);
    expect(get).not.toHaveBeenCalled();
  });

  it('keeps documents without createdAt locked without reading the switch', async () => {
    const { db, get } = createDb({ enabledFrom: timestamp(LAUNCH) });
    await expect(userHasPremiumAccess(db, { premium: {} }, { nowMs: LAUNCH })).resolves.toBe(false);
    await expect(userHasPremiumAccess(db, undefined, { nowMs: LAUNCH })).resolves.toBe(false);
    expect(get).not.toHaveBeenCalled();
  });

  it('reads config/reverseTrial', async () => {
    const { db, collection, doc } = createDb({ enabledFrom: timestamp(LAUNCH) });
    await loadReverseTrialConfig(db, LAUNCH);
    expect(collection).toHaveBeenCalledWith('config');
    expect(doc).toHaveBeenCalledWith('reverseTrial');
  });

  it('unlocks during the trial and locks after it', async () => {
    const { db } = createDb({ enabledFrom: timestamp(LAUNCH) });
    const userData = { createdAt: timestamp(LAUNCH + DAY) };

    await expect(userHasPremiumAccess(db, userData, { nowMs: LAUNCH + 3 * DAY })).resolves.toBe(true);
    await expect(userHasPremiumAccess(db, userData, { nowMs: LAUNCH + 9 * DAY })).resolves.toBe(false);
  });

  it('keeps older accounts locked', async () => {
    const { db } = createDb({ enabledFrom: timestamp(LAUNCH) });
    await expect(
      userHasPremiumAccess(db, { createdAt: timestamp(LAUNCH - DAY) }, { nowMs: LAUNCH })
    ).resolves.toBe(false);
  });

  it('gives a just-ended trial the grace period when asked', async () => {
    const { db } = createDb({ enabledFrom: timestamp(LAUNCH) });
    const userData = { createdAt: timestamp(LAUNCH) };
    const endsAt = LAUNCH + 7 * DAY;

    await expect(
      userHasPremiumAccess(db, userData, { nowMs: endsAt + 10 * 60 * 1000 })
    ).resolves.toBe(false);
    await expect(
      userHasPremiumAccess(db, userData, {
        graceMs: REVERSE_TRIAL_IMPORT_GRACE_MS,
        nowMs: endsAt + 10 * 60 * 1000,
      })
    ).resolves.toBe(true);
    await expect(
      userHasPremiumAccess(db, userData, {
        graceMs: REVERSE_TRIAL_IMPORT_GRACE_MS,
        nowMs: endsAt + REVERSE_TRIAL_IMPORT_GRACE_MS,
      })
    ).resolves.toBe(false);
  });

  it('never gives the grace period to accounts that had no trial', async () => {
    const { db } = createDb({ enabledFrom: timestamp(LAUNCH) });
    await expect(
      userHasPremiumAccess(db, { createdAt: timestamp(LAUNCH - DAY) }, {
        graceMs: REVERSE_TRIAL_IMPORT_GRACE_MS,
        nowMs: LAUNCH,
      })
    ).resolves.toBe(false);
  });

  it('treats a missing switch document as off', async () => {
    const { db } = createDb(null);
    await expect(
      userHasPremiumAccess(db, { createdAt: timestamp(LAUNCH) }, { nowMs: LAUNCH })
    ).resolves.toBe(false);
  });

  it('is off when the switch cannot be read and was never seen', async () => {
    const { db } = createDb(new Error('unavailable'));
    await expect(
      userHasPremiumAccess(db, { createdAt: timestamp(LAUNCH) }, { nowMs: LAUNCH })
    ).resolves.toBe(false);
  });

  it('reuses the switch for a minute, then reads it again', async () => {
    const { db, get } = createDb({ enabledFrom: timestamp(LAUNCH) });
    await loadReverseTrialConfig(db, LAUNCH);
    await loadReverseTrialConfig(db, LAUNCH + 30 * 1000);
    expect(get).toHaveBeenCalledTimes(1);
    await loadReverseTrialConfig(db, LAUNCH + 61 * 1000);
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('falls back to the last switch seen, closed when it was read, when a later read fails', async () => {
    const readAt = LAUNCH + DAY;
    const working = createDb({ enabledFrom: timestamp(LAUNCH) });
    await loadReverseTrialConfig(working.db, readAt);

    const failing = createDb(new Error('unavailable'));
    await expect(loadReverseTrialConfig(failing.db, readAt + 2 * 60 * 1000)).resolves.toEqual({
      enabledFrom: LAUNCH,
      disabledFrom: readAt,
    });
  });

  it('keeps running trials but starts no new ones while reads fail', async () => {
    const readAt = LAUNCH + DAY;
    const working = createDb({ enabledFrom: timestamp(LAUNCH) });
    await loadReverseTrialConfig(working.db, readAt);

    // The switch may have been turned off since; reads now fail.
    const failing = createDb(new Error('unavailable'));
    const later = readAt + 2 * 60 * 1000;
    await expect(
      userHasPremiumAccess(failing.db, { createdAt: timestamp(LAUNCH + 1000) }, { nowMs: later })
    ).resolves.toBe(true);
    await expect(
      userHasPremiumAccess(failing.db, { createdAt: timestamp(readAt + 1000) }, { nowMs: later })
    ).resolves.toBe(false);
  });

  it('keeps an earlier switch-off time when falling back', async () => {
    const readAt = LAUNCH + 5 * DAY;
    const working = createDb({
      enabledFrom: timestamp(LAUNCH),
      disabledFrom: timestamp(LAUNCH + DAY),
    });
    await loadReverseTrialConfig(working.db, readAt);

    const failing = createDb(new Error('unavailable'));
    await expect(loadReverseTrialConfig(failing.db, readAt + 2 * 60 * 1000)).resolves.toEqual({
      enabledFrom: LAUNCH,
      disabledFrom: LAUNCH + DAY,
    });
  });
});
