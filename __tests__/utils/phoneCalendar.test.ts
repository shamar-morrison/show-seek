const mockRequireOptionalNativeModule = jest.fn();
jest.mock('expo', () => ({
  requireOptionalNativeModule: (...args: unknown[]) => mockRequireOptionalNativeModule(...args),
}));

const mockCreateEventInCalendarAsync = jest.fn();
jest.mock(
  'expo-calendar',
  () => ({
    createEventInCalendarAsync: (...args: unknown[]) => mockCreateEventInCalendarAsync(...args),
  }),
  { virtual: true }
);

import {
  addToPhoneCalendar,
  buildEpisodeCalendarEvent,
  buildMovieCalendarEvent,
  getAllDaySpan,
  isPhoneCalendarAvailable,
  isUpcomingDate,
  PhoneCalendarUnavailableError,
} from '@/src/utils/phoneCalendar';
import type { TFunction } from 'i18next';
import { Platform } from 'react-native';

const t = ((key: string, options?: Record<string, unknown>) => {
  switch (key) {
    case 'media.seasonEpisode':
      return `S${options?.season}E${options?.episode}`;
    case 'phoneCalendar.notes':
      return 'Added from ShowSeek';
    case 'phoneCalendar.episodeTitle':
      return `${options?.show} ${options?.seasonEpisode}`;
    case 'phoneCalendar.episodeTitleWithName':
      return `${options?.show} ${options?.seasonEpisode} · ${options?.name}`;
    default:
      return key;
  }
}) as unknown as TFunction;

const originalOS = Platform.OS;
const setOS = (os: typeof Platform.OS) => Object.defineProperty(Platform, 'OS', { value: os });

beforeEach(() => {
  jest.clearAllMocks();
  setOS('android');
  mockRequireOptionalNativeModule.mockReturnValue({});
  mockCreateEventInCalendarAsync.mockResolvedValue({ action: 'done' });
});

afterAll(() => setOS(originalOS));

describe('isPhoneCalendarAvailable', () => {
  it('needs Android and a build with the calendar module', () => {
    expect(isPhoneCalendarAvailable()).toBe(true);
    expect(mockRequireOptionalNativeModule).toHaveBeenCalledWith('ExpoCalendar');

    mockRequireOptionalNativeModule.mockReturnValue(null);
    expect(isPhoneCalendarAvailable()).toBe(false);

    mockRequireOptionalNativeModule.mockReturnValue({});
    setOS('ios');
    expect(isPhoneCalendarAvailable()).toBe(false);
  });
});

describe('getAllDaySpan', () => {
  it('spans the date from UTC midnight to the next', () => {
    expect(getAllDaySpan('2026-12-31')).toEqual({
      startDate: new Date('2026-12-31T00:00:00.000Z'),
      endDate: new Date('2027-01-01T00:00:00.000Z'),
    });
  });

  it('rejects malformed and impossible dates', () => {
    expect(getAllDaySpan('2026-12')).toBeNull();
    expect(getAllDaySpan('TBA')).toBeNull();
    expect(getAllDaySpan('2026-02-30')).toBeNull();
    expect(getAllDaySpan('2026-13-01')).toBeNull();
    expect(getAllDaySpan('2026-00-10')).toBeNull();
  });

  it('keeps leap days', () => {
    expect(getAllDaySpan('2028-02-29')).toEqual({
      startDate: new Date('2028-02-29T00:00:00.000Z'),
      endDate: new Date('2028-03-01T00:00:00.000Z'),
    });
    expect(getAllDaySpan('2027-02-29')).toBeNull();
  });
});

describe('isUpcomingDate', () => {
  const now = new Date(2026, 11, 5, 18, 30);

  it('is true for today and later, in local time', () => {
    expect(isUpcomingDate('2026-12-05', now)).toBe(true);
    expect(isUpcomingDate('2027-01-10', now)).toBe(true);
  });

  it('is false for past, missing and malformed dates', () => {
    expect(isUpcomingDate('2026-12-04', now)).toBe(false);
    expect(isUpcomingDate(null, now)).toBe(false);
    expect(isUpcomingDate('', now)).toBe(false);
    expect(isUpcomingDate('soon', now)).toBe(false);
  });

  it('is false for impossible dates, so no button is offered that would fail', () => {
    const now = new Date(2026, 11, 5);
    expect(isUpcomingDate('2099-02-30', now)).toBe(false);
    expect(isUpcomingDate('2099-13-01', now)).toBe(false);
    expect(isUpcomingDate('2028-02-29', now)).toBe(true);
  });
});

describe('event titles', () => {
  it('uses the movie title', () => {
    expect(buildMovieCalendarEvent({ title: 'Dune', releaseDate: '2026-12-18' }, t)).toEqual({
      title: 'Dune',
      date: '2026-12-18',
      notes: 'Added from ShowSeek',
    });
  });

  it('names the episode, unless spoiler protection hides its name', () => {
    const episode = {
      showName: 'Northwind',
      seasonNumber: 2,
      episodeNumber: 5,
      episodeName: 'Into the Storm',
      airDate: '2026-12-20',
    };

    expect(buildEpisodeCalendarEvent({ ...episode, hideEpisodeName: false }, t).title).toBe(
      'Northwind S2E5 · Into the Storm'
    );
    expect(buildEpisodeCalendarEvent({ ...episode, hideEpisodeName: true }, t).title).toBe(
      'Northwind S2E5'
    );
    expect(
      buildEpisodeCalendarEvent({ ...episode, episodeName: '  ', hideEpisodeName: false }, t).title
    ).toBe('Northwind S2E5');
  });
});

describe('addToPhoneCalendar', () => {
  const event = { title: 'Dune', date: '2026-12-18', notes: 'Added from ShowSeek' };

  it('opens the calendar app with an all-day event', async () => {
    await addToPhoneCalendar(event);

    expect(mockCreateEventInCalendarAsync).toHaveBeenCalledWith({
      title: 'Dune',
      notes: 'Added from ShowSeek',
      allDay: true,
      startDate: new Date('2026-12-18T00:00:00.000Z'),
      endDate: new Date('2026-12-19T00:00:00.000Z'),
    });
  });

  it('never loads the calendar library on a build without it', async () => {
    mockRequireOptionalNativeModule.mockReturnValue(null);

    await expect(addToPhoneCalendar(event)).rejects.toBeInstanceOf(PhoneCalendarUnavailableError);
    expect(mockCreateEventInCalendarAsync).not.toHaveBeenCalled();
  });

  it('rejects a malformed date, and passes on a calendar app failing to open', async () => {
    await expect(addToPhoneCalendar({ ...event, date: 'TBA' })).rejects.toThrow(
      'Invalid release date'
    );

    mockCreateEventInCalendarAsync.mockRejectedValue(new Error('No Activity found'));
    await expect(addToPhoneCalendar(event)).rejects.toThrow('No Activity found');
  });
});
