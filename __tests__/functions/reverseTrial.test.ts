import {
  REVERSE_TRIAL_DAY_MS,
  REVERSE_TRIAL_DEFAULT_CONFIG,
  REVERSE_TRIAL_DURATION_MS,
  getReverseTrialState,
  hasPaidPremium,
  hasPremiumAccess,
  isReverseTrialSwitchedOn,
  parseReverseTrialConfig,
  toEpochMillis,
  type ReverseTrialConfig,
} from '../../functions/src/shared/reverseTrial';

const DAY = REVERSE_TRIAL_DAY_MS;
const HOUR = 60 * 60 * 1000;
const LAUNCH = Date.UTC(2027, 0, 10, 12, 0, 0);
const ON: ReverseTrialConfig = { enabledFrom: LAUNCH, disabledFrom: null };

const timestampLike = (ms: number) => ({ toMillis: () => ms });

describe('toEpochMillis', () => {
  it('reads Firestore timestamps, seconds objects, dates and numbers', () => {
    expect(toEpochMillis(timestampLike(1234))).toBe(1234);
    expect(toEpochMillis({ seconds: 10, nanoseconds: 5_000_000 })).toBe(10_005);
    expect(toEpochMillis({ _seconds: 10, _nanoseconds: 0 })).toBe(10_000);
    expect(toEpochMillis(new Date(5000))).toBe(5000);
    expect(toEpochMillis(42)).toBe(42);
  });

  it('returns null for anything it cannot read', () => {
    expect(toEpochMillis(null)).toBeNull();
    expect(toEpochMillis(undefined)).toBeNull();
    expect(toEpochMillis('2027-01-10')).toBeNull();
    expect(toEpochMillis(Number.NaN)).toBeNull();
    expect(toEpochMillis(new Date('not a date'))).toBeNull();
    expect(toEpochMillis({})).toBeNull();
    expect(toEpochMillis({ toMillis: () => 'x' })).toBeNull();
  });
});

describe('parseReverseTrialConfig', () => {
  it('treats a missing or malformed document as switched off', () => {
    expect(parseReverseTrialConfig(undefined)).toEqual(REVERSE_TRIAL_DEFAULT_CONFIG);
    expect(parseReverseTrialConfig(null)).toEqual(REVERSE_TRIAL_DEFAULT_CONFIG);
    expect(parseReverseTrialConfig('on')).toEqual(REVERSE_TRIAL_DEFAULT_CONFIG);
    expect(parseReverseTrialConfig({ enabledFrom: true })).toEqual(REVERSE_TRIAL_DEFAULT_CONFIG);
  });

  it('reads both timestamps', () => {
    expect(
      parseReverseTrialConfig({
        enabledFrom: timestampLike(LAUNCH),
        disabledFrom: timestampLike(LAUNCH + DAY),
      })
    ).toEqual({ enabledFrom: LAUNCH, disabledFrom: LAUNCH + DAY });
  });
});

describe('isReverseTrialSwitchedOn', () => {
  it('is off when never enabled', () => {
    expect(isReverseTrialSwitchedOn(REVERSE_TRIAL_DEFAULT_CONFIG, LAUNCH)).toBe(false);
  });

  it('is on from enabledFrom until disabledFrom', () => {
    const config = { enabledFrom: LAUNCH, disabledFrom: LAUNCH + 10 * DAY };
    expect(isReverseTrialSwitchedOn(config, LAUNCH - 1)).toBe(false);
    expect(isReverseTrialSwitchedOn(config, LAUNCH)).toBe(true);
    expect(isReverseTrialSwitchedOn(config, LAUNCH + 10 * DAY - 1)).toBe(true);
    expect(isReverseTrialSwitchedOn(config, LAUNCH + 10 * DAY)).toBe(false);
  });

  it('is off when switched off before it was switched on', () => {
    expect(isReverseTrialSwitchedOn({ enabledFrom: LAUNCH, disabledFrom: LAUNCH }, LAUNCH)).toBe(
      false
    );
  });
});

