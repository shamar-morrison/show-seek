# Undo after quick actions

Branch: `feat/undo-quick-actions`

## What it does

After a quick action that's easy to do by mistake, a toast offers **Undo**. Undo puts back the
exact previous state, including what the action changed on the side (earlier episodes marked,
lists changed, dates).

Decisions:

- Episode ticks (season list and episode page) show Undo only when tapping again can't fix it:
  a mark that also marked earlier episodes or changed lists, and every unwatch (it loses the
  watch date and rewatches). A plain mark stays silent, as now.
- Season "mark all / unmark all" get Undo. Show-wide marking doesn't (it can be hundreds of
  episodes and already shows progress with Cancel).
- Deleting a single watch date, a rating or a note already confirms first, so no Undo.

## What each undo restores

| Action | Undo restores |
| --- | --- |
| Mark episode watched (with extras) | The episode unwatched; earlier episodes it marked unwatched again; the show out of Watching if this tap added it; Should Watch entries it removed, with their original dates |
| Mark episode unwatched | The exact entry (first watch date, runtime) and its rewatches |
| Mark / unmark a season | The same, for every episode the action changed |
| Watch again | The added watch deleted |
| Mark movie watched | The watch deleted; Already Watched, Should Watch and collection tracking as before |
| Add to List sheet save (any change, including long-press) | The title out of the lists it was added to, and back in the lists it left, with its original added date and details |
| Multi-select Remove | The items back with their original added date and details |

## How it works

- Each action returns a record of what it changed (taken from the cache before writing), and
  the screen shows the toast only after the save succeeds. A failed save shows its error and no
  Undo, and Undo can never race the save it reverses.
- One toast per screen: a newer action replaces it, so an old Undo can't run over newer
  changes. Leaving the screen ends the Undo, like any toast.
- Restores write entries back exactly (`EpisodeTrackingService.restoreEpisodes`, and
  `ListService.addToList` with the original `addedAt`), where they live, including overflow
  pages. The show's `lastUpdated` goes back too, so Watch Progress order is restored.
- A failed undo says so ("Couldn't undo"), and the screen refetches.

## Edge cases

- Bug fixed first: "mark previous episodes" and "mark season watched" rewrote episodes that
  were already watched, resetting their dates to now (moving them in History, and breaking
  "the first watch is the earliest" for rewatched episodes). Both now write only episodes not
  yet watched, so undo knows exactly what changed.
- Undoing the first episode ever marked in a show leaves it untracked, like unwatching by hand.
- Re-adding removed list items never passes the free-plan limit: each list goes back to its
  previous count. Items already back (another device) are just rewritten.
- Rewatches deleted by an unwatch come back with their ids, so Watch History is unchanged.
- Trakt users: an undo is a local change, like the action it reverses.

## Phases

Each phase ends with the type check, lint on the changed files and the full Jest suite.

0. Fix the "mark previous" and "mark season" rewrites.
1. Restore building blocks: `restoreEpisodes`, list re-adds keeping `addedAt`, the undo
   records from the episode hooks, and the shared undo toast helper.
2. Episodes: the season list (single ticks and season mark/unmark) and the episode page.
3. Movies and "Watch again".
4. Lists: the Add to List sheet and multi-select Remove.
