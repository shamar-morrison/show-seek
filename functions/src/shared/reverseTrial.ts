/**
 * Reverse trial: a new account gets full Premium for its first 7 days, then drops to the
 * free tier unless it subscribes.
 *
 * Shared by the app and Cloud Functions so both decide the same way. Nothing about the trial
 * is stored per user: it is worked out from the user document's `createdAt` (which the
 * Firestore rules pin to the server's clock on create and never let change) and the
 * public switch document `config/reverseTrial`.
 *
 * The switch holds two Firestore timestamps, edited in the Firebase console:
 *   enabledFrom  — when the reverse trial was switched on (absent/null = never on).
 *   disabledFrom — when it was switched off again (absent/null = still on).
 * An account gets the trial when its user document was created inside that window, so
 * switching off later never takes Premium away from a trial already running.
 * While the switch is off, new sign-ups get the personalized onboarding with the hard
 * paywall and the Google Play monthly free trial, exactly as before the reverse trial.
 */

export const REVERSE_TRIAL_DAYS = 7;
export const REVERSE_TRIAL_DAY_MS = 24 * 60 * 60 * 1000;
export const REVERSE_TRIAL_DURATION_MS = REVERSE_TRIAL_DAYS * REVERSE_TRIAL_DAY_MS;

/** Public-read switch document (see the file comment). */
export const REVERSE_TRIAL_CONFIG_PATH = ['config', 'reverseTrial'] as const;

/**
 * How far in the future `createdAt` may be and still count. The rules pin it to the server
 * clock, so this only absorbs a device clock that runs behind; a date further ahead can
 * only come from a document written before that rule existed.
 */
export const REVERSE_TRIAL_CLOCK_SKEW_MS = REVERSE_TRIAL_DAY_MS;

export interface ReverseTrialConfig {
  /** Epoch ms the reverse trial was switched on, or null when it never was. */
  enabledFrom: number | null;
  /** Epoch ms it was switched off again, or null while it is on. */
  disabledFrom: number | null;
}

/** Used when the switch can't be read and nothing is remembered: behave as before (off). */
export const REVERSE_TRIAL_DEFAULT_CONFIG: ReverseTrialConfig = {
  enabledFrom: null,
  disabledFrom: null,
};

export interface ReverseTrialState {
  /** The account was created while the reverse trial was switched on. */
  isEligible: boolean;
  /** Eligible and still inside its 7 days. */
  isActive: boolean;
  /** Eligible and its 7 days are over. */
  hasEnded: boolean;
  /** Epoch ms the trial started (account creation), or null when not eligible. */
  startedAt: number | null;
  /** Epoch ms the trial ends, or null when not eligible. */
  endsAt: number | null;
  /** Time left while active, else 0. */
  msLeft: number;
  /** Whole days left, rounded up (7 at sign-up, 1 on the last day), 0 when not active. */
  daysLeft: number;
}

export const REVERSE_TRIAL_NOT_ELIGIBLE: ReverseTrialState = {
  isEligible: false,
  isActive: false,
  hasEnded: false,
  startedAt: null,
  endsAt: null,
  msLeft: 0,
  daysLeft: 0,
};

/**
 * Epoch ms from a Firestore Timestamp (client or Admin SDK), a `{ seconds, nanoseconds }`
 * object (as plain JSON or a serialized cache), a Date or a number. Null for anything else.
 */
export function toEpochMillis(value: unknown): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof value === 'object') {
    const candidate = value as {
      toMillis?: unknown;
      seconds?: unknown;
      nanoseconds?: unknown;
      _seconds?: unknown;
      _nanoseconds?: unknown;
    };
    if (typeof candidate.toMillis === 'function') {
      const ms = (candidate.toMillis as () => unknown).call(value);
      return typeof ms === 'number' && Number.isFinite(ms) ? ms : null;
    }
    const seconds =
      typeof candidate.seconds === 'number' ? candidate.seconds : candidate._seconds;
    const nanoseconds =
      typeof candidate.nanoseconds === 'number' ? candidate.nanoseconds : candidate._nanoseconds;
    if (typeof seconds === 'number' && Number.isFinite(seconds)) {
      const nanos = typeof nanoseconds === 'number' && Number.isFinite(nanoseconds) ? nanoseconds : 0;
      return seconds * 1000 + Math.floor(nanos / 1e6);
    }
  }
  return null;
}

