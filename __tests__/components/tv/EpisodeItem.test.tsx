// Mock expo-haptics
jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(),
  ImpactFeedbackStyle: {
    Light: 'light',
  },
}));

// Mock seasonScreenStyles
jest.mock('@/src/components/tv/seasonScreenStyles', () => ({
  useSeasonScreenStyles: () => ({
    episodeCard: {},
    episodeStillContainer: {},
    watchedOverlay: {},
    episodeStill: {},
    episodeStillWatched: {},
    episodeInfo: {},
    episodeHeader: {},
    episodeNumber: {},
    ratingsContainer: {},
    episodeRating: {},
    ratingText: {},
    episodeTitle: {},
    episodeMeta: {},
    metaItem: {},
    metaText: {},
    episodeOverview: {},
    watchButton: {},
    watchedButton: {},
    disabledButton: {},
    watchButtonText: {},
  }),
}));

// Mock MediaImage
jest.mock('@/src/components/ui/MediaImage', () => ({
  MediaImage: ({ testID, blurRadius }: { testID?: string; blurRadius?: number }) => {
    const { View } = require('react-native');
    return <View testID={testID || 'media-image'} blurRadius={blurRadius} />;
  },
}));

import { fireEvent, renderWithProviders } from '@/__tests__/utils/test-utils';
import { EpisodeItem, EpisodeItemProps } from '@/src/components/tv/EpisodeItem';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from 'react-native';

// Get the mock t function
const { t: mockT } = useTranslation();

const mockEpisode = {
  id: 1,
  episode_number: 1,
  name: 'Pilot',
  overview: 'The first episode',
  air_date: '2020-01-15',
  still_path: '/still.jpg',
  vote_average: 8.5,
  runtime: 45,
  season_number: 1,
};

const defaultProps: EpisodeItemProps = {
  episode: mockEpisode,
  seasonNumber: 1,
  tvId: 100,
  showName: 'Test Show',
  showPosterPath: '/poster.jpg',
  isWatched: false,
  isPending: false,
  hasAired: true,
  userRating: 0,
  formatDate: (date) => date || 'TBA',
  onPress: jest.fn(),
  onMarkWatched: jest.fn(),
  onMarkUnwatched: jest.fn(),
  autoAddToWatching: false,
  listMembership: {},
  t: mockT,
};

