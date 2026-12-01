import { act, render } from '@testing-library/react-native';
import React from 'react';

let mockActionButtonProps: any = {};
let mockCalendarButtonProps: any = {};

jest.mock('react-i18next', () => ({
  initReactI18next: { type: '3rdParty', init: () => {} },
  useTranslation: () => ({ t: (key: string) => key }),
}));

jest.mock('@/src/components/reminder', () => {
  const React = require('react');
  const actual = jest.requireActual('@/src/components/reminder/constants');
  return {
    ...actual,
    AddToCalendarButton: (props: any) => {
      mockCalendarButtonProps = props;
      return null;
    },
    BaseReminderModal: ({ children }: { children: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children),
    DevModeBanner: () => null,
    ReminderActionButtons: (props: any) => {
      mockActionButtonProps = props;
      return null;
    },
    ReminderErrorBanner: () => null,
    ReminderInfoBanner: () => null,
    ReminderTimingOptions: () => null,
    ReminderWarningBanner: () => null,
    useReminderModalStyles: () => ({}),
  };
});

const ReminderModal = require('@/src/components/ReminderModal').default;

const event = { title: 'Dune', date: '2099-12-18', notes: 'Added from ShowSeek' };

const renderModal = (props: Record<string, unknown>) =>
  render(
    <ReminderModal
      visible
      onClose={jest.fn()}
      movieTitle="Dune"
      releaseDate="2099-12-18"
      onSetReminder={jest.fn().mockResolvedValue(undefined)}
      onCancelReminder={jest.fn()}
      calendarEvent={event}
      {...props}
    />
  );

describe('ReminderModal', () => {
  it('shows Add to calendar for the release', () => {
    renderModal({});
    expect(mockCalendarButtonProps.event).toEqual(event);
  });

  it("doesn't set the reminder when the check before it says no", async () => {
    const onSetReminder = jest.fn();
    const onClose = jest.fn();
    renderModal({ onSetReminder, onClose, onBeforeSet: jest.fn().mockResolvedValue(false) });

    await act(async () => {
      await mockActionButtonProps.onSet();
    });

    expect(onSetReminder).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('sets the reminder once the check passes', async () => {
    const onSetReminder = jest.fn().mockResolvedValue(undefined);
    renderModal({ onSetReminder, onBeforeSet: jest.fn().mockResolvedValue(true) });

    await act(async () => {
      await mockActionButtonProps.onSet();
    });

    expect(onSetReminder).toHaveBeenCalledWith('on_release_day');
  });
});
