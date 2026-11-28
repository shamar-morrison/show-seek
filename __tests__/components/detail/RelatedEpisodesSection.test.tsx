jest.mock('@/src/components/ui/MediaImage', () => ({
  MediaImage: ({ blurRadius }: { blurRadius?: number }) => {
    const { View } = require('react-native');
    return <View testID="media-image" blurRadius={blurRadius} />;
  },
}));

import { RelatedEpisodesSection } from '@/src/components/detail/RelatedEpisodesSection';
import { fireEvent, render } from '@testing-library/react-native';
import React from 'react';

const episode = (number: number, name: string) => ({
  id: number,
  name,
  overview: '',
  air_date: '2020-01-01',
  episode_number: number,
  season_number: 1,
  still_path: `/still-${number}.jpg`,
  runtime: 45,
  vote_average: 8,
});

const episodes = [episode(1, 'Pilot'), episode(2, 'The Twist'), episode(3, 'Finale')];

describe('RelatedEpisodesSection spoiler protection', () => {
  it('hides unwatched episodes and leaves watched ones alone', () => {
    const { getByText, queryByText, getAllByText } = render(
      <RelatedEpisodesSection
        episodes={episodes}
        currentEpisodeNumber={1}
        seasonNumber={1}
        tvId={10}
        watchedEpisodes={{ '1_1': true }}
        onEpisodePress={jest.fn()}
        spoilerProtection
      />
    );

    expect(getByText('Pilot')).toBeTruthy();
    expect(queryByText('The Twist')).toBeNull();
    expect(queryByText('Finale')).toBeNull();
    expect(getAllByText('Title hidden')).toHaveLength(2);
  });

  it('reveals one card from its still without opening the episode', () => {
    const onEpisodePress = jest.fn();
    const { getByTestId, getByText, queryByText } = render(
      <RelatedEpisodesSection
        episodes={episodes}
        currentEpisodeNumber={1}
        seasonNumber={1}
        tvId={10}
        watchedEpisodes={{}}
        onEpisodePress={onEpisodePress}
        spoilerProtection
      />
    );

    fireEvent.press(getByTestId('related-episode-still-2-reveal'));

    expect(getByText('The Twist')).toBeTruthy();
    expect(queryByText('Finale')).toBeNull();
    expect(onEpisodePress).not.toHaveBeenCalled();
  });

  it('shows the current episode once its page is revealed', () => {
    const { getByText } = render(
      <RelatedEpisodesSection
        episodes={episodes}
        currentEpisodeNumber={1}
        seasonNumber={1}
        tvId={10}
        watchedEpisodes={{}}
        onEpisodePress={jest.fn()}
        spoilerProtection
        isCurrentRevealed
      />
    );

    expect(getByText('Pilot')).toBeTruthy();
  });

  it('shows every title when protection is off', () => {
    const { getByText } = render(
      <RelatedEpisodesSection
        episodes={episodes}
        currentEpisodeNumber={1}
        seasonNumber={1}
        tvId={10}
        watchedEpisodes={{}}
        onEpisodePress={jest.fn()}
      />
    );

    expect(getByText('The Twist')).toBeTruthy();
  });
});