describe('EpisodeItem', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders episode information correctly', () => {
    const { getByText } = renderWithProviders(<EpisodeItem {...defaultProps} />);

    expect(getByText('Episode 1')).toBeTruthy();
    expect(getByText('Pilot')).toBeTruthy();
    expect(getByText('The first episode')).toBeTruthy();
  });

  it('shows "Mark as Watched" button for unwatched aired episodes', () => {
    const { getByText } = renderWithProviders(<EpisodeItem {...defaultProps} />);

    expect(getByText('Mark as Watched')).toBeTruthy();
  });

  it('shows "Mark as Unwatched" button for watched episodes', () => {
    const { getByText } = renderWithProviders(<EpisodeItem {...defaultProps} isWatched={true} />);

    expect(getByText('Mark as Unwatched')).toBeTruthy();
  });

  it('shows "Not Yet Aired" for future episodes', () => {
    const { getByText } = renderWithProviders(<EpisodeItem {...defaultProps} hasAired={false} />);

    expect(getByText('Not yet aired')).toBeTruthy();
  });

  it('does not allow marking a future episode when the preference is off', () => {
    const onMarkWatched = jest.fn();
    const { getByText } = renderWithProviders(
      <EpisodeItem {...defaultProps} hasAired={false} onMarkWatched={onMarkWatched} />
    );

    fireEvent.press(getByText('Not yet aired'));
    expect(onMarkWatched).not.toHaveBeenCalled();
  });

  it('allows marking a future episode when the preference is on', () => {
    const onMarkWatched = jest.fn();
    const { getByText } = renderWithProviders(
      <EpisodeItem
        {...defaultProps}
        hasAired={false}
        allowUnreleasedEpisodeWatches={true}
        onMarkWatched={onMarkWatched}
      />
    );

    fireEvent.press(getByText('Mark as Watched'));
    expect(onMarkWatched).toHaveBeenCalled();
  });

  it('calls onPress when episode is tapped', () => {
    const onPress = jest.fn();
    const { getByText } = renderWithProviders(<EpisodeItem {...defaultProps} onPress={onPress} />);

    fireEvent.press(getByText('Pilot'));
    expect(onPress).toHaveBeenCalled();
  });

  it('calls onMarkWatched when watch button is pressed for unwatched episode', () => {
    const onMarkWatched = jest.fn();
    const { getByText } = renderWithProviders(
      <EpisodeItem {...defaultProps} onMarkWatched={onMarkWatched} />
    );

    fireEvent.press(getByText('Mark as Watched'));
    expect(onMarkWatched).toHaveBeenCalled();
  });

  it('calls onMarkUnwatched when watch button is pressed for watched episode', () => {
    const onMarkUnwatched = jest.fn();
    const { getByText } = renderWithProviders(
      <EpisodeItem {...defaultProps} isWatched={true} onMarkUnwatched={onMarkUnwatched} />
    );

    fireEvent.press(getByText('Mark as Unwatched'));
    expect(onMarkUnwatched).toHaveBeenCalled();
  });

  it('displays runtime when available', () => {
    const { getByText } = renderWithProviders(<EpisodeItem {...defaultProps} />);

    expect(getByText('• 45m')).toBeTruthy();
  });

  describe('spoiler protection', () => {
    it('hides the title, blurs the still and covers the summary of a hidden episode', () => {
      const { getByText, getByTestId, queryByText } = renderWithProviders(
        <EpisodeItem {...defaultProps} isSpoilerHidden onRevealSpoiler={jest.fn()} />
      );

      expect(queryByText('Pilot')).toBeNull();
      expect(getByText('Title hidden')).toBeTruthy();
      expect(getByTestId('media-image').props.blurRadius).toBe(40);
      expect(getByTestId('episode-overview-1-1-reveal')).toBeTruthy();
      // The episode number still shows, so the user knows where they are.
      expect(getByText('Episode 1')).toBeTruthy();
    });

    it('reveals from the still or the summary without opening the episode', () => {
      const onRevealSpoiler = jest.fn();
      const { getByTestId } = renderWithProviders(
        <EpisodeItem {...defaultProps} isSpoilerHidden onRevealSpoiler={onRevealSpoiler} />
      );

      fireEvent.press(getByTestId('episode-still-1-1-reveal'));
      fireEvent.press(getByTestId('episode-overview-1-1-reveal'));

      expect(onRevealSpoiler).toHaveBeenCalledTimes(2);
      expect(defaultProps.onPress).not.toHaveBeenCalled();
    });

    it('shows everything when not hidden', () => {
      const { getByText, getByTestId, queryByTestId } = renderWithProviders(
        <EpisodeItem {...defaultProps} isSpoilerHidden={false} />
      );

      expect(getByText('Pilot')).toBeTruthy();
      expect(getByTestId('media-image').props.blurRadius).toBeUndefined();
      expect(queryByTestId('episode-overview-1-1-reveal')).toBeNull();
    });
  });

  describe('rewatches', () => {
    it('badges an episode watched more than once', () => {
      const { getByTestId, queryByTestId, rerender } = renderWithProviders(
        <EpisodeItem {...defaultProps} isWatched watchCount={1} />
      );
      expect(queryByTestId('episode-rewatch-badge-1-1')).toBeNull();

      rerender(<EpisodeItem {...defaultProps} isWatched watchCount={3} />);
      expect(getByTestId('episode-rewatch-badge-1-1')).toBeTruthy();
    });

    it('asks before unwatching an episode watched more than once', () => {
      const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
      const onMarkUnwatched = jest.fn();
      const { getByText } = renderWithProviders(
        <EpisodeItem {...defaultProps} isWatched watchCount={2} onMarkUnwatched={onMarkUnwatched} />
      );

      fireEvent.press(getByText(mockT('media.markAsUnwatched')));

      expect(onMarkUnwatched).not.toHaveBeenCalled();
      const buttons = alertSpy.mock.calls[0][2] as { style?: string; onPress?: () => void }[];
      buttons.find((button) => button.style === 'destructive')?.onPress?.();
      expect(onMarkUnwatched).toHaveBeenCalledTimes(1);
      alertSpy.mockRestore();
    });

    it('unwatches an episode watched once without asking', () => {
      const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
      const onMarkUnwatched = jest.fn();
      const { getByText } = renderWithProviders(
        <EpisodeItem {...defaultProps} isWatched watchCount={1} onMarkUnwatched={onMarkUnwatched} />
      );

      fireEvent.press(getByText(mockT('media.markAsUnwatched')));

      expect(alertSpy).not.toHaveBeenCalled();
      expect(onMarkUnwatched).toHaveBeenCalledTimes(1);
      alertSpy.mockRestore();
    });
  });

  describe('in a rewatch', () => {
    it('logs a rewatch of an episode watched before, without unwatching it', () => {
      const onMarkWatched = jest.fn();
      const onMarkUnwatched = jest.fn();
      const { getByText, getByTestId } = renderWithProviders(
        <EpisodeItem
          {...defaultProps}
          isWatched
          watchCount={1}
          rewatchState="pending"
          onMarkWatched={onMarkWatched}
          onMarkUnwatched={onMarkUnwatched}
        />
      );

      expect(getByTestId('episode-watched-tick-1-1')).toBeTruthy();
      fireEvent.press(getByText(mockT('rewatchSession.markRewatched')));

      expect(onMarkWatched).toHaveBeenCalledTimes(1);
      expect(onMarkUnwatched).not.toHaveBeenCalled();
    });

    it('takes back a rewatch without asking, even for an episode watched many times', () => {
      const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
      const onMarkUnwatched = jest.fn();
      const { getByText } = renderWithProviders(
        <EpisodeItem
          {...defaultProps}
          isWatched
          watchCount={4}
          rewatchState="rewatched"
          onMarkUnwatched={onMarkUnwatched}
        />
      );

      fireEvent.press(getByText(mockT('rewatchSession.rewatched')));

      expect(alertSpy).not.toHaveBeenCalled();
      expect(onMarkUnwatched).toHaveBeenCalledTimes(1);
      alertSpy.mockRestore();
    });
  });
});