describe('getReverseTrialState', () => {
  it('gives a new account 7 days', () => {
    const state = getReverseTrialState({
      createdAt: timestampLike(LAUNCH + HOUR),
      config: ON,
      nowMs: LAUNCH + HOUR,
    });
    expect(state).toEqual({
      isEligible: true,
      isActive: true,
      hasEnded: false,
      startedAt: LAUNCH + HOUR,
      endsAt: LAUNCH + HOUR + REVERSE_TRIAL_DURATION_MS,
      msLeft: REVERSE_TRIAL_DURATION_MS,
      daysLeft: 7,
    });
  });

  it('counts days left rounded up, down to 1 on the last day', () => {
    const createdAt = LAUNCH;
    const at = (nowMs: number) => getReverseTrialState({ createdAt, config: ON, nowMs });
    expect(at(createdAt + 1).daysLeft).toBe(7);
    expect(at(createdAt + DAY).daysLeft).toBe(6);
    expect(at(createdAt + DAY + 1).daysLeft).toBe(6);
    expect(at(createdAt + 6 * DAY).daysLeft).toBe(1);
    expect(at(createdAt + 7 * DAY - 1).daysLeft).toBe(1);
    expect(at(createdAt + 7 * DAY - 1).isActive).toBe(true);
  });

  it('ends exactly 7 days after the account was created', () => {
    const state = getReverseTrialState({
      createdAt: LAUNCH,
      config: ON,
      nowMs: LAUNCH + REVERSE_TRIAL_DURATION_MS,
    });
    expect(state.isEligible).toBe(true);
    expect(state.isActive).toBe(false);
    expect(state.hasEnded).toBe(true);
    expect(state.msLeft).toBe(0);
    expect(state.daysLeft).toBe(0);
  });

  it('excludes accounts created before the switch was turned on', () => {
    const state = getReverseTrialState({ createdAt: LAUNCH - 1, config: ON, nowMs: LAUNCH });
    expect(state.isEligible).toBe(false);
    expect(state.isActive).toBe(false);
    expect(state.endsAt).toBeNull();
  });

  it('includes an account created at the exact moment it was switched on', () => {
    expect(getReverseTrialState({ createdAt: LAUNCH, config: ON, nowMs: LAUNCH }).isActive).toBe(
      true
    );
  });

  it('keeps a running trial going after the switch is turned off', () => {
    const config = { enabledFrom: LAUNCH, disabledFrom: LAUNCH + 2 * DAY };
    const state = getReverseTrialState({
      createdAt: LAUNCH + DAY,
      config,
      nowMs: LAUNCH + 5 * DAY,
    });
    expect(state.isActive).toBe(true);
    expect(state.daysLeft).toBe(3);
  });

  it('excludes accounts created after the switch was turned off', () => {
    const config = { enabledFrom: LAUNCH, disabledFrom: LAUNCH + 2 * DAY };
    expect(
      getReverseTrialState({ createdAt: LAUNCH + 2 * DAY, config, nowMs: LAUNCH + 2 * DAY })
        .isEligible
    ).toBe(false);
  });

  it('excludes everyone while the switch has never been on', () => {
    expect(
      getReverseTrialState({
        createdAt: LAUNCH,
        config: REVERSE_TRIAL_DEFAULT_CONFIG,
        nowMs: LAUNCH,
      }).isEligible
    ).toBe(false);
  });

  it('excludes a missing or unreadable createdAt', () => {
    expect(getReverseTrialState({ createdAt: undefined, config: ON, nowMs: LAUNCH }).isEligible).toBe(
      false
    );
    expect(getReverseTrialState({ createdAt: 'yesterday', config: ON, nowMs: LAUNCH }).isEligible).toBe(
      false
    );
  });

  it('tolerates a device clock running behind but never shows more than 7 days', () => {
    // The server stamped createdAt 2 hours "ahead" of the device's clock.
    const state = getReverseTrialState({
      createdAt: LAUNCH + 2 * HOUR,
      config: ON,
      nowMs: LAUNCH,
    });
    expect(state.isActive).toBe(true);
    expect(state.daysLeft).toBe(7);
    expect(state.msLeft).toBe(REVERSE_TRIAL_DURATION_MS);
  });

  it('rejects a createdAt far in the future', () => {
    expect(
      getReverseTrialState({ createdAt: LAUNCH + 400 * DAY, config: ON, nowMs: LAUNCH }).isEligible
    ).toBe(false);
  });
});

describe('hasPaidPremium / hasPremiumAccess', () => {
  it('reads the paid flag the webhooks write', () => {
    expect(hasPaidPremium({ premium: { isPremium: true } })).toBe(true);
    expect(hasPaidPremium({ premium: { isPremium: false } })).toBe(false);
    expect(hasPaidPremium({ premium: { isPremium: 'true' } })).toBe(false);
    expect(hasPaidPremium({})).toBe(false);
    expect(hasPaidPremium(undefined)).toBe(false);
  });

  it('unlocks for paid users whether or not they have a trial', () => {
    expect(
      hasPremiumAccess({
        userData: { premium: { isPremium: true }, createdAt: LAUNCH - DAY },
        config: ON,
        nowMs: LAUNCH,
      })
    ).toBe(true);
  });

  it('unlocks during the trial and locks again after it', () => {
    const userData = { createdAt: timestampLike(LAUNCH) };
    expect(hasPremiumAccess({ userData, config: ON, nowMs: LAUNCH + 3 * DAY })).toBe(true);
    expect(hasPremiumAccess({ userData, config: ON, nowMs: LAUNCH + 8 * DAY })).toBe(false);
  });

  it('stays locked for older free accounts and missing documents', () => {
    expect(
      hasPremiumAccess({ userData: { createdAt: LAUNCH - DAY }, config: ON, nowMs: LAUNCH })
    ).toBe(false);
    expect(hasPremiumAccess({ userData: undefined, config: ON, nowMs: LAUNCH })).toBe(false);
  });
});
