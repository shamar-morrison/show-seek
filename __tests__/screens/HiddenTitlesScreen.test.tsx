import { fireEvent, render, waitFor } from '@testing-library/react-native';
import React from 'react';

const mockHide = jest.fn();
const mockUnhide = jest.fn();
const mockRefetch = jest.fn();
const mockToastShow = jest.fn();
let mockState: { items: Record<string, any>; isLoading: boolean; error: Error | null } = {
  items: {},
  isLoading: false,
  error: null,
};

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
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

jest.mock('@/src/hooks/useNotInterested', () => ({
  useNotInterested: () => ({ ...mockState, refetch: mockRefetch }),
  useHideTitle: () => ({ mutateAsync: mockHide }),
  useUnhideTitle: () => ({ mutateAsync: mockUnhide }),
}));

jest.mock('@/src/components/ui/MediaImage', () => ({
  MediaImage: () => null,
}));

jest.mock('@/src/components/ui/FullScreenLoading', () => {
  const { Text } = require('react-native');
  return { FullScreenLoading: () => <Text>loading</Text> };
});

jest.mock('@/src/components/library/QueryErrorState', () => {
  const { Pressable, Text } = require('react-native');
  return {
    QueryErrorState: ({ onRetry }: any) => (
      <Pressable testID="hidden-titles-retry" onPress={onRetry}>
        <Text>error</Text>
      </Pressable>
    ),
  };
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

jest.mock('@shopify/flash-list', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    FlashList: (props: any) =>
      React.createElement(
        View,
        null,
        props.ListHeaderComponent,
        (props.data || []).map((item: any, index: number) =>
          React.createElement(
            View,
            { key: props.keyExtractor(item) },
            props.renderItem({ item, index })
          )
        )
      ),
  };
});

import HiddenTitlesScreen from '@/src/screens/HiddenTitlesScreen';

const matrix = {
  id: 603,
  media_type: 'movie',
  title: 'The Matrix',
  poster_path: '/matrix.jpg',
  release_date: '1999-03-30',
  hiddenAt: 1000,
};
const breakingBad = {
  id: 1396,
  media_type: 'tv',
  title: 'Breaking Bad',
  poster_path: null,
  release_date: '',
  hiddenAt: 2000,
};

describe('HiddenTitlesScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockHide.mockResolvedValue(undefined);
    mockUnhide.mockResolvedValue(undefined);
    mockState = {
      items: { 'movie-603': matrix, 'tv-1396': breakingBad },
      isLoading: false,
      error: null,
    };
  });

  it('lists hidden titles newest first, with type and year', () => {
    const { getAllByTestId, getByText } = render(<HiddenTitlesScreen />);

    const rows = getAllByTestId(/^hidden-title-(movie|tv)-\d+$/);
    expect(rows.map((row) => row.props.testID)).toEqual([
      'hidden-title-tv-1396',
      'hidden-title-movie-603',
    ]);
    expect(getByText('media.movie · 1999')).toBeTruthy();
    expect(getByText('media.tvShow')).toBeTruthy();
  });

  it('unhides a title and offers Undo that hides it again', () => {
    const { getByTestId } = render(<HiddenTitlesScreen />);

    fireEvent.press(getByTestId('hidden-title-unhide-movie-603'));

    expect(mockUnhide).toHaveBeenCalledWith({ mediaType: 'movie', mediaId: 603 });
    const [message, options] = mockToastShow.mock.calls[0];
    expect(message).toBe('notInterested.unhiddenToast');

    options.action.onPress();
    const { hiddenAt: _hiddenAt, ...entry } = matrix;
    expect(mockHide).toHaveBeenCalledWith(entry);
  });

  it('shows an error toast when unhiding fails', async () => {
    mockUnhide.mockRejectedValueOnce(new Error('offline'));
    const { getByTestId } = render(<HiddenTitlesScreen />);

    fireEvent.press(getByTestId('hidden-title-unhide-tv-1396'));

    await waitFor(() => expect(mockToastShow).toHaveBeenLastCalledWith('notInterested.saveFailed'));
  });

  it('shows the empty state when nothing is hidden', () => {
    mockState = { items: {}, isLoading: false, error: null };
    const { getByText } = render(<HiddenTitlesScreen />);

    expect(getByText('notInterested.emptyTitle')).toBeTruthy();
  });

  it('offers a retry when loading failed and nothing is cached', () => {
    mockState = { items: {}, isLoading: false, error: new Error('offline') };
    const { getByTestId } = render(<HiddenTitlesScreen />);

    fireEvent.press(getByTestId('hidden-titles-retry'));

    expect(mockRefetch).toHaveBeenCalled();
  });

  it('still lists cached titles when a refresh failed', () => {
    mockState = { ...mockState, error: new Error('offline') };
    const { getByText, queryByTestId } = render(<HiddenTitlesScreen />);

    expect(getByText('The Matrix')).toBeTruthy();
    expect(queryByTestId('hidden-titles-retry')).toBeNull();
  });
});
