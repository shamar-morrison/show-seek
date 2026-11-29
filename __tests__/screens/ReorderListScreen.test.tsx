import { CUSTOM_ORDER_SORT_STATE } from '@/src/components/MediaSortModal';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React from 'react';

let mockGridProps: any = null;
let mockMoveActions: any[] = [];
const mockPresentMoveSheet = jest.fn();
const mockUpdatePositions = jest.fn();
const mockRememberListSort = jest.fn();
const mockToastShow = jest.fn();
let mockLists: any[] = [];

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: any) => (options?.name ? `${key}:${options.name}` : key),
  }),
}));
// The slide-in reports its end straight away unless a test holds it back.
let mockTransitionEnds = true;
jest.mock('expo-router', () => ({
  Stack: { Screen: () => null },
  useLocalSearchParams: () => ({ id: 'top' }),
  useNavigation: () => ({
    addListener: (_event: string, callback: () => void) => {
      if (mockTransitionEnds) callback();
      return () => {};
    },
  }),
}));
jest.mock('expo-image', () => ({ Image: 'Image' }));
jest.mock('@hugeicons/react-native', () => ({ HugeiconsIcon: () => null }));
jest.mock('@/src/context/auth', () => ({ useAuth: () => ({ user: { uid: 'user-1' } }) }));
// Reads the same cache entry as the real hook, so the screen's instant updates show.
jest.mock('@/src/hooks/useLists', () => ({
  useLists: () => {
    const { useQuery } = require('@tanstack/react-query');
    return useQuery({
      queryKey: ['lists', 'user-1'],
      queryFn: async () => mockLists,
      staleTime: Infinity,
    });
  },
}));
jest.mock('@/src/hooks/usePosterOverrides', () => ({
  usePosterOverrides: () => ({ resolvePosterPath: (_t: string, _i: number, path: string) => path }),
}));
jest.mock('@/src/hooks/useRememberedListSort', () => ({
  rememberListSort: (...args: unknown[]) => mockRememberListSort(...args),
}));
jest.mock('@/src/services/ListService', () => ({
  listService: {
    updateListItemPositions: (...args: unknown[]) => mockUpdatePositions(...args),
  },
}));
jest.mock('@/src/components/ListActionsModal', () => {
  const React = require('react');
  const Modal = React.forwardRef((props: any, ref: any) => {
    mockMoveActions = props.actions;
    React.useImperativeHandle(ref, () => ({ present: mockPresentMoveSheet, dismiss: jest.fn() }));
    return null;
  });
  Modal.displayName = 'ListActionsModal';
  return { __esModule: true, default: Modal };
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
jest.mock('react-native-reanimated', () => {
  const React = require('react');
  const { ScrollView } = require('react-native');
  return {
    __esModule: true,
    default: { ScrollView },
    useAnimatedRef: () => React.createRef(),
  };
});
jest.mock('react-native-sortables', () => {
  const React = require('react');
  const { View } = require('react-native');
  const Grid = (props: any) => {
    mockGridProps = props;
    return (
      <View testID="sortable-grid">
        {props.data.map((item: any, index: number) => (
          <React.Fragment key={props.keyExtractor(item)}>
            {props.renderItem({ item, index })}
          </React.Fragment>
        ))}
      </View>
    );
  };
  const Handle = ({ children }: any) => children;
  return { __esModule: true, default: { Grid, Handle } };
});
jest.mock('@shopify/flash-list', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    FlashList: (props: any) => (
      <View testID={props.testID}>
        {props.data.map((item: any, index: number) => (
          <React.Fragment key={props.keyExtractor(item)}>
            {props.renderItem({ item, index })}
          </React.Fragment>
        ))}
      </View>
    ),
  };
});

import ReorderListScreen from '@/src/screens/ReorderListScreen';
import { setReorderBaseline } from '@/src/screens/reorderBaseline';

const movie = (id: number, addedAt: number, position?: number) => ({
  id,
  title: `Movie ${id}`,
  poster_path: `/p${id}.jpg`,
  media_type: 'movie',
  vote_average: 7,
  release_date: '2020-01-01',
  addedAt,
  ...(position === undefined ? {} : { position }),
});

const listWith = (items: any[], extra: Record<string, unknown> = {}) => ({
  id: 'top',
  name: 'Top Horror',
  createdAt: 1,
  items: Object.fromEntries(items.map((item) => [`movie-${item.id}`, item])),
  ...extra,
});

const renderScreen = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(['lists', 'user-1'], mockLists);
  const utils = render(
    <QueryClientProvider client={client}>
      <ReorderListScreen />
    </QueryClientProvider>
  );
  return { ...utils, client };
};

const rowTitles = (utils: ReturnType<typeof render>) =>
  utils
    .getAllByTestId('reorder-row')
    .map((row) => row.findAllByType('Text' as never)[1].props.children);

