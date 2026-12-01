import { renderWithProviders } from '@/__tests__/utils/test-utils';
import React from 'react';

const mockPickerProps: { selectedDate?: Date }[] = [];
jest.mock('@/src/components/CustomDatePicker', () => ({
  CustomDatePicker: (props: { selectedDate?: Date }) => {
    mockPickerProps.push(props);
    return null;
  },
}));

import { RewatchStartDateModal } from '@/src/components/tv/RewatchStartDateModal';

describe('RewatchStartDateModal', () => {
  it("keeps the same date while the start is unchanged, so re-renders don't reset the picker", () => {
    const props = { visible: true, onSelect: jest.fn(), onClose: jest.fn() };
    const { rerender } = renderWithProviders(
      <RewatchStartDateModal {...props} startedAt={1_000} />
    );
    rerender(<RewatchStartDateModal {...props} startedAt={1_000} />);

    const [first, second] = mockPickerProps;
    expect(first.selectedDate?.getTime()).toBe(1_000);
    expect(second.selectedDate).toBe(first.selectedDate);

    rerender(<RewatchStartDateModal {...props} startedAt={2_000} />);
    expect(mockPickerProps[mockPickerProps.length - 1].selectedDate?.getTime()).toBe(2_000);
  });
});
