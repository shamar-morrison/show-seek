import { useAutoLoadFilteredPages } from '@/src/hooks/useAutoLoadFilteredPages';
import { renderHook } from '@testing-library/react-native';

type Props = Parameters<typeof useAutoLoadFilteredPages>[0];

const fetchNextPage = jest.fn();

const baseProps = (overrides: Partial<Props> = {}): Props => ({
  visibleCount: 20,
  loadedPageCount: 1,
  hasNextPage: true,
  isFetching: false,
  fetchNextPage,
  resetKey: 'movie',
  ...overrides,
});

describe('useAutoLoadFilteredPages', () => {
  beforeEach(() => {
    fetchNextPage.mockClear();
  });

  it('does nothing when the first page fills the screen', () => {
    renderHook(() => useAutoLoadFilteredPages(baseProps()));

    expect(fetchNextPage).not.toHaveBeenCalled();
  });

  it('loads the next page when filtering leaves too few titles to scroll', () => {
    renderHook(() => useAutoLoadFilteredPages(baseProps({ visibleCount: 4 })));

    expect(fetchNextPage).toHaveBeenCalledTimes(1);
  });

  it('waits while a page is loading and stops when there are no more pages', () => {
    const { rerender } = renderHook((props: Props) => useAutoLoadFilteredPages(props), {
      initialProps: baseProps({ visibleCount: 4, isFetching: true }),
    });
    expect(fetchNextPage).not.toHaveBeenCalled();

    rerender(baseProps({ visibleCount: 4, hasNextPage: false }));
    expect(fetchNextPage).not.toHaveBeenCalled();
  });

  it('loads on when a new page adds nothing visible, even to a long list', () => {
    const { rerender } = renderHook((props: Props) => useAutoLoadFilteredPages(props), {
      initialProps: baseProps({ visibleCount: 20, loadedPageCount: 1 }),
    });

    rerender(baseProps({ visibleCount: 20, loadedPageCount: 2 }));

    expect(fetchNextPage).toHaveBeenCalledTimes(1);
  });

  it('stops after three loads in a row that do not fill the screen', () => {
    const { rerender } = renderHook((props: Props) => useAutoLoadFilteredPages(props), {
      initialProps: baseProps({ visibleCount: 2, loadedPageCount: 1 }),
    });
    for (let page = 2; page <= 6; page += 1) {
      rerender(baseProps({ visibleCount: 2, loadedPageCount: page, isFetching: true }));
      rerender(baseProps({ visibleCount: 2, loadedPageCount: page }));
    }

    expect(fetchNextPage).toHaveBeenCalledTimes(3);
  });

  it('starts counting again once a page fills the screen', () => {
    const { rerender } = renderHook((props: Props) => useAutoLoadFilteredPages(props), {
      initialProps: baseProps({ visibleCount: 2, loadedPageCount: 1 }),
    });
    rerender(baseProps({ visibleCount: 3, loadedPageCount: 2 }));
    rerender(baseProps({ visibleCount: 4, loadedPageCount: 3 }));
    expect(fetchNextPage).toHaveBeenCalledTimes(3);

    // Page 4 fills the screen, then page 5 adds nothing: loading may resume.
    rerender(baseProps({ visibleCount: 30, loadedPageCount: 4 }));
    rerender(baseProps({ visibleCount: 30, loadedPageCount: 5 }));
    expect(fetchNextPage).toHaveBeenCalledTimes(4);
  });

  it('starts counting again when the list changes', () => {
    const { rerender } = renderHook((props: Props) => useAutoLoadFilteredPages(props), {
      initialProps: baseProps({ visibleCount: 2, loadedPageCount: 1 }),
    });
    rerender(baseProps({ visibleCount: 2, loadedPageCount: 2 }));
    rerender(baseProps({ visibleCount: 2, loadedPageCount: 3 }));
    rerender(baseProps({ visibleCount: 2, loadedPageCount: 4 }));
    expect(fetchNextPage).toHaveBeenCalledTimes(3);

    rerender(baseProps({ visibleCount: 2, loadedPageCount: 1, resetKey: 'tv' }));
    expect(fetchNextPage).toHaveBeenCalledTimes(4);
  });
});
