import Toast, { ToastRef } from '@/src/components/ui/Toast';
import { act, fireEvent, render } from '@testing-library/react-native';
import React, { createRef } from 'react';

describe('Toast', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('shows a plain message that never takes touches', () => {
    const ref = createRef<ToastRef>();
    const { getByText, queryByTestId, UNSAFE_root } = render(<Toast ref={ref} />);

    act(() => ref.current?.show('Saved'));

    expect(getByText('Saved')).toBeTruthy();
    expect(queryByTestId('toast-action')).toBeNull();
    const container = UNSAFE_root.findAll(
      (node: { props: { pointerEvents?: string } }) => node.props.pointerEvents !== undefined
    )[0];
    expect(container.props.pointerEvents).toBe('none');
  });

  it('still accepts a duration as the second argument', () => {
    const ref = createRef<ToastRef>();
    const { getByText } = render(<Toast ref={ref} />);

    act(() => ref.current?.show('Saved', 500));

    expect(getByText('Saved')).toBeTruthy();
  });

  it('runs the action and hides the toast when its button is pressed', () => {
    const ref = createRef<ToastRef>();
    const onUndo = jest.fn();
    const { getByTestId, getByText, queryByText } = render(<Toast ref={ref} />);

    act(() =>
      ref.current?.show('Hidden from recommendations', {
        action: { label: 'Undo', onPress: onUndo },
      })
    );

    expect(getByText('Undo')).toBeTruthy();
    fireEvent.press(getByTestId('toast-action'));

    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(queryByText('Hidden from recommendations')).toBeNull();
  });

  it('replaces a toast that is still showing without the old one hiding the new one', () => {
    const ref = createRef<ToastRef>();
    const { getByText, queryByText } = render(<Toast ref={ref} />);

    act(() => ref.current?.show('First'));
    act(() => ref.current?.show('Second', { action: { label: 'Undo', onPress: jest.fn() } }));

    expect(queryByText('First')).toBeNull();
    expect(getByText('Second')).toBeTruthy();
    expect(getByText('Undo')).toBeTruthy();
  });
});
