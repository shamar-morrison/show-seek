/**
 * Comeback paywall: a free user who opens the app after some days away sees the Premium
 * screen, at most once every few days. The rules only; see docs/comeback-paywall.md.
 */

export const DAY_MS = 24 * 60 * 60 * 1000;

/** Coming back sooner than this is still the same visit (another app, a permission dialog). */
export const NEW_VISIT_AFTER_MS = 30 * 60 * 1000;

/** The shortest absence the settings can ask for. Anything less needs no Firestore read. */
export const MIN_ABSENCE_MS = DAY_MS;

export interface ComebackPaywallConfig {
  isEnabled: boolean;
  /** Days without opening the app before the paywall is due. */
  awayDays: number;
  /** Days that must pass since the last paywall. Only matters when longer than `awayDays`. */
  minDaysBetween: number;
}

/** A missing settings document is switched off; these are the day counts it falls back to. */
export const COMEBACK_PAYWALL_DEFAULT_CONFIG: ComebackPaywallConfig = {
  isEnabled: false,
  awayDays: 2,
  minDaysBetween: 3,
};

/** What this device remembers for one account. */
export interface ComebackPaywallRecord {
  lastUsedAt: number | null;
  /** The last time any paywall was on screen, including one the user opened. */
  lastPaywallAt: number | null;
  /** The absence a paywall is still owed for: held until a visit can show it. 0 = none. */
  owedAbsenceMs: number;
}

/** Where it is kept on the device (cleared on account deletion). */
export const comebackPaywallKey = (userId: string) => `comebackPaywall_${userId}`;

export const EMPTY_COMEBACK_PAYWALL_RECORD: ComebackPaywallRecord = {
  lastUsedAt: null,
  lastPaywallAt: null,
  owedAbsenceMs: 0,
};

const parseDays = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 1 ? value : fallback;

/** The settings from the `config/comebackPaywall` document's data (missing document = off). */
export function parseComebackPaywallConfig(data: unknown): ComebackPaywallConfig {
  if (!data || typeof data !== 'object') {
    return COMEBACK_PAYWALL_DEFAULT_CONFIG;
  }
  const record = data as Record<string, unknown>;
  return {
    isEnabled: record.enabled === true,
    awayDays: parseDays(record.awayDays, COMEBACK_PAYWALL_DEFAULT_CONFIG.awayDays),
    minDaysBetween: parseDays(
      record.minDaysBetween,
      COMEBACK_PAYWALL_DEFAULT_CONFIG.minDaysBetween
    ),
  };
}

const parseTime = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

export function parseComebackPaywallRecord(stored: string | null): ComebackPaywallRecord {
  if (!stored) {
    return EMPTY_COMEBACK_PAYWALL_RECORD;
  }
  try {
    const parsed = JSON.parse(stored) as Record<string, unknown> | null;
    return {
      lastUsedAt: parseTime(parsed?.lastUsedAt),
      lastPaywallAt: parseTime(parsed?.lastPaywallAt),
      owedAbsenceMs: Math.max(0, parseTime(parsed?.owedAbsenceMs) ?? 0),
    };
  } catch {
    return EMPTY_COMEBACK_PAYWALL_RECORD;
  }
}

/** The app came to the front. `isLaunch`: it was started, not brought back from the background. */
export function recordAppOpened(
  record: ComebackPaywallRecord,
  nowMs: number,
  isLaunch: boolean
): { record: ComebackPaywallRecord; isNewVisit: boolean } {
  // A first use here, or a clock that was moved back, counts as no time away.
  const absenceMs = record.lastUsedAt === null ? 0 : Math.max(0, nowMs - record.lastUsedAt);
  const owedMs = Math.max(record.owedAbsenceMs, absenceMs);
  return {
    record: {
      ...record,
      lastUsedAt: nowMs,
      owedAbsenceMs: owedMs >= MIN_ABSENCE_MS ? owedMs : 0,
    },
    isNewVisit: isLaunch || absenceMs >= NEW_VISIT_AFTER_MS,
  };
}

export function recordAppLeft(record: ComebackPaywallRecord, nowMs: number): ComebackPaywallRecord {
  return { ...record, lastUsedAt: nowMs };
}

export function recordPaywallShown(
  record: ComebackPaywallRecord,
  nowMs: number
): ComebackPaywallRecord {
  return { ...record, lastPaywallAt: nowMs, owedAbsenceMs: 0 };
}

/** Whether a free user's absence earns a paywall now. */
export function isComebackPaywallDue(
  record: ComebackPaywallRecord,
  config: ComebackPaywallConfig,
  nowMs: number
): boolean {
  if (!config.isEnabled || record.owedAbsenceMs < config.awayDays * DAY_MS) {
    return false;
  }
  if (record.lastPaywallAt === null) {
    return true;
  }
  const sinceLastMs = nowMs - record.lastPaywallAt;
  // Negative: the clock was moved back since, so that time says nothing.
  return sinceLastMs < 0 || sinceLastMs >= config.minDaysBetween * DAY_MS;
}

/** A tab's first screen, as opposed to one opened from a link, a reminder or a tap. */
export function isMainTabScreen(segments: readonly string[]): boolean {
  return (
    segments[0] === '(tabs)' &&
    (segments.length === 2 || (segments.length === 3 && segments[2] === 'index'))
  );
}
