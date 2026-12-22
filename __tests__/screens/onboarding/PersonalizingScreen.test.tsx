import { render } from '@testing-library/react-native';
import React from 'react';

jest.mock('react-native-reanimated', () => {
  const React = require('react');
  const { Text, View } = require('react-native');

  return {
    __esModule: true,
    default: {
      View: ({ children, entering, ...props }: any) => React.createElement(View, props, children),
      Text: ({ children, entering, ...props }: any) => React.createElement(Text, props, children),
    },
    Easing: { out: (easing: unknown) => easing, cubic: 'cubic' },
    FadeIn: { duration: () => ({}) },
    useAnimatedStyle: (factory: () => Record<string, unknown>) => factory(),
    useSharedValue: (initial: unknown) => ({ value: initial }),
    withTiming: (toValue: unknown) => toValue,
  };
});

import PersonalizingScreen from '@/src/screens/onboarding/PersonalizingScreen';

describe('PersonalizingScreen', () => {
  it.each([
    [0, 0, 'Curating your lists...'],
    [0.3, 30, 'Personalizing recommendations...'],
    [0.5, 50, 'Setting up your release calendar...'],
    [0.95, 95, 'Fine-tuning your experience...'],
    [1, 100, 'Almost there...'],
  ])('shows the real progress: %s', (progress, percent, phrase) => {
    const { getByRole, getByText } = render(<PersonalizingScreen progress={progress} />);

    expect(getByRole('progressbar').props.accessibilityValue).toEqual({
      min: 0,
      max: 100,
      now: percent,
    });
    expect(getByText(phrase)).toBeTruthy();
  });
});
