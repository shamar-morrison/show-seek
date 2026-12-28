import type { SyncStatus, TraktZipImportUIState } from '@/src/types/trakt';

/**
 * How an import chosen in onboarding is going:
 *
 *   idle     → not started.
 *   running  → the app has to stay open.
 *   syncing  → the server is doing the work, so the user may go on.
 *   imported → something is in the library, so the questions can be skipped.
 *   nothing  → it ended without importing anything.
 */
export type ImportOutcome = 'idle' | 'running' | 'syncing' | 'imported' | 'nothing';

/** The outcome that decides how the user can go on when two imports are under way. */
const OUTCOMES_BY_PRIORITY: ImportOutcome[] = ['running', 'imported', 'syncing', 'nothing', 'idle'];

export const getLeadingOutcome = (outcomes: ImportOutcome[]): ImportOutcome =>
  OUTCOMES_BY_PRIORITY.find((outcome) => outcomes.includes(outcome)) ?? 'idle';

interface ImportStats {
  imported: object;
  skipped: object;
}

/** Skipped because ShowSeek has it already, e.g. from a run that was cut short. */
const ALREADY_IN_LIBRARY_REASONS = [
  'already_tracked_episode',
  'already_tracked_movie',
  'existing_rating',
];

const hasAnyCount = (counts: object | null | undefined): boolean =>
  Object.values(counts ?? {}).some((count) => Number(count) > 0);

/** A partly finished import counts as well: what did arrive is in the library. */
export function getFileImportOutcome(
  status: 'running' | 'failed' | 'success',
  stats: ImportStats | null
): ImportOutcome {
  if (status === 'running') return 'running';
  if (!stats) return 'nothing';

  const skipped = stats.skipped as Record<string, number | undefined>;
  return hasAnyCount(stats.imported) ||
    ALREADY_IN_LIBRARY_REASONS.some((reason) => (skipped[reason] ?? 0) > 0)
    ? 'imported'
    : 'nothing';
}

interface TraktImportState {
  isSyncing: boolean;
  syncStatus: SyncStatus | null;
  zipImportUiState: TraktZipImportUIState;
  /** The server's progress document. Null until the server has taken over the ZIP. */
  zipImportDoc: { stats?: object | null } | null;
}

export function getTraktImportOutcome({
  isSyncing,
  syncStatus,
  zipImportUiState,
  zipImportDoc,
}: TraktImportState): ImportOutcome {
  if (zipImportUiState === 'uploading') return 'running';
  // Until the server confirms it has the work, it may still be refused. The user can leave
  // then too (a lost connection must not keep them here), but it doesn't count as an import.
  if (zipImportUiState === 'processing') return zipImportDoc ? 'syncing' : 'idle';
  if (isSyncing) return syncStatus?.runId ? 'syncing' : 'idle';

  const hasZipItems = zipImportUiState === 'completed' && hasAnyCount(zipImportDoc?.stats);
  const hasSyncedItems = syncStatus?.status === 'completed' && hasAnyCount(syncStatus.itemsSynced);
  if (hasZipItems || hasSyncedItems) return 'imported';

  const hasEnded =
    zipImportUiState !== 'idle' ||
    syncStatus?.status === 'completed' ||
    syncStatus?.status === 'failed';
  return hasEnded ? 'nothing' : 'idle';
}
