import { SpoilerImage } from '@/src/components/ui/SpoilerImage';
import { fireEvent, render } from '@testing-library/react-native';
import React from 'react';

jest.mock('expo-image', () => ({ Image: 'Image' }));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => (key === 'spoilers.reveal' ? 'Reveal spoilers' : key),
  }),
}));

const source = { uri: 'https://example.com/still.jpg' };

describe('SpoilerImage', () => {
  it('blurs the image and offers a reveal button while hidden', () => {
    const onReveal = jest.fn();
    const { UNSAFE_getByType, getByLabelText } = render(
      <SpoilerImage source={source} style={{ width: 100, height: 56 }} hidden onReveal={onReveal} />
    );

    expect(UNSAFE_getByType('Image' as any).props.blurRadius).toBe(40);
    fireEvent.press(getByLabelText('Reveal spoilers'));
    expect(onReveal).toHaveBeenCalledTimes(1);
  });

  it('shows the plain image with no cover once revealed', () => {
    const { UNSAFE_getByType, queryByLabelText } = render(
      <SpoilerImage source={source} style={{ width: 100, height: 56 }} hidden={false} />
    );

    expect(UNSAFE_getByType('Image' as any).props.blurRadius).toBeUndefined();
    expect(queryByLabelText('Reveal spoilers')).toBeNull();
  });
});
