import { render } from '@testing-library/react-native';
import React from 'react';

let mockSpoilerProtection = false;

jest.mock('@/src/hooks/useSpoilerProtection', () => ({
  useSpoilerProtection: () => ({ enabled: mockSpoilerProtection }),
}));

jest.mock('@/src/context/AccentColorProvider', () => ({
  useAccentColor: () => ({ accentColor: '#E50914' }),
}));

jest.mock('react-i18next', () => ({
  initReactI18next: { type: '3rdParty', init: () => {} },
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) => {
      if (key === 'reminder.nextEpisode') {
        return `Next episode: S${options?.season}E${options?.episode} · ${options?.title}`;
      }
      if (key === 'reminder.nextEpisodeCode') {
        return `Next episode: S${options?.season}E${options?.episode}`;
      }
      return key;
    },
  }),
}));

// The shared reminder pieces: render the sheet's content directly and stub the rest.
jest.mock('@/src/components/reminder', () => {
  const React = require('react');
  const actual = jest.requireActual('@/src/components/reminder/constants');
  return {
    ...actual,
    BaseReminderModal: ({ children }: { children: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children),
    DevModeBanner: () => null,
    ReminderActionButtons: () => null,
    ReminderErrorBanner: () => null,
    ReminderInfoBanner: () => null,
    ReminderTimingOptions: () => null,
    ReminderWarningBanner: () => null,
    useReminderModalStyles: () => ({}),
  };
});

const TVReminderModal = require('@/src/components/TVReminderModal').default;

const renderModal = () =>
  render(
    <TVReminderModal
      visible
      onClose={jest.fn()}
      tvTitle="Test Show"
      nextEpisode={{
        seasonNumber: 2,
        episodeNumber: 5,
        episodeName: 'The Twist',
        airDate: '2099-01-01',
      }}
      nextSeasonAirDate={null}
      nextSeasonNumber={null}
      onSetReminder={jest.fn()}
      onCancelReminder={jest.fn()}
    />
  );

describe('TVReminderModal spoiler protection', () => {
  it('names the next episode normally', () => {
    mockSpoilerProtection = false;
    const { getByText } = renderModal();

    expect(getByText('Next episode: S2E5 · The Twist')).toBeTruthy();
  });

  it('leaves the next episode title out under spoiler protection', () => {
    mockSpoilerProtection = true;
    const { getByText, queryByText } = renderModal();

    expect(getByText('Next episode: S2E5')).toBeTruthy();
    expect(queryByText(/The Twist/)).toBeNull();
  });
});
