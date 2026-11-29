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
- A show's rewatches and its episodes are written in the same commit, so an interrupted import
  never leaves half of a change (a half-written episode would look complete to a retry, which
  then couldn't finish it). Very long shows whose episodes span several documents can't commit
  at once: their episodes are written first, then every rewatch change in one write. A merge
  only happens when Trakt has more plays than the episode has watches, and then every existing
  watch takes a Trakt date, so the result depends on Trakt's plays alone. If the rewatch write
  is interrupted, the episode holds fewer watches than Trakt has plays, and the next import or
  sync redoes the merge (a date dropped in between was being replaced anyway). The show's
  tracking document gets `metadata.hasRewatches`.
- Check-ins count as plays. Trakt's progress reset (`reset_at`) is ignored: it hides progress
  on Trakt but deletes no plays.
- Rewatch keys use the same season/episode numbers as the episode tracking the import writes.
- The account sync only fetches play history for shows with an episode played more than once
  whose per-episode play counts changed since the last read (a signature of the counts, so a
  play moving between episodes is caught too), at most 40 shows per sync. Shows past the cap,
  or after a temporary failure (rate limit, network, server, sign-in), stay pending: the next
  sync runs the watched step for them even without new watch activity. A show Trakt rejects
  (e.g. 404) is skipped until its play counts change, so it can't hold up every sync.
- The account sync reads at most 5,000 plays of a show's history (the shared pagination limit).
  An episode only gets its plays when all of them came back; otherwise it keeps the latest-date
  rule it had before this change, so a partial history never sets a wrong first watch. This is
  deliberate: only shows like daily soaps pass 5,000 plays, and reading them in full could take
  hundreds of requests every time their play counts change (each new episode), against Trakt's
  rate limits and the sync's time limit. The ZIP import has no such limit and brings in every
  play. A history page that isn't a list fails the read (the show stays pending) instead of
  passing for "no plays".

## Phases

Each phase ends with the type check, lint on the changed files and the full Jest suite.

1. **Shared rules:** the app's rewatch types and watch rules move to
   `functions/src/shared/episodeWatches.ts` (the app re-exports them), plus the matching step for
   imported plays.
2. **ZIP import:** the aggregator keeps every play per episode; the episode reconcile merges them
   into first watch and rewatches with the write order above; the import summary shows how many
   episode rewatches came in.
3. **Account sync:** play history for shows whose play counts changed, merged the same way, with
   the per-show signatures and a pending flag stored in the sync state.
