import {
  buildEpisodeSpoilerKey,
  getSpoilerSafeEpisodeTitle,
  isEpisodeSpoiler,
  isSeasonSummarySpoiler,
} from '@/src/utils/episodeSpoilers';

const t = ((key: string, options?: { number?: number }) =>
  key === 'media.episodeNumber' ? `Episode ${options?.number}` : key) as any;

const watched = { '1_1': {}, '1_2': {}, '2_1': {} };

describe('episodeSpoilers', () => {
  it('keys episodes the way episode tracking stores them', () => {
    expect(buildEpisodeSpoilerKey(2, 5)).toBe('2_5');
  });

  describe('isEpisodeSpoiler', () => {
    it('hides unwatched episodes only when protection is on', () => {
      expect(isEpisodeSpoiler(true, watched, 1, 3)).toBe(true);
      expect(isEpisodeSpoiler(true, watched, 1, 2)).toBe(false);
      expect(isEpisodeSpoiler(false, watched, 1, 3)).toBe(false);
    });

    it('hides everything while watched data is still loading', () => {
      expect(isEpisodeSpoiler(true, undefined, 1, 1)).toBe(true);
      expect(isEpisodeSpoiler(true, null, 1, 1)).toBe(true);
    });

    it('treats specials (season 0) like any other season', () => {
      expect(isEpisodeSpoiler(true, { '0_1': {} }, 0, 1)).toBe(false);
      expect(isEpisodeSpoiler(true, { '0_1': {} }, 0, 2)).toBe(true);
    });
  });

  describe('isSeasonSummarySpoiler', () => {
    it('shows a season summary once every aired episode is watched', () => {
      expect(isSeasonSummarySpoiler(true, watched, 1, [1, 2])).toBe(false);
      expect(isSeasonSummarySpoiler(true, watched, 1, [1, 2, 3])).toBe(true);
    });

    it('hides a season with nothing aired yet, and nothing when protection is off', () => {
      expect(isSeasonSummarySpoiler(true, watched, 3, [])).toBe(true);
      expect(isSeasonSummarySpoiler(false, watched, 3, [])).toBe(false);
    });
  });

  describe('getSpoilerSafeEpisodeTitle', () => {
    it('swaps a hidden title for its episode number', () => {
      expect(getSpoilerSafeEpisodeTitle('Ozymandias', 14, true, t)).toBe('Episode 14');
      expect(getSpoilerSafeEpisodeTitle('Ozymandias', 14, false, t)).toBe('Ozymandias');
    });

    it('falls back to the episode number when there is no title', () => {
      expect(getSpoilerSafeEpisodeTitle('', 3, false, t)).toBe('Episode 3');
      expect(getSpoilerSafeEpisodeTitle(null, 3, false, t)).toBe('Episode 3');
    });
  });
});
