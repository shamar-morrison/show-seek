import {
  createEmptyFileImportStats,
  mergeFileImportStats,
} from '../../functions/src/shared/fileImport';

describe('mergeFileImportStats', () => {
  it('adds an optional count the running total doesn’t have yet', () => {
    const base = createEmptyFileImportStats();
    const chunk = createEmptyFileImportStats();
    chunk.imported.watchedEpisodes = 3;
    chunk.imported.episodeRewatches = 2;

    const merged = mergeFileImportStats(mergeFileImportStats(base, chunk), chunk);

    expect(merged.imported.episodeRewatches).toBe(4);
    expect(merged.imported.watchedEpisodes).toBe(6);
  });

  it('keeps a count when a later chunk doesn’t report it', () => {
    const base = createEmptyFileImportStats();
    base.imported.episodeRewatches = 5;

    expect(mergeFileImportStats(base, createEmptyFileImportStats()).imported.episodeRewatches).toBe(
      5
    );
  });
});