describe('ReorderListScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGridProps = null;
    mockUpdatePositions.mockResolvedValue(1);
    mockRememberListSort.mockResolvedValue(undefined);
    mockTransitionEnds = true;
    // Already ordered by hand, unless a test says otherwise.
    mockLists = [listWith([movie(1, 100, 10), movie(2, 200, 20), movie(3, 300, 30)])];
  });

  it('shows the list in custom order with drag handles', () => {
    mockLists = [listWith([movie(1, 100), movie(2, 200, 50), movie(3, 300)])];
    const utils = renderScreen();

    expect(rowTitles(utils)).toEqual(['Movie 2', 'Movie 1', 'Movie 3']);
    expect(utils.getAllByTestId('reorder-row-handle')).toHaveLength(3);
    expect(utils.getByText('library.reorderHint')).toBeTruthy();
  });

  it('saves only the moved item after a drag, and opens the list in custom order from now on', async () => {
    const utils = renderScreen();

    act(() => mockGridProps.onDragEnd({ fromIndex: 2, toIndex: 0 }));

    await waitFor(() => expect(rowTitles(utils)).toEqual(['Movie 3', 'Movie 1', 'Movie 2']));
    await waitFor(() =>
      expect(mockUpdatePositions).toHaveBeenCalledWith('top', [
        { storedKey: 'movie-3', page: 0, position: 10 - 1000 },
      ])
    );
    expect(mockRememberListSort).toHaveBeenCalledWith('top', CUSTOM_ORDER_SORT_STATE);
  });

  it('writes to the stored key and page of each item', async () => {
    mockLists = [
      listWith([movie(1, 100, 10), movie(2, 200, 20)], {
        storedItemKeys: { 'movie-2': '2' },
        overflowItemPages: { 'movie-2': 3 },
      }),
    ];
    renderScreen();

    act(() => mockGridProps.onDragEnd({ fromIndex: 1, toIndex: 0 }));

    await waitFor(() =>
      expect(mockUpdatePositions).toHaveBeenCalledWith('top', [
        { storedKey: '2', page: 3, position: 10 - 1000 },
      ])
    );
  });

  it('puts the old order back and says so when saving fails', async () => {
    mockUpdatePositions.mockRejectedValue(new Error('offline'));
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const utils = renderScreen();

    act(() => mockGridProps.onDragEnd({ fromIndex: 2, toIndex: 0 }));

    await waitFor(() => expect(mockToastShow).toHaveBeenCalledWith('library.reorderFailed'));
    expect(rowTitles(utils)).toEqual(['Movie 1', 'Movie 2', 'Movie 3']);
  });

  it('moves a tapped title to the top or bottom', async () => {
    const utils = renderScreen();

    fireEvent.press(utils.getAllByTestId('reorder-row-move')[1]);
    expect(mockPresentMoveSheet).toHaveBeenCalled();
    const bottom = mockMoveActions.find((action) => action.id === 'bottom');
    act(() => bottom.onPress());

    await waitFor(() => expect(rowTitles(utils)).toEqual(['Movie 1', 'Movie 3', 'Movie 2']));
    expect(mockMoveActions.find((action) => action.id === 'bottom').disabled).toBe(true);
  });

  it('moves a title to a typed position', async () => {
    const utils = renderScreen();

    fireEvent.press(utils.getAllByTestId('reorder-row-move')[0]);
    act(() => mockMoveActions.find((action) => action.id === 'position').onPress());
    fireEvent.changeText(utils.getByTestId('reorder-position-input'), '3');
    fireEvent.press(utils.getByTestId('reorder-position-move'));

    await waitFor(() => expect(rowTitles(utils)).toEqual(['Movie 2', 'Movie 3', 'Movie 1']));
  });

  it('refuses a position outside the list', () => {
    const utils = renderScreen();

    fireEvent.press(utils.getAllByTestId('reorder-row-move')[0]);
    act(() => mockMoveActions.find((action) => action.id === 'position').onPress());
    fireEvent.changeText(utils.getByTestId('reorder-position-input'), '9');

    expect(utils.getByTestId('reorder-position-move').props.accessibilityState.disabled).toBe(true);
  });

  it('shows light placeholders until the screen has slid in', () => {
    mockTransitionEnds = false;
    const utils = renderScreen();

    expect(utils.getByTestId('reorder-placeholder')).toBeTruthy();
    expect(utils.queryAllByTestId('reorder-row')).toHaveLength(0);
  });

  describe('a list never ordered by hand', () => {
    beforeEach(() => {
      mockLists = [listWith([movie(1, 100), movie(2, 200), movie(3, 300)])];
    });

    it('starts from the order its screen showed, with items it left out after', () => {
      setReorderBaseline('top', ['movie-2', 'movie-1']);
      const utils = renderScreen();

      expect(rowTitles(utils)).toEqual(['Movie 2', 'Movie 1', 'Movie 3']);
    });

    it('falls back to newest first without one', () => {
      setReorderBaseline('top', []);
      const utils = renderScreen();

      expect(rowTitles(utils)).toEqual(['Movie 3', 'Movie 2', 'Movie 1']);
    });

    it('saves the whole shown order on the first move', async () => {
      setReorderBaseline('top', ['movie-3', 'movie-2', 'movie-1']);
      const utils = renderScreen();

      act(() => mockGridProps.onDragEnd({ fromIndex: 2, toIndex: 0 }));

      await waitFor(() => expect(rowTitles(utils)).toEqual(['Movie 1', 'Movie 3', 'Movie 2']));
      await waitFor(() =>
        expect(mockUpdatePositions).toHaveBeenCalledWith('top', [
          { storedKey: 'movie-1', page: 0, position: 0 },
          { storedKey: 'movie-3', page: 0, position: 1000 },
          { storedKey: 'movie-2', page: 0, position: 2000 },
        ])
      );
    });
  });

  it('uses a plain fast list with "Move to…" for lists too long to drag', () => {
    mockLists = [listWith(Array.from({ length: 101 }, (_, index) => movie(index + 1, index)))];
    const utils = renderScreen();

    expect(utils.getByTestId('reorder-long-list')).toBeTruthy();
    expect(utils.queryByTestId('sortable-grid')).toBeNull();
    expect(utils.queryAllByTestId('reorder-row-handle')).toHaveLength(0);
    expect(utils.getByText('library.reorderLongHint')).toBeTruthy();
  });
});
