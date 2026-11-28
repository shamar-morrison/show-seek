import { ShareCard } from '@/src/components/shareCard/ShareCard';
import { getShareCardImageKeys } from '@/src/components/shareCard/shareCardImages';
import type {
  ListShareCardData,
  ListShareCardItem,
  ShareCardFormat,
} from '@/src/components/shareCard/shareCardTypes';
import { act, fireEvent, render } from '@testing-library/react-native';
import React from 'react';

jest.mock('expo-image', () => ({ Image: 'Image' }));
jest.mock('@hugeicons/react-native', () => ({ HugeiconsIcon: () => null }));

const entry = (index: number, overrides: Partial<ListShareCardItem> = {}): ListShareCardItem => ({
  title: `Title ${index}`,
  posterPath: `/poster-${index}.jpg`,
  textLine: `Title ${index}`,
  ...overrides,
});

const list = (count: number, overrides: Partial<ListShareCardData> = {}): ListShareCardData => ({
  kind: 'list',
  listName: 'Top Horror',
  itemCount: count,
  posterPaths: ['/poster-1.jpg'],
  items: Array.from({ length: Math.min(count, 100) }, (_, index) => entry(index + 1)),
  ...overrides,
});

const DIMENSIONS: Record<ShareCardFormat, { width: number; height: number }> = {
  portrait: { width: 936, height: 1300 },
  square: { width: 952, height: 600 },
  landscape: { width: 1100, height: 780 },
};

/** Renders the card and gives the grid its measured room, as a device would. */
const renderGrid = (
  data: ListShareCardData,
  format: ShareCardFormat = 'portrait',
  props: Partial<React.ComponentProps<typeof ShareCard>> = {}
) => {
  const utils = render(
    <ShareCard data={data} format={format} identity={null} cardStyle="grid" {...props} />
  );
  act(() => {
    fireEvent(utils.getByTestId('share-card-grid'), 'layout', {
      nativeEvent: { layout: DIMENSIONS[format] },
    });
  });
  return utils;
};

const tileRowSizes = (utils: ReturnType<typeof render>) =>
  utils
    .getByTestId('share-card-grid')
    .children.map((row: any) => row.props.children.length as number);

describe('List card Grid style', () => {
  it.each([
    ['portrait', 9, [3, 3, 3]],
    ['square', 6, [3, 3]],
    ['landscape', 8, [4, 4]],
  ] as const)('%s shows %i posters in order with rank numbers', (format, count, rows) => {
    const utils = renderGrid(list(count), format);

    expect(utils.getAllByTestId('share-card-grid-tile')).toHaveLength(count);
    expect(tileRowSizes(utils)).toEqual(rows);
    expect(utils.getAllByTestId('share-card-grid-rank')).toHaveLength(count);
    expect(utils.getByText('1')).toBeTruthy();
    expect(utils.getByText(String(count))).toBeTruthy();
    expect(utils.getByTestId('share-card-title')).toHaveTextContent('Top Horror');
    expect(utils.getByText(`${count} items`)).toBeTruthy();
  });

  it('covers the last tile with how many more the list holds', () => {
    const utils = renderGrid(list(21));

    expect(utils.getAllByTestId('share-card-grid-tile')).toHaveLength(9);
    expect(utils.getByTestId('share-card-grid-more')).toHaveTextContent('+13more');
  });

  it.each([
    [1, [1]],
    [2, [2]],
    [3, [3]],
    [4, [2, 2]],
    [5, [3, 2]],
  ])('gives %i items fewer, bigger columns', (count, rows) => {
    const utils = renderGrid(list(count));

    expect(tileRowSizes(utils)).toEqual(rows);
    expect(utils.queryByTestId('share-card-grid-more')).toBeNull();
  });

  it('leaves the numbers off when turned off', () => {
    const utils = renderGrid(list(4), 'portrait', { showRankNumbers: false });

    expect(utils.queryAllByTestId('share-card-grid-rank')).toHaveLength(0);
  });

  it('keeps the title readable when an entry has no poster, and labels episodes', () => {
    const utils = renderGrid(
      list(2, {
        items: [entry(1, { posterPath: null }), entry(2, { title: 'Severance', label: 'S2E5' })],
      })
    );

    const [first] = utils.getAllByTestId('share-card-grid-tile');
    expect(first.findAllByType('Image' as never)).toHaveLength(0);
    expect(utils.getByText('Title 1')).toBeTruthy();
    expect(utils.getByText('S2E5')).toBeTruthy();
  });

  it('sizes tiles to fit both the width and the height it has', () => {
    const utils = renderGrid(list(9));

    const { width, height } = utils.getAllByTestId('share-card-grid-tile')[0].props.style[1];
    // 3 rows in 1300 high with 28 gaps limits the height; the width follows the poster shape.
    expect(height).toBeLessThanOrEqual((1300 - 2 * 28) / 3);
    expect(width * 3 + 2 * 28).toBeLessThanOrEqual(936);
    expect(Math.abs(width / height - 2 / 3)).toBeLessThan(0.01);
  });

  it('waits for every grid poster before the card can be captured', () => {
    const keys = getShareCardImageKeys(
      list(10, { items: [entry(1), entry(2, { posterPath: null }), entry(3)] }),
      'portrait',
      null,
      'grid'
    );

    expect(keys).toEqual(
      expect.arrayContaining([
        expect.stringContaining('/poster-1.jpg'),
        expect.stringContaining('/poster-3.jpg'),
      ])
    );
    expect(keys.some((key) => key.includes('/poster-2.jpg'))).toBe(false);
  });

  it('reports each poster once it loads', () => {
    const onImageSettled = jest.fn();
    const utils = renderGrid(list(2), 'portrait', { onImageSettled });

    utils.getAllByTestId('share-card-grid-tile').forEach((tile) => {
      tile.findByType('Image' as never).props.onLoadEnd();
    });

    expect(onImageSettled).toHaveBeenCalledWith(expect.stringContaining('/poster-1.jpg'));
    expect(onImageSettled).toHaveBeenCalledWith(expect.stringContaining('/poster-2.jpg'));
  });

  it('draws other cards in the classic style if asked for Grid', () => {
    const utils = render(
      <ShareCard
        data={{
          kind: 'title',
          title: 'Alien',
          posterPath: '/alien.jpg',
          backdropPath: null,
          releaseYear: '1979',
          genres: [],
          userRating: 0,
        }}
        format="portrait"
        identity={null}
        cardStyle="grid"
      />
    );

    expect(utils.queryByTestId('share-card-grid')).toBeNull();
    expect(utils.getByTestId('share-card-title')).toHaveTextContent('Alien');
  });
});
