import { useEffect, useRef } from 'react';

interface UseAutoLoadFilteredPagesOptions {
  /** Titles left on screen after filtering. */
  visibleCount: number;
  /** Pages loaded so far. */
  loadedPageCount: number;
  hasNextPage: boolean;
  isFetching: boolean;
  fetchNextPage: () => void;
  /** Changes whenever the list itself changes (filters, tab, region), restarting the count. */
  resetKey: string;
  /** Fewer visible titles than this can't fill the screen. */
  minVisible?: number;
  /** Most pages to load in a row without the list growing enough to fill the screen. */
  maxAutoPages?: number;
}

/**
 * Loads more pages when filtering (hidden, watched or unreleased titles) leaves an infinite list
 * stuck: too short to scroll, or a newly loaded page that added nothing visible, so the list
 * never reaches its end again to ask for more. Stops after `maxAutoPages` loads in a row so a
 * heavily filtered list can't page through TMDB on its own.
 */
export function useAutoLoadFilteredPages({
  visibleCount,
  loadedPageCount,
  hasNextPage,
  isFetching,
  fetchNextPage,
  resetKey,
  minVisible = 12,
  maxAutoPages = 3,
}: UseAutoLoadFilteredPagesOptions) {
  const autoLoadsRef = useRef(0);
  const lastPageCountRef = useRef(0);
  const lastVisibleCountRef = useRef(0);

  useEffect(() => {
    autoLoadsRef.current = 0;
    lastPageCountRef.current = 0;
    lastVisibleCountRef.current = 0;
  }, [resetKey]);

  useEffect(() => {
    if (!hasNextPage || isFetching || loadedPageCount === 0) return;

    const isNewPage = loadedPageCount !== lastPageCountRef.current;
    const grew = visibleCount > lastVisibleCountRef.current;
    if (isNewPage) {
      lastPageCountRef.current = loadedPageCount;
      lastVisibleCountRef.current = visibleCount;
    }

    const isShort = visibleCount < minVisible;
    const addedNothing = isNewPage && loadedPageCount > 1 && !grew;

    if (!isShort && !addedNothing) {
      // The list filled the screen again, so a later gap may load on its own once more.
      if (isNewPage) autoLoadsRef.current = 0;
      return;
    }

    if (autoLoadsRef.current >= maxAutoPages) return;
    autoLoadsRef.current += 1;
    fetchNextPage();
  }, [
    fetchNextPage,
    hasNextPage,
    isFetching,
    loadedPageCount,
    maxAutoPages,
    minVisible,
    visibleCount,
  ]);
}
