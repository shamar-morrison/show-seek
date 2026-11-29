# Episode rewatches from Trakt

Branch: `feat/trakt-episode-rewatches`

## What it does

Episodes can be watched more than once in ShowSeek (see episode-rewatches-plan.md), but the Trakt
ZIP import and the Trakt account sync still keep one date per episode: the latest play. This
brings every play across, so an episode played four times on Trakt shows "Watched 4 times" with
all four dates.

Showly, Simkl and TV Time follow later and reuse the same rules.

## What Trakt gives us

Checked against a real export and the API (Nov 2026):

- The ZIP's `watched-history.json` has every play, movies and episodes in one file. Each play has
  its own numeric `id`, a `watched_at`, and an `action` (`watch` or `checkin`). There is no
  second episode history file, so nothing is counted twice. `watched-shows.json` is only a
  per-show summary.
- The account sync's `/sync/watched/shows?extended=progress` gives each episode a play count and
  its latest date only. `/sync/history/shows/{id}` gives each play with its id and date.

## The rule: match plays, never invent viewings

For each episode, Trakt's plays are matched against the watches ShowSeek already has (first
watch and rewatches), closest dates first. Plays left unmatched are added. The episode ends up
with as many watches as the larger of the two sides, never the sum. A matched watch takes its
play's date: Trakt's history is the record of when it was watched, while a ShowSeek date is
often a whole-season mark. The earliest watch becomes the first watch, the rest rewatches
(`planEpisodeWatches`, the rule the app already uses).

- An episode marked in both apps on different days stays one watch, with Trakt's date. Dates
  only change when Trakt brings plays ShowSeek doesn't have; an episode with as many ShowSeek
  watches as Trakt plays is left alone, so a date edited in ShowSeek isn't overwritten by
  every sync. (Changed after testing: a season marked in ShowSeek on 26 Mar kept that date
  over a real 6 Feb play.)
- Earlier imports stored Trakt's latest date. It matches that play again, so the earlier plays
  are added and the count comes out right.
- Importing the same data again changes nothing. Matching goes by date; ids only name new
  watches (`trakt-<play id>`, or `trakt-t<ms>` without an id).
- An episode Trakt played once and ShowSeek watched once (no rewatches) behaves exactly as
  before: the newer Trakt date wins.

## Edge cases

- Plays at the identical time are one play (the same play twice in the data). Plays close
  together are kept, as Trakt counts them.
- First watch dates move to the earliest play (imports stored the latest). History follows;
  Stats are unchanged, since they count each episode once.
- An episode that has rewatches never gets its first watch moved later by Trakt. This fixes a
  bug where a sync could push the first watch past its rewatches.
- Nothing is removed: a play deleted on Trakt stays in ShowSeek, as imports work today.
- An episode keeps at most 100 rewatches. Watches already in ShowSeek always stay; Trakt plays
  beyond the limit are left out, oldest first.
- Rewatches are written before the episode's first watch changes, and any removals last, so an
  interrupted import can leave a duplicate date but never loses one. The show's tracking
  document gets `metadata.hasRewatches`.
- Check-ins count as plays. Trakt's progress reset (`reset_at`) is ignored: it hides progress
  on Trakt but deletes no plays.
- Rewatch keys use the same season/episode numbers as the episode tracking the import writes.
- The account sync only fetches play history when Trakt reports new watch activity, only for
  shows with an episode played more than once whose play count changed since the last sync,
  with a cap per run (the rest are picked up next time).

## Phases

Each phase ends with the type check, lint on the changed files and the full Jest suite.

1. **Shared rules:** the app's rewatch types and watch rules move to
   `functions/src/shared/episodeWatches.ts` (the app re-exports them), plus the matching step for
   imported plays.
2. **ZIP import:** the aggregator keeps every play per episode; the episode reconcile merges them
   into first watch and rewatches with the write order above; the import summary shows how many
   episode rewatches came in.
3. **Account sync:** play history for shows whose play counts changed, merged the same way, with
   the per-show play counts stored in the sync state.
