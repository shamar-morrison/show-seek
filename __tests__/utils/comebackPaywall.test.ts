import {
  COMEBACK_PAYWALL_DEFAULT_CONFIG,
  DAY_MS,
  EMPTY_COMEBACK_PAYWALL_RECORD,
  isComebackPaywallDue,
  isMainTabScreen,
  parseComebackPaywallConfig,
  parseComebackPaywallRecord,
  recordAppLeft,
  recordAppOpened,
  recordPaywallShown,
  type ComebackPaywallRecord,
} from '@/src/utils/comebackPaywall';

const NOW = Date.UTC(2027, 0, 10, 12);
const MINUTE_MS = 60 * 1000;
const ON = { ...COMEBACK_PAYWALL_DEFAULT_CONFIG, isEnabled: true };

/** Opens the app once every `everyDays` and returns the days a paywall was shown on. */
const paywallDays = (everyDays: number, untilDay: number): number[] => {
  let record: ComebackPaywallRecord = EMPTY_COMEBACK_PAYWALL_RECORD;
  const shownOn: number[] = [];
  for (let day = 0; day <= untilDay; day += everyDays) {
    const nowMs = NOW + day * DAY_MS;
    record = recordAppOpened(record, nowMs, true).record;
    if (isComebackPaywallDue(record, ON, nowMs)) {
      record = recordPaywallShown(record, nowMs);
      shownOn.push(day);
    } else {
      record = { ...record, owedAbsenceMs: 0 };
    }
  }
  return shownOn;
};

describe('how often a free user sees it', () => {
  it('never, when they open the app daily', () => {
    expect(paywallDays(1, 14)).toEqual([]);
  });

  it('every 4 days, when they open it every 2 (the gap of 3 skips one)', () => {
    expect(paywallDays(2, 12)).toEqual([2, 6, 10]);
  });

  it('every time, when they open it weekly', () => {
    expect(paywallDays(7, 21)).toEqual([7, 14, 21]);
  });
});

describe('recordAppOpened', () => {
  const leftAgo = (ms: number) => recordAppLeft(EMPTY_COMEBACK_PAYWALL_RECORD, NOW - ms);

  it('owes nothing on the first use of this device', () => {
    const { record, isNewVisit } = recordAppOpened(EMPTY_COMEBACK_PAYWALL_RECORD, NOW, true);
    expect(record).toEqual({ lastUsedAt: NOW, lastPaywallAt: null, owedAbsenceMs: 0 });
    expect(isNewVisit).toBe(true);
  });

  it('keeps an absence that could not be shown yet through later, shorter ones', () => {
    const held = recordAppOpened(leftAgo(4 * DAY_MS), NOW, true).record;
    const later = recordAppOpened(held, NOW + 60 * MINUTE_MS, true).record;
    expect(later.owedAbsenceMs).toBe(4 * DAY_MS);
  });

  it('treats a quick return from another app as the same visit, but not a restart', () => {
    expect(recordAppOpened(leftAgo(5 * MINUTE_MS), NOW, false).isNewVisit).toBe(false);
    expect(recordAppOpened(leftAgo(31 * MINUTE_MS), NOW, false).isNewVisit).toBe(true);
    expect(recordAppOpened(leftAgo(5 * MINUTE_MS), NOW, true).isNewVisit).toBe(true);
  });

  it('counts no time away when the clock was moved back', () => {
    expect(recordAppOpened(leftAgo(-9 * DAY_MS), NOW, true).record).toMatchObject({
      lastUsedAt: NOW,
      owedAbsenceMs: 0,
    });
  });
});

describe('isComebackPaywallDue', () => {
  const away = (days: number, lastPaywallDaysAgo: number | null = null) => ({
    lastUsedAt: NOW,
    lastPaywallAt: lastPaywallDaysAgo === null ? null : NOW - lastPaywallDaysAgo * DAY_MS,
    owedAbsenceMs: days * DAY_MS,
  });

  it('starts at exactly the days away and the days between', () => {
    expect(isComebackPaywallDue(away(1.99), ON, NOW)).toBe(false);
    expect(isComebackPaywallDue(away(2), ON, NOW)).toBe(true);
    expect(isComebackPaywallDue(away(2, 2.99), ON, NOW)).toBe(false);
    expect(isComebackPaywallDue(away(2, 3), ON, NOW)).toBe(true);
  });

  it('is never due while switched off', () => {
    expect(isComebackPaywallDue(away(30), COMEBACK_PAYWALL_DEFAULT_CONFIG, NOW)).toBe(false);
  });

  it('is not blocked for months by a paywall dated in the future', () => {
    expect(isComebackPaywallDue(away(2, -200), ON, NOW)).toBe(true);
  });
});

describe('parseComebackPaywallConfig', () => {
  it('is off without a document, and unless enabled is exactly true', () => {
    expect(parseComebackPaywallConfig(undefined).isEnabled).toBe(false);
    expect(parseComebackPaywallConfig({ awayDays: 2 }).isEnabled).toBe(false);
    expect(parseComebackPaywallConfig({ enabled: 'true' }).isEnabled).toBe(false);
  });

  it('reads the day counts, and ignores ones that would show it on every visit', () => {
    expect(parseComebackPaywallConfig({ enabled: true, awayDays: 5, minDaysBetween: 7 })).toEqual({
      isEnabled: true,
      awayDays: 5,
      minDaysBetween: 7,
    });
    expect(parseComebackPaywallConfig({ enabled: true, awayDays: 0, minDaysBetween: '1' })).toEqual(
      ON
    );
  });
});

it('starts over from an unreadable device record', () => {
  expect(parseComebackPaywallRecord('{broken')).toEqual(EMPTY_COMEBACK_PAYWALL_RECORD);
  expect(parseComebackPaywallRecord('null')).toEqual(EMPTY_COMEBACK_PAYWALL_RECORD);
  expect(parseComebackPaywallRecord('{"lastUsedAt":"x","owedAbsenceMs":-5}')).toEqual(
    EMPTY_COMEBACK_PAYWALL_RECORD
  );
});

it('tells a main tab from a screen opened by a link or reminder', () => {
  expect(isMainTabScreen(['(tabs)', 'home'])).toBe(true);
  expect(isMainTabScreen(['(tabs)', 'library', 'index'])).toBe(true);
  expect(isMainTabScreen(['(tabs)', 'home', 'tv', '[id]'])).toBe(false);
  expect(isMainTabScreen(['(tabs)', 'home', 'calendar'])).toBe(false);
  expect(isMainTabScreen(['(tabs)'])).toBe(false);
  expect(isMainTabScreen(['premium'])).toBe(false);
});
