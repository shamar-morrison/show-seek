import AsyncStorage from '@react-native-async-storage/async-storage';
import { doc, getDoc } from 'firebase/firestore';

import {
  __resetComebackPaywallForTests,
  decideComebackPaywall,
  dropOwedPaywall,
  noteAppLeft,
  noteAppOpened,
  notePaywallShown,
} from '@/src/services/comebackPaywallService';
import { DAY_MS } from '@/src/utils/comebackPaywall';

const NOW = Date.UTC(2027, 0, 10, 12);
const KEY = 'comebackPaywall_user-1';

let storage: Record<string, string>;
let docs: Record<string, { data?: Record<string, unknown>; fromCache?: boolean } | Error>;

const saved = () => JSON.parse(storage[KEY]);
const FREE = { hasTrialEnded: false };

beforeEach(() => {
  jest.useFakeTimers({ now: NOW });
  __resetComebackPaywallForTests();
  jest.spyOn(console, 'warn').mockImplementation(() => {});

  storage = {
    [KEY]: JSON.stringify({ lastUsedAt: NOW - 3 * DAY_MS, lastPaywallAt: null, owedAbsenceMs: 0 }),
  };
  (AsyncStorage.getItem as jest.Mock).mockImplementation(async (key: string) => storage[key] ?? null);
  (AsyncStorage.setItem as jest.Mock).mockImplementation(async (key: string, value: string) => {
    storage[key] = value;
  });

  docs = {
    'config/comebackPaywall': { data: { enabled: true } },
    'users/user-1': { data: { premium: { isPremium: false } } },
  };
  (doc as jest.Mock).mockImplementation((_db, ...path: string[]) => path.join('/'));
  (getDoc as jest.Mock).mockImplementation(async (path: string) => {
    const entry = docs[path];
    if (entry instanceof Error) throw entry;
    return {
      exists: () => entry.data !== undefined,
      data: () => entry.data,
      metadata: { fromCache: entry.fromCache === true },
    };
  });
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

it('shows it to a confirmed free account back after 3 days, and not again the same day', async () => {
  await expect(noteAppOpened('user-1')).resolves.toBe(true);
  await expect(decideComebackPaywall('user-1', FREE)).resolves.toBe('show');
  await notePaywallShown('user-1');

  expect(saved()).toEqual({ lastUsedAt: NOW, lastPaywallAt: NOW, owedAbsenceMs: 0 });
  __resetComebackPaywallForTests();
  await expect(noteAppOpened('user-1')).resolves.toBe(false);
});

it('drops it for a subscriber the app mistook for free', async () => {
  docs['users/user-1'] = { data: { premium: { isPremium: true } } };
  await noteAppOpened('user-1');
  await expect(decideComebackPaywall('user-1', FREE)).resolves.toBe('drop');
});

it('is off while the settings document is missing', async () => {
  docs['config/comebackPaywall'] = {};
  await noteAppOpened('user-1');
  await expect(decideComebackPaywall('user-1', FREE)).resolves.toBe('drop');
});

it('holds it when the status or the settings are not confirmed by the server', async () => {
  await noteAppOpened('user-1');

  docs['users/user-1'] = { data: {}, fromCache: true };
  await expect(decideComebackPaywall('user-1', FREE)).resolves.toBe('hold');

  docs['users/user-1'] = { data: {} };
  docs['config/comebackPaywall'] = new Error('offline');
  await expect(decideComebackPaywall('user-1', FREE)).resolves.toBe('hold');

  // Still owed on the next launch, minutes later.
  __resetComebackPaywallForTests();
  await expect(noteAppOpened('user-1')).resolves.toBe(true);
});

it('lets the "trial has ended" screen go first', async () => {
  await noteAppOpened('user-1');
  await expect(decideComebackPaywall('user-1', { hasTrialEnded: true })).resolves.toBe('hold');

  storage['reverseTrialEndedSeen_user-1'] = 'true';
  await expect(decideComebackPaywall('user-1', { hasTrialEnded: true })).resolves.toBe('show');
});

it('keeps every change when they arrive together', async () => {
  await Promise.all([noteAppOpened('user-1'), notePaywallShown('user-1'), noteAppLeft('user-1')]);
  expect(saved()).toEqual({ lastUsedAt: NOW, lastPaywallAt: NOW, owedAbsenceMs: 0 });
});

it('forgets a dropped absence and keeps accounts apart', async () => {
  await noteAppOpened('user-1');
  await dropOwedPaywall('user-1');
  expect(saved().owedAbsenceMs).toBe(0);
  await expect(noteAppOpened('user-2')).resolves.toBe(false);
});
