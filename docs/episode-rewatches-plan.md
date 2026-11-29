# Episode rewatches

Branch: `feat/episode-rewatches`

## What it does

Movies can already be watched more than once: each viewing has its own date, the button reads
"Watched 3 times", and a Watch History screen lets the user edit or delete single dates. This
brings the same to episodes.

Decisions:

- The episode page keeps "Mark as Unwatched" as it is and adds **Watch again** plus a
  **Watched 3 times** link to the episode's Watch History. The season list checkmark stays a
  toggle, so both places unwatch the same way.
- History and Stats count only the first watch, like movie rewatches today (movies feed them
  from the Already Watched list, so a movie rewatch adds no watch time either).
- Imports keep only the latest watch of an episode ("Episode rewatches (latest kept)"). The
  Trakt ZIP import and account sync now bring every play (trakt-episode-rewatches-plan.md).
- Free, like movie rewatches.

## Storage

- The episode's existing entry in `users/{uid}/episode_tracking/{showId}` is unchanged and its
  `watchedAt` is the **first watch**. Watch Progress, History, Stats, widgets, Trakt sync,
  imports and exports keep reading it exactly as before.
- Extra watches live in `users/{uid}/episode_rewatches/{showId}`:

  ```
  { episodes: { "2_5": { "<watchId>": <watchedAt millis>, ... } }, updatedAt }
  ```

  Watch ids are their own keys, so two devices adding, editing or deleting at once never
  overwrite each other's watches.
- `metadata.hasRewatches: true` on the tracking document says the show has rewatches. Shows
  never rewatched cost no extra reads; a rewatched show costs one cached read when its screens
  open. It sits on the show's own document, never an overflow page, so very long shows work
  the same. It stays set after the last rewatch is removed (the read then finds nothing).
- At most 100 rewatches per episode. A 1,000-episode show rewatched 10 times is ~300 KB.

## Rules

- The first watch is always the earliest. Adding, editing or deleting a watch so another is
  earlier swaps them: the earliest date becomes the episode's `watchedAt`, the others stay
  rewatches.
- Deleting the first watch promotes the earliest rewatch. Deleting the only watch unwatches
  the episode.
- When a change touches both documents, additions are written first and removals last, so an
  interrupted change can leave a duplicate date (visible, deletable) but never loses one.
- Unwatching deletes the episode's rewatches in the same write: the toggle, unwatch season,
  unwatch show, and deleting a show's tracking. If the episode has rewatches, the episode page
  and its row in the season list ask first ("You've watched this episode 3 times...").
- Rewatches of an episode that isn't watched (an import or sync removed it) are ignored, and
  removed by the next unwatch of that episode.
- A rewatch never marks previous episodes or auto-adds to Watching. Bulk "mark season/show
  watched" only touches unwatched episodes, so it never creates rewatches.
- Rewatches stay in ShowSeek, like movie rewatches; Trakt users see the same "local edit"
  warning. Other imports never touch the rewatch document; Trakt adds its plays to it
  (trakt-episode-rewatches-plan.md).
- Spoiler protection is unaffected: a watched episode stays watched.
- Account deletion already removes everything under `users/{uid}` recursively.

## Phases

Each phase ends with the type check, lint on the changed files and the full Jest suite.

1. **Data layer**: types and watch rules (`episodeRewatches.ts`), `EpisodeRewatchService`,
   hooks with optimistic updates and rollback, unwatch clean-up, Firestore rules, cache
   persistence.
2. **Episode Watch History**: the movie history list and screen made generic; routes in all
   four tabs.
3. **Episode page**: "Watched N times" link, "Watch again" with the date sheet (air date in
   place of release date; quick mark skips it), unwatch confirmation.
4. **Season list and export**: a "2×" badge on rewatched episodes; rewatch dates in the data
   export (an "Episode Rewatch" row per rewatch in the CSV, "rewatched ..." in Markdown), so
   the CSV keeps its columns.
5. **What's New**: one announcement with Not interested, episode spoiler protection and
   episode rewatches (none had been announced yet), each with transparent artwork.
