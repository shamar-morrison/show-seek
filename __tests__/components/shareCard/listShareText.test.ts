import { buildListShareText } from '@/src/components/shareCard/shareCardContent';
import type { ListShareCardData } from '@/src/components/shareCard/shareCardTypes';

const t = ((key: string, options?: { count?: number }) =>
  key === 'shareCard.andMore' ? `…and ${options?.count} more` : key) as never;

const list = (overrides: Partial<ListShareCardData> = {}): ListShareCardData => ({
  kind: 'list',
  listName: 'Top Horror',
  itemCount: 2,
  posterPaths: [],
  items: [
    { title: 'Alien', posterPath: null, textLine: 'Alien (1979)' },
    { title: 'Severance', posterPath: null, label: 'S2E5', textLine: 'S2E5 · Severance' },
  ],
  ...overrides,
});

describe('buildListShareText', () => {
  it('numbers the entries under the list name', () => {
    expect(buildListShareText(list(), t)).toBe(
      ['Top Horror', '', '1. Alien (1979)', '2. S2E5 · Severance', '', 'shareCard.caption'].join(
        '\n'
      )
    );
  });

  it('says how many entries were left out', () => {
    expect(buildListShareText(list({ itemCount: 414 }), t)).toContain('…and 412 more');
  });
});
