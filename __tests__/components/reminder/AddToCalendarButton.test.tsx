import { fireEvent, render, waitFor } from '@testing-library/react-native';
import React from 'react';

const mockAddToPhoneCalendar = jest.fn();
let mockAvailable = true;
jest.mock('@/src/utils/phoneCalendar', () => ({
  ...jest.requireActual('@/src/utils/phoneCalendar'),
  addToPhoneCalendar: (...args: unknown[]) => mockAddToPhoneCalendar(...args),
  isPhoneCalendarAvailable: () => mockAvailable,
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

import { AddToCalendarButton } from '@/src/components/reminder/AddToCalendarButton';

const event = { title: 'Dune', date: '2099-12-18', notes: 'Added from ShowSeek' };
const BUTTON = 'add-to-calendar-button';

describe('AddToCalendarButton', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAvailable = true;
    mockAddToPhoneCalendar.mockResolvedValue(undefined);
  });

  it('opens the calendar app with the release', async () => {
    const { getByTestId } = render(<AddToCalendarButton event={event} />);

    fireEvent.press(getByTestId(BUTTON));

    await waitFor(() => expect(mockAddToPhoneCalendar).toHaveBeenCalledWith(event));
  });

  it('shows a custom label, or Add to calendar by default', () => {
    expect(
      render(<AddToCalendarButton event={event} />).getByText('phoneCalendar.addToCalendar')
    ).toBeTruthy();
    expect(
      render(<AddToCalendarButton event={event} label="Add this episode to calendar" />).getByText(
        'Add this episode to calendar'
      )
    ).toBeTruthy();
  });

  it('says so when the calendar app could not open', async () => {
    mockAddToPhoneCalendar.mockRejectedValue(new Error('No Activity found'));
    const onError = jest.fn();
    const { getByTestId } = render(<AddToCalendarButton event={event} onError={onError} />);

    fireEvent.press(getByTestId(BUTTON));

    await waitFor(() => expect(onError).toHaveBeenCalledWith('phoneCalendar.failed'));
  });

  it('is hidden without an event, for a past date, or on a build without the calendar', () => {
    expect(render(<AddToCalendarButton event={null} />).queryByTestId(BUTTON)).toBeNull();
    expect(
      render(<AddToCalendarButton event={{ ...event, date: '2001-01-01' }} />).queryByTestId(BUTTON)
    ).toBeNull();

    mockAvailable = false;
    expect(render(<AddToCalendarButton event={event} />).queryByTestId(BUTTON)).toBeNull();
  });
});
