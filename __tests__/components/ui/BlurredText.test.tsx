import { BlurredText } from '@/src/components/ui/BlurredText';
import { fireEvent, render } from '@testing-library/react-native';
import React from 'react';

jest.mock('@/src/context/AccentColorProvider', () => ({
  useAccentColor: () => ({ accentColor: '#E50914' }),
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

describe('BlurredText', () => {
  it('covers the text and reveals it on tap by itself', () => {
    const { getByLabelText, queryByText } = render(
      <BlurredText text="Walter dies." isBlurred testID="summary" />
    );

    expect(queryByText('media.tapToRevealPlot')).toBeTruthy();
    fireEvent.press(getByLabelText('media.tapToRevealPlot'));
    expect(queryByText('media.tapToRevealPlot')).toBeNull();
  });

  it('keeps covered text away from screen readers', () => {
    const { getAllByText } = render(<BlurredText text="Walter dies." isBlurred />);

    const visible = getAllByText('Walter dies.', { includeHiddenElements: true }).find(
      (node) =>
        node.props.importantForAccessibility === 'no-hide-descendants' &&
        node.props.accessibilityElementsHidden === true &&
        node.props.onTextLayout === undefined
    );
    expect(visible).toBeTruthy();
  });

  it('can be revealed from outside and reports taps', () => {
    const onReveal = jest.fn();
    const { getByLabelText, queryByText, rerender } = render(
      <BlurredText
        text="Walter dies."
        isBlurred
        revealed={false}
        onReveal={onReveal}
        hint="Tap to reveal"
      />
    );

    fireEvent.press(getByLabelText('Tap to reveal'));
    expect(onReveal).toHaveBeenCalledTimes(1);

    rerender(
      <BlurredText
        text="Walter dies."
        isBlurred
        revealed
        onReveal={onReveal}
        hint="Tap to reveal"
      />
    );
    expect(queryByText('Tap to reveal')).toBeNull();
  });
});
