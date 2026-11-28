import { fireEvent, render, waitFor } from '@testing-library/react-native';
import React from 'react';

let latestSheetProps: any = null;
const mockPresent = jest.fn();
const mockToastShow = jest.fn();
const mockRequireAccount = jest.fn();
let mockAuth: { user: { uid: string } | null; isGuest: boolean } = {
  user: { uid: 'user-1' },
  isGuest: false,
};

const movie = {
  id: 101,
  title: 'Recommended Movie',
  poster_path: '/movie.jpg',
  release_date: '2025-01-01',
  vote_average: 7.2,
};

const show = {
  id: 202,
  name: 'Recommended Show',
  poster_path: '/show.jpg',
  first_air_date: '2024-02-02',
  vote_average: 8.1,
};

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn() }),
}));

jest.mock('react-native-safe-area-context', () => {
  const React = require('react');
  return {
    SafeAreaView: ({ children }: any) => React.createElement(React.Fragment, null, children),
  };
});

jest.mock('@/src/context/AccentColorProvider', () => ({
  useAccentColor: () => ({ accentColor: '#22a6f2' }),
}));

jest.mock('@/src/context/auth', () => ({
  useAuth: () => mockAuth,
}));

jest.mock('@/src/context/GuestAccessContext', () => ({
  useGuestAccess: () => ({ requireAccount: mockRequireAccount }),
}));

jest.mock('@/src/hooks/useProgressiveRender', () => ({
  useProgressiveRender: () => ({ isReady: true }),
}));

jest.mock('@/src/hooks/usePosterOverrides', () => ({
  usePosterOverrides: () => ({ overrides: {} }),
}));

jest.mock('@/src/hooks/useForYouRecommendations', () => ({
  useForYouRecommendations: () => ({
    sections: [],
    hasEnoughData: true,
    isLoadingRatings: false,
    hiddenGems: [movie],
    isLoadingHiddenGems: false,
    trendingMovies: [],
    trendingTV: [show],
    isLoadingTrending: false,
    needsFallback: true,
  }),
}));

jest.mock('@/src/components/ui/HorizontalFlashList', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    HorizontalFlashList: (props: any) =>
      React.createElement(
        View,
        null,
        (props.data || []).map((item: any, index: number) =>
          React.createElement(View, { key: index }, props.renderItem({ item, index }))
        )
      ),
  };
});

jest.mock('@/src/components/cards/MovieCard', () => {
  const React = require('react');
  const { Pressable, Text } = require('react-native');
  return {
    MovieCard: ({ movie, onLongPress }: any) =>
      React.createElement(
        Pressable,
        { testID: `movie-card-${movie.id}`, onLongPress: () => onLongPress?.(movie) },
        React.createElement(Text, null, movie.title)
      ),
  };
});

jest.mock('@/src/components/cards/TVShowCard', () => {
  const React = require('react');
  const { Pressable, Text } = require('react-native');
  return {
    TVShowCard: ({ show, onLongPress }: any) =>
      React.createElement(
        Pressable,
        { testID: `tv-card-${show.id}`, onLongPress: () => onLongPress?.(show) },
        React.createElement(Text, null, show.name)
      ),
  };
});

jest.mock('@/src/components/ui/LoadingSkeleton', () => ({
  MovieCardSkeleton: () => null,
}));

jest.mock('@/src/components/AddToListModal', () => {
  const React = require('react');
  const { Pressable, Text } = require('react-native');
  const AddToListModal = React.forwardRef((props: any, ref: any) => {
    latestSheetProps = props;
    React.useImperativeHandle(ref, () => ({ present: mockPresent, dismiss: jest.fn() }));
    return React.createElement(
      Pressable,
      { testID: 'add-to-list-modal', onPress: props.onDismiss },
      React.createElement(Text, null, props.mediaItem?.title || '')
    );
  });
  AddToListModal.displayName = 'AddToListModal';
  return { __esModule: true, default: AddToListModal };
});

jest.mock('@/src/components/ui/Toast', () => {
  const React = require('react');
  const Toast = React.forwardRef((_props: any, ref: any) => {
    React.useImperativeHandle(ref, () => ({ show: mockToastShow }));
    return null;
  });
  Toast.displayName = 'Toast';
  return { __esModule: true, default: Toast };
});

import ForYouScreen from '@/app/(tabs)/home/for-you';

describe('ForYouScreen long press', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    latestSheetProps = null;
    mockAuth = { user: { uid: 'user-1' }, isGuest: false };
  });

  it('opens the sheet with Not interested for a long-pressed movie', async () => {
    const { getByTestId } = render(<ForYouScreen />);

    fireEvent(getByTestId('movie-card-101'), 'longPress');

    await waitFor(() => expect(mockPresent).toHaveBeenCalled());
    expect(latestSheetProps.showNotInterested).toBe(true);
    expect(latestSheetProps.mediaItem).toEqual(
      expect.objectContaining({
        id: 101,
        media_type: 'movie',
        title: 'Recommended Movie',
        release_date: '2025-01-01',
      })
    );
  });

  it('passes a show with its name and first air date', async () => {
    const { getByTestId } = render(<ForYouScreen />);

    fireEvent(getByTestId('tv-card-202'), 'longPress');

    await waitFor(() => expect(mockPresent).toHaveBeenCalled());
    expect(latestSheetProps.mediaItem).toEqual(
      expect.objectContaining({
        id: 202,
        media_type: 'tv',
        title: 'Recommended Show',
        release_date: '2024-02-02',
      })
    );
  });

  it('forwards the Undo action to the toast', async () => {
    const { getByTestId } = render(<ForYouScreen />);
    fireEvent(getByTestId('movie-card-101'), 'longPress');
    await waitFor(() => expect(latestSheetProps).not.toBeNull());

    const action = { label: 'notInterested.undo', onPress: jest.fn() };
    latestSheetProps.onShowToast('notInterested.hiddenToast', action);

    expect(mockToastShow).toHaveBeenCalledWith('notInterested.hiddenToast', { action });
  });

  it('asks a guest to sign in instead of opening the sheet', () => {
    mockAuth = { user: { uid: 'guest' }, isGuest: true };
    const { getByTestId, queryByTestId } = render(<ForYouScreen />);

    fireEvent(getByTestId('movie-card-101'), 'longPress');

    expect(mockRequireAccount).toHaveBeenCalled();
    expect(queryByTestId('add-to-list-modal')).toBeNull();
  });

  it('closes the sheet on dismiss', async () => {
    const { getByTestId, queryByTestId } = render(<ForYouScreen />);
    fireEvent(getByTestId('movie-card-101'), 'longPress');
    await waitFor(() => expect(getByTestId('add-to-list-modal')).toBeTruthy());

    fireEvent.press(getByTestId('add-to-list-modal'));

    expect(queryByTestId('add-to-list-modal')).toBeNull();
  });
});