/** The switch from the `config/reverseTrial` document's data (missing document = off). */
export function parseReverseTrialConfig(data: unknown): ReverseTrialConfig {
  if (!data || typeof data !== 'object') {
    return REVERSE_TRIAL_DEFAULT_CONFIG;
  }
  const record = data as Record<string, unknown>;
  return {
    enabledFrom: toEpochMillis(record.enabledFrom),
    disabledFrom: toEpochMillis(record.disabledFrom),
  };
}

/** Whether a given moment falls inside the switch's on-window. */
export function isReverseTrialWindowOpenAt(config: ReverseTrialConfig, atMs: number): boolean {
  if (config.enabledFrom === null || atMs < config.enabledFrom) {
    return false;
  }
  return config.disabledFrom === null || atMs < config.disabledFrom;
}

/**
 * Whether the reverse trial is switched on right now: new sign-ups skip the onboarding and
 * paywall, and the Google Play monthly free trial is hidden.
 */
export function isReverseTrialSwitchedOn(config: ReverseTrialConfig, nowMs: number): boolean {
  return isReverseTrialWindowOpenAt(config, nowMs);
}

/** The reverse trial for an account, from its user document's `createdAt`. */
export function getReverseTrialState(params: {
  createdAt: unknown;
  config: ReverseTrialConfig;
  nowMs: number;
}): ReverseTrialState {
  const { config, nowMs } = params;
  const createdAtMs = toEpochMillis(params.createdAt);

  if (
    createdAtMs === null ||
    createdAtMs > nowMs + REVERSE_TRIAL_CLOCK_SKEW_MS ||
    !isReverseTrialWindowOpenAt(config, createdAtMs)
  ) {
    return REVERSE_TRIAL_NOT_ELIGIBLE;
  }

  const endsAt = createdAtMs + REVERSE_TRIAL_DURATION_MS;
  const msLeft = Math.max(0, endsAt - nowMs);
  const isActive = msLeft > 0;

  return {
    isEligible: true,
    isActive,
    hasEnded: !isActive,
    startedAt: createdAtMs,
    endsAt,
    // A clock running behind can make more than 7 days appear left; never show more than 7.
    msLeft: Math.min(msLeft, REVERSE_TRIAL_DURATION_MS),
    daysLeft: isActive
      ? Math.min(REVERSE_TRIAL_DAYS, Math.ceil(msLeft / REVERSE_TRIAL_DAY_MS))
      : 0,
  };
}

/** A paid subscription, from the user document's `premium` map (written by the webhooks). */
export function hasPaidPremium(userData: unknown): boolean {
  if (!userData || typeof userData !== 'object') {
    return false;
  }
  const premium = (userData as { premium?: unknown }).premium;
  return (
    !!premium &&
    typeof premium === 'object' &&
    (premium as { isPremium?: unknown }).isPremium === true
  );
}

/** Premium features are unlocked: a paid subscription or an active reverse trial. */
export function hasPremiumAccess(params: {
  userData: unknown;
  config: ReverseTrialConfig;
  nowMs: number;
}): boolean {
  if (hasPaidPremium(params.userData)) {
    return true;
  }
  const createdAt =
    params.userData && typeof params.userData === 'object'
      ? (params.userData as { createdAt?: unknown }).createdAt
      : undefined;
  return getReverseTrialState({ createdAt, config: params.config, nowMs: params.nowMs }).isActive;
}
