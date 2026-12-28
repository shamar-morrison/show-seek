import {
  getFileImportOutcome,
  getLeadingOutcome,
  getTraktImportOutcome,
} from '@/src/utils/importOutcome';
import type { SyncStatus } from '@/src/types/trakt';

describe('getFileImportOutcome', () => {
  const stats = (imported = {}, skipped = {}) => ({ imported, skipped });

  it('counts an import that brought in at least one item, even when it ended early', () => {
    expect(getFileImportOutcome('success', stats({ ratings: 0, episodes: 3 }))).toBe('imported');
    expect(getFileImportOutcome('failed', stats({ movies: 1 }))).toBe('imported');
  });

  it('counts titles that are in the library from an earlier, interrupted run', () => {
    expect(getFileImportOutcome('success', stats({}, { already_tracked_episode: 5 }))).toBe(
      'imported'
    );
  });

  it('does not count a finished import that only skipped things', () => {
    expect(getFileImportOutcome('success', stats({ movies: 0 }, { unresolved: 9 }))).toBe(
      'nothing'
    );
    expect(getFileImportOutcome('failed', null)).toBe('nothing');
  });

  it('is running until it ends', () => {
    expect(getFileImportOutcome('running', stats({ movies: 1 }))).toBe('running');
  });
});

describe('getTraktImportOutcome', () => {
  const trakt = (state: Partial<Parameters<typeof getTraktImportOutcome>[0]> = {}) =>
    getTraktImportOutcome({
      isSyncing: false,
      syncStatus: null,
      zipImportUiState: 'idle',
      zipImportDoc: null,
      ...state,
    });
  const status = (changes: Partial<SyncStatus>): SyncStatus => ({
    connected: true,
    synced: true,
    ...changes,
  });

  it('counts a sync only once the server has taken over', () => {
    expect(trakt({ isSyncing: true })).toBe('idle');
    expect(trakt({ isSyncing: true, syncStatus: status({ runId: 'run-1' }) })).toBe('syncing');
    expect(trakt({ zipImportUiState: 'uploading' })).toBe('running');
    expect(trakt({ zipImportUiState: 'processing' })).toBe('idle');
    expect(trakt({ zipImportUiState: 'processing', zipImportDoc: {} })).toBe('syncing');
  });

  it('counts a finished sync or ZIP import only when it had items', () => {
    const items = { movies: 2 } as SyncStatus['itemsSynced'];
    const noItems = { movies: 0 } as SyncStatus['itemsSynced'];
    expect(trakt({ syncStatus: status({ status: 'completed', itemsSynced: items }) })).toBe(
      'imported'
    );
    expect(trakt({ syncStatus: status({ status: 'completed', itemsSynced: noItems }) })).toBe(
      'nothing'
    );
    expect(trakt({ zipImportUiState: 'completed', zipImportDoc: { stats: { shows: 1 } } })).toBe(
      'imported'
    );
  });

  it('is nothing after a failure and idle before the start', () => {
    expect(trakt({ syncStatus: status({ status: 'failed' }) })).toBe('nothing');
    expect(trakt({ zipImportUiState: 'failed' })).toBe('nothing');
    expect(trakt()).toBe('idle');
  });
});

it('never lets the user leave while a file is importing next to a finished import', () => {
  expect(getLeadingOutcome(['imported', 'running'])).toBe('running');
  expect(getLeadingOutcome(['nothing', 'syncing'])).toBe('syncing');
  expect(getLeadingOutcome([])).toBe('idle');
});
