import { fireEvent, render } from '@testing-library/react-native';
import React from 'react';

const mockUseQuery = jest.fn();
const mockRefetch = jest.fn();

jest.mock('@tanstack/react-query', () => ({
  useQuery: (...args: unknown[]) => mockUseQuery(...args),
}));

jest.mock('@/src/context/AccentColorProvider', () => ({
  AccentColorContext: require('react').createContext({ accentColor: '#E50914' }),
  useAccentColor: () => ({
    accentColor: '#E50914',
  }),
}));

jest.mock('@/src/context/RegionProvider', () => ({
  useRegion: () => ({ region: 'CA' }),
}));

jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(),
  ImpactFeedbackStyle: { Light: 'light' },
}));

jest.mock('@/src/components/ui/MediaImage', () => ({
  MediaImage: () => null,
}));

jest.mock('react-native-reanimated', () => {
  const React = require('react');
  const { View } = require('react-native');

  return {
    __esModule: true,
    default: {
      View: ({ children, ...props }: any) => React.createElement(View, props, children),
    },
    FadeInDown: {
      duration: () => ({ delay: () => ({}) }),
    },
  };
});

jest.mock('@shopify/flash-list', () => ({
  FlashList: ({ data = [], renderItem, ...props }: any) => {
    const React = require('react');
    const { View } = require('react-native');

    return React.createElement(
      View,
      { ...props, testID: 'mock-flash-list' },
      data.map((item: any, index: number) =>
        React.createElement(View, { key: index }, renderItem({ item, index }))
      )
    );
  },
}));

import StreamingProvidersStep from '@/src/screens/onboarding/StreamingProvidersStep';

describe('StreamingProvidersStep', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseQuery.mockReturnValue({
      data: [],
      isLoading: false,
      isError: true,
      error: new Error('providers failed'),
      refetch: mockRefetch,
    });
  });

  it('renders an error state and retries the query', () => {
    const { getAllByText, queryByTestId } = render(
      <StreamingProvidersStep selectedProviderIds={[]} onSelect={jest.fn()} />
    );

    expect(getAllByText('Something went wrong').length).toBeGreaterThan(0);
    expect(getAllByText('Retry').length).toBeGreaterThan(0);
    expect(queryByTestId('mock-flash-list')).toBeNull();

    fireEvent.press(getAllByText('Retry')[0]);

    expect(mockRefetch).toHaveBeenCalledTimes(1);
  });

  it('hands the picked services back to the onboarding', () => {
    mockUseQuery.mockReturnValue({
      data: [
        { provider_id: 8, provider_name: 'Netflix', logo_path: '/n.png' },
        { provider_id: 337, provider_name: 'Disney Plus', logo_path: '/d.png' },
      ],
      isLoading: false,
      isError: false,
    });
    const onSelect = jest.fn();
    const { getByLabelText } = render(
      <StreamingProvidersStep selectedProviderIds={[8]} onSelect={onSelect} />
    );

    expect(getByLabelText('Netflix').props.accessibilityState).toEqual({ selected: true });
    fireEvent.press(getByLabelText('Disney Plus'));
    expect(onSelect).toHaveBeenLastCalledWith([8, 337]);
    fireEvent.press(getByLabelText('Netflix'));
    expect(onSelect).toHaveBeenLastCalledWith([]);
    // Services differ by region.
    expect(mockUseQuery.mock.calls[0][0].queryKey).toEqual(['onboarding', 'watchProviders', 'CA']);
  });
});
