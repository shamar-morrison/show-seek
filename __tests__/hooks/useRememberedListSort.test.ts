import {
  CUSTOM_ORDER_SORT_STATE,
  DEFAULT_SORT_STATE,
  LIST_SORT_OPTIONS,
  ORDERABLE_LIST_SORT_OPTIONS,
} from '@/src/components/MediaSortModal';
import { rememberListSort, useRememberedListSort } from '@/src/hooks/useRememberedListSort';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, renderHook, waitFor } from '@testing-library/react-native';

describe('useRememberedListSort', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it('opens a list ordered by hand in Custom order, others newest first', () => {
    const ordered = renderHook(() =>
      useRememberedListSort('top', ORDERABLE_LIST_SORT_OPTIONS, true)
    );
    const plain = renderHook(() =>
      useRememberedListSort('other', ORDERABLE_LIST_SORT_OPTIONS, false)
    );

    expect(ordered.result.current.sortState).toEqual(CUSTOM_ORDER_SORT_STATE);
    expect(ordered.result.current.defaultSortState).toEqual(CUSTOM_ORDER_SORT_STATE);
    expect(plain.result.current.sortState).toEqual(DEFAULT_SORT_STATE);
  });

  it('never defaults to Custom order where lists cannot be reordered', () => {
    const { result } = renderHook(() =>
      useRememberedListSort('watchlist', LIST_SORT_OPTIONS, true)
    );

    expect(result.current.sortState).toEqual(DEFAULT_SORT_STATE);
  });

  it('remembers a chosen sort per list', async () => {
    const first = renderHook(() => useRememberedListSort('top', ORDERABLE_LIST_SORT_OPTIONS, true));
    act(() => first.result.current.setSortState({ option: 'alphabetical', direction: 'asc' }));
    first.unmount();

    const reopened = renderHook(() =>
      useRememberedListSort('top', ORDERABLE_LIST_SORT_OPTIONS, true)
    );
    await waitFor(() =>
      expect(reopened.result.current.sortState).toEqual({
        option: 'alphabetical',
        direction: 'asc',
      })
    );

    const otherList = renderHook(() =>
      useRememberedListSort('other', ORDERABLE_LIST_SORT_OPTIONS, false)
    );
    await act(async () => {});
    expect(otherList.result.current.sortState).toEqual(DEFAULT_SORT_STATE);
  });

  it('ignores a saved sort the screen no longer offers', async () => {
    await rememberListSort('watchlist', CUSTOM_ORDER_SORT_STATE);

    const { result } = renderHook(() =>
      useRememberedListSort('watchlist', LIST_SORT_OPTIONS, false)
    );
    await act(async () => {});

    expect(result.current.sortState).toEqual(DEFAULT_SORT_STATE);
  });
});
