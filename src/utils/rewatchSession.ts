/** Rewatch session rules, shared with the functions. See docs/season-rewatch-plan.md. */
export {
  countsInRewatchSession,
  getRewatchSessionEpisodeKeys,
  getRewatchSessionProgress,
  getRewatchSessionWatch,
  hasWatchedEpisodesInRewatchScope,
  isInRewatchSessionScope,
  sanitizeRewatchSession,
  type RewatchSession,
  type RewatchSessionProgress,
} from '@/functions/src/shared/rewatchSession';
