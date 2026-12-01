/**
 * Add to calendar: opens the phone's calendar app with an upcoming release filled in, as an
 * all-day event. The user saves it there. No calendar permission is involved, and Android
 * doesn't say whether it was saved. See docs/add-to-calendar-plan.md.
 */
import { requireOptionalNativeModule } from 'expo';
import type { TFunction } from 'i18next';
import { Platform } from 'react-native';

const DAY_MS = 24 * 60 * 60 * 1000;
const TMDB_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export interface PhoneCalendarEvent {
  title: string;
  /** The release date, YYYY-MM-DD. */
  date: string;
  notes: string;
}

/**
 * Whether this build can add to the calendar: Android, and a build that includes the calendar
 * module (older 1.0.0 builds don't, and still get every OTA update).
 */
export const isPhoneCalendarAvailable = (): boolean =>
  Platform.OS === 'android' && requireOptionalNativeModule('ExpoCalendar') !== null;

/**
 * A TMDB date's year, month (1-12) and day, or null when it's malformed or impossible
 * (2026-13-01, 2026-02-30): JavaScript dates roll those over into another date.
 */
function parseCalendarDate(date: string | null | undefined) {
  const match = date ? TMDB_DATE.exec(date) : null;
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

/**
 * The all-day span of a TMDB date: UTC midnight to the next UTC midnight, the way Android
 * stores all-day events (so no time zone moves it to another day). Null for a malformed or
 * impossible date.
 */
export function getAllDaySpan(date: string): { startDate: Date; endDate: Date } | null {
  const parsed = parseCalendarDate(date);
  if (!parsed) return null;
  const start = Date.UTC(parsed.year, parsed.month - 1, parsed.day);
  return { startDate: new Date(start), endDate: new Date(start + DAY_MS) };
}

/**
 * Whether a TMDB date is today or later, in local time (as reminders decide). False for a
 * malformed or impossible date, so no button is offered that couldn't add it.
 */
export function isUpcomingDate(date: string | null | undefined, now = new Date()): boolean {
  const parsed = parseCalendarDate(date);
  if (!parsed) return false;
  const release = new Date(parsed.year, parsed.month - 1, parsed.day);
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  return release >= today;
}

/** A movie's release, e.g. "Dune: Part Three". */
export function buildMovieCalendarEvent(
  movie: { title: string; releaseDate: string },
  t: TFunction
): PhoneCalendarEvent {
  return { title: movie.title, date: movie.releaseDate, notes: t('phoneCalendar.notes') };
}

/**
 * An episode's air date, e.g. "Northwind S2E5 · Into the Storm". With spoiler protection the
 * episode's name is left out ("Northwind S2E5"), as the calendar is seen every day.
 */
export function buildEpisodeCalendarEvent(
  episode: {
    showName: string;
    seasonNumber: number;
    episodeNumber: number;
    episodeName?: string | null;
    airDate: string;
    hideEpisodeName: boolean;
  },
  t: TFunction
): PhoneCalendarEvent {
  const seasonEpisode = t('media.seasonEpisode', {
    season: episode.seasonNumber,
    episode: episode.episodeNumber,
  });
  const name = episode.hideEpisodeName ? '' : (episode.episodeName ?? '').trim();
  return {
    title: name
      ? t('phoneCalendar.episodeTitleWithName', { show: episode.showName, seasonEpisode, name })
      : t('phoneCalendar.episodeTitle', { show: episode.showName, seasonEpisode }),
    date: episode.airDate,
    notes: t('phoneCalendar.notes'),
  };
}

/** A season premiere, e.g. "Northwind · Season 3 premiere". */
export function buildSeasonPremiereCalendarEvent(
  season: { showName: string; seasonNumber: number; airDate: string },
  t: TFunction
): PhoneCalendarEvent {
  return {
    title: t('phoneCalendar.seasonPremiereTitle', {
      show: season.showName,
      season: t('media.seasonNumber', { number: season.seasonNumber }),
    }),
    date: season.airDate,
    notes: t('phoneCalendar.notes'),
  };
}

export class PhoneCalendarUnavailableError extends Error {
  constructor() {
    super('This build cannot add events to the phone calendar');
    this.name = 'PhoneCalendarUnavailableError';
  }
}

/**
 * Opens the calendar app's new-event screen with `event` filled in, as an all-day event. Rejects
 * when the build has no calendar module, the date is malformed, or no calendar app opens.
 */
export async function addToPhoneCalendar(event: PhoneCalendarEvent): Promise<void> {
  if (!isPhoneCalendarAvailable()) throw new PhoneCalendarUnavailableError();
  const span = getAllDaySpan(event.date);
  if (!span) throw new Error(`Invalid release date: ${event.date}`);

  // Loaded only here: importing it on a build without the module throws at once.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const Calendar = require('expo-calendar') as typeof import('expo-calendar');
  await Calendar.createEventInCalendarAsync({
    title: event.title,
    notes: event.notes,
    allDay: true,
    startDate: span.startDate,
    endDate: span.endDate,
  });
}
