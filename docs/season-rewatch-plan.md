# Rewatching a show or season

Branch: `feat/season-rewatch`

## What it does

"Watch again" adds one rewatch to one episode, but nothing follows a rewatch from episode to
episode. Watch Progress only reads first watches, so a finished show stays "Series complete"
however much of it you rewatch. Season-list ticks unwatch an episode that's already watched,
"mark season watched" skips watched episodes, and Stremio ignores episodes that are already
watched.

A **rewatch session** fixes that. You start one for a whole show or a single season. While it
runs:

- **Watch Progress** shows the show in the Watching tab with a "Rewatching" label. Its next
  episode, progress bar and time left count only this rewatch.
- **Season-list ticks** log a rewatch instead of unwatching. A banner on the seasons screen
  shows "Rewatching · 12 of 62" with **Stop**.
- **"Mark season watched"** logs rewatches for the season's remaining episodes.
- **Stremio** logs a rewatch when you play an episode that's in the session.
- **It ends on its own** once every aired episode in it counts as rewatched, with a "Finished
  rewatching …" toast. Stopping early keeps every rewatch you logged.

Decisions:

- Both scopes: the **whole show**, or **one season** (rewatching the last season before a new
  one is common).
- **Free**, like episode and movie rewatches.
- **Stremio** is included (phase 4).
- **Starting one** happens on the seasons screen, with no new buttons:
  - A fully watched season's tick asked "Unmark all?". It now asks what to do with the season:
    **Rewatch season** or **Unmark all**.
  - The header's "mark all seasons" tick did nothing once every episode was watched. It then
    shows a rewatch icon and offers **Rewatch show**.
- **Counting** is by date (see below), with an editable start date.

## Storage

The session is one field on the show's tracking document,
`users/{uid}/episode_tracking/{showId}`:

```
metadata.rewatchSession: {
  startedAt: <millis>,
  season?: <number>   // absent: the whole show
}
```

- Watch Progress and the seasons screen already read this document, so shows without a
  session cost nothing extra.
- Metadata writes already merge (`set(..., { merge: true })` on the client, and Trakt sync
  spreads the existing metadata), so other writes keep the field. Deleting a show's tracking
  deletes the session with it.
- There's no new collection and no Firestore rules change: the tracking rules don't restrict
  metadata keys.
- Older app versions and the web app ignore the field and behave as they do today. Nothing
  they can read changes, so there's no compatibility bump.

## Counting rule

An episode in the session's scope **counts as rewatched** when any of its watches (the first
watch or a rewatch) is dated on or after `startedAt`.

- Nothing is stored per episode. Deleting a watch, unwatching an episode, a Trakt sync, an
  import, Stremio or another device all change the count with no extra bookkeeping.
- Scope: aired episodes of season ≥ 1 (the whole show), or of that one season. Specials and
  unaired episodes are left out, as Watch Progress does today.
- An episode at the 100-rewatch limit counts as rewatched, so the session can still finish.
- The session is **finished** when every aired episode in scope counts.

The counting is one pure helper shared by Watch Progress and the seasons screen
(`src/utils/rewatchSession.ts`): given the tracking episodes, the rewatches, the session and the
show's seasons, it returns the episodes that count as rewatched in this session. Watch
Progress turns that into an episode map and feeds it to its existing next-episode scan, so
continuous (anime) numbering, very long shows and the Continue-from setting work with no new
episode logic.

## Rules

### Starting

- **Rewatch season** needs every aired episode of that season watched. **Rewatch show** needs
  every aired episode of the show watched. A session starts now; an earlier start is set from
  the banner's **Change start date** (watches from the start of that day count).
- One session per show. Starting one while another is running asks before replacing it.
- Starting unhides the show in Watch Progress (`hiddenFromProgress`), since you asked to
  follow it.
- Lists aren't touched: a rewatch never adds a show to Watching (episode rewatch rule).

### During a session

Season-list ticks on episodes **in scope**:

| Episode | Tap does |
| --- | --- |
| Watched before, not yet rewatched in this session | Adds a rewatch dated now (one tap, as season-list ticks are today) |
| Never watched | Marks it watched, as today; it counts |
| Already counts in this session | Deletes the latest watch dated after the start. If that's the episode's only watch (first watched during the session), it unwatches it, with today's confirmation when it has rewatches |

- Rows in scope show their state in the session: ticked when the episode counts, an
  outline tick when it was only watched before. Rows outside the scope stay as today.
- **Mark season watched** (in scope): adds a rewatch to each episode that doesn't count yet,
  and marks never-watched ones watched, in one batched write. It shows Undo, like season mark
  today. Episodes at the limit are skipped.
