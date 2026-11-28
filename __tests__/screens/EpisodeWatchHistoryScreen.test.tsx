import { fireEvent, render, waitFor } from '@testing-library/react-native';
import React from 'react';
import { Alert } from 'react-native';

const mockDeleteWatch = jest.fn();
const mockEditWatch = jest.fn();
const mockToastShow = jest.fn();
const mockUseEpisodeWatches = jest.fn();
const mockUseEpisodeWatchActions = jest.fn();
let mockParams: Record<string, string> = {};

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en-US' } }),
}));

jest.mock('expo-router', () => {
  const { Text } = require('react-native');
  return {
    useLocalSearchParams: () => mockParams,
    Stack: { Screen: ({ options }: any) => <Text testID="header-title">{options.title}</Text> },
  };
});

jest.mock('@/src/hooks/useEpisodeRewatches', () => ({
  useEpisodeWatches: (...args: unknown[]) => mockUseEpisodeWatches(...args),
  useEpisodeWatchActions: (...args: unknown[]) => mockUseEpisodeWatchActions(...args),
}));

jest.mock('react-native-gesture-handler', () => {
  const { Pressable, View } = require('react-native');
  return { GestureHandlerRootView: View, Pressable };
});

jest.mock('@/src/components/CustomDatePicker', () => ({ CustomDatePicker: () => null }));

jest.mock('@/src/components/ui/FullScreenLoading', () => {
  const { Text } = require('react-native');
  return { FullScreenLoading: () => <Text>loading</Text> };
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

import EpisodeWatchHistoryScreen from '@/src/screens/EpisodeWatchHistoryScreen';

const confirmLastAlert = () => {
  const buttons = (Alert.alert as jest.Mock).mock.calls.at(-1)[2];
  buttons.find((button: any) => button.style === 'destructive').onPress();
};

describe('EpisodeWatchHistoryScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    mockParams = { id: '42', seasonNum: '1', episodeNum: '2', title: 'Soap S1E2' };
    mockUseEpisodeWatches.mockReturnValue({
      watches: [
        { id: 'w1', watchedAt: new Date('2026-03-01T12:00:00Z').getTime() },
        { id: 'first', watchedAt: new Date('2026-01-01T12:00:00Z').getTime() },
      ],
      count: 2,
      isLoading: false,
    });
    mockUseEpisodeWatchActions.mockReturnValue({
      deleteWatch: mockDeleteWatch.mockResolvedValue(undefined),
      editWatch: mockEditWatch.mockResolvedValue(undefined),
    });
  });

  it("lists the episode's watches, numbered oldest first, under the show and code", () => {
    const { getByTestId, getByText } = render(<EpisodeWatchHistoryScreen />);

    expect(mockUseEpisodeWatches).toHaveBeenCalledWith(42, 1, 2);
    expect(getByTestId('header-title').props.children).toBe('Soap S1E2 • watched.watchHistory');
    expect(getByText('2nd watched.watch')).toBeTruthy();
    expect(getByText('1st watched.watch')).toBeTruthy();
  });

  it('deletes a watch after the usual confirmation', async () => {
    const { getAllByLabelText } = render(<EpisodeWatchHistoryScreen />);

    fireEvent.press(getAllByLabelText('common.delete')[0]);
    expect((Alert.alert as jest.Mock).mock.calls[0][1]).toBe('watched.deleteWatchConfirm');
    confirmLastAlert();

    await waitFor(() => expect(mockDeleteWatch).toHaveBeenCalledWith('w1'));
  });

  it('warns that deleting the only watch unwatches the episode', () => {
    mockUseEpisodeWatches.mockReturnValue({
      watches: [{ id: 'first', watchedAt: 100 }],
      count: 1,
      isLoading: false,
    });
    const { getByLabelText } = render(<EpisodeWatchHistoryScreen />);

    fireEvent.press(getByLabelText('common.delete'));

    expect((Alert.alert as jest.Mock).mock.calls[0][1]).toBe(
      'watched.deleteOnlyEpisodeWatchConfirm'
    );
  });

  it('says so when a change could not be saved', async () => {
    mockDeleteWatch.mockRejectedValue(new Error('offline'));
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const { getAllByLabelText } = render(<EpisodeWatchHistoryScreen />);

    fireEvent.press(getAllByLabelText('common.delete')[0]);
    confirmLastAlert();

    await waitFor(() => expect(mockToastShow).toHaveBeenCalledWith('errors.saveFailed'));
  });

  it('reads nothing for a broken link', () => {
    mockParams = { id: 'abc', seasonNum: '1', episodeNum: '2' };
    render(<EpisodeWatchHistoryScreen />);

    expect(mockUseEpisodeWatches).toHaveBeenCalledWith(0, 1, 2);
  });
});