- **Unmark all** still unwatches the season completely, after its confirmation.
- The episode page doesn't change: **Watch again** adds a rewatch, which counts when it's
  dated after the start.
- The tap that makes the session finish clears it and shows "Finished rewatching …". A
  session found finished elsewhere (another device, Stremio, a sync) is cleared quietly when
  Watch Progress or the seasons screen next sees it.

### Stopping and editing

- The banner's menu has **Change start date** and **Stop rewatching**. Stopping asks first and
  keeps every logged rewatch.
- Deleting a show's tracking removes the session with the document. Unwatching keeps the
  document, so a session with no watched episode left in its scope (its season unwatched, or
  the whole show) counts as **ended**: nothing reads it, and the app clears it quietly when it
  next sees it.

### Watch Progress

- A show in a session goes to the **Watching** tab, even if it was complete or caught up.
- The card reads "Rewatching · Next S1E4 …". Progress and time left count the aired episodes
  in scope.
- The next episode follows the Continue-from setting inside the session: the first episode
  that doesn't count yet, or the first after the furthest one that does.
- Tapping the card opens the next episode's season, as today.
- Sorting uses `lastUpdated`, which every logged rewatch already bumps.

## Edge cases

- **Backdated watches:** a watch dated before the start doesn't count. If you rewatched a few
  episodes before starting, change the start date.
- **A show finished the same day:** start is a time, not a day, so episodes first watched
  earlier that day don't count toward a session started later.
- **Never-seen episodes** in scope (skipped ones, or new ones that air during a whole-show
  session) count once watched.
- **Ongoing shows:** a whole-show session finishes once you're caught up. Later episodes are
  normal first watches.
- **Unwatching an episode or deleting a watch** in Watch History makes the episode not count
  again; the session reopens if it was about to finish.
- **Season and show sessions:** starting one while the other runs asks before replacing.
- **Two devices** starting at once end up with one session (last write wins).
- **Imports and Trakt:** plays dated after the start count. Imports and syncs never start or
  stop a session, and keep the field (they merge metadata). Logged rewatches stay in ShowSeek
  and show Trakt's "local edit" warning, as Watch again does today.
- **History and Stats** count only first watches (episode rewatch decision), so a session
  adds no watch time.
- **Spoiler protection** is unchanged: rewatched episodes were already watched, and
  never-seen ones follow the usual rules.
- **Unavailable shows** (TMDB 404) stay hidden in Watch Progress, session or not.
- **Guests** can't start one, as with rewatches.
- **Data export:** rewatch dates are already exported, and the session isn't exported.
- **Account deletion** already removes everything under `users/{uid}`.

## Stremio (phase 4)

Today `functions/src/stremio/watched.ts` skips an episode that's already watched. With a
session on the show, it adds a rewatch to an episode in scope that doesn't count yet:

- In the same transaction, it reads the show's rewatch document and writes the rewatch and
  `metadata.hasRewatches`, with the 100-rewatch limit.
- An episode that already counts is skipped, so repeated Stremio events can't log it twice.
- The rewatch is a new `stremio-<ms>` watch id. Episodes outside the scope, and shows without
  a session, are skipped as today.
- A rewatch that finishes the session doesn't clear it; the app clears it when it next sees
  it.

It needs `stremioAddon` deployed.

## Performance

- A show without a session costs nothing: the field rides on the tracking document Watch
  Progress already reads.
- A show in a session adds one read of its rewatch document. It's cached and shared with the
  seasons screen, and skipped when the show has no rewatches yet.
- Watch Progress still fetches at most 2 seasons per show for names. The counting runs over
  data it already has.
- A tick is one write (rewatch document + metadata, as Watch again). Mark season is one
  batched write for the whole season.

## Phases

Each phase ends with the type check, lint on the changed files and the full Jest suite.

1. **Data layer:** the session type, `rewatchSession.ts` (scope, counting, finished, next
   watch to delete) with tests, start / stop / change date in `EpisodeTrackingService`, and
   hooks with optimistic updates. Starting unhides the show.
2. **Watch Progress:** sessions in `useCurrentlyWatching` (the session episode map into the
   existing scan, progress, time left, Watching tab), the "Rewatching" card label, quietly
   clearing finished sessions.
3. **Seasons screen:** Rewatch season / Rewatch show in the existing tick alerts with the start
   date sheet, the banner (progress, change date, stop), in-session ticks, row states, mark
   season with Undo, and the finish toast.
4. **Stremio:** rewatches for episodes in a session; functions deploy.
5. **What's New and translations:** one announcement with transparent artwork, and every new
   string in all 7 languages. It also announces that imports keep episode rewatches (shipped
   without an announcement), replacing the list order / Grid card / Undo announcement.
