# Episode rewatches from TV Time and Simkl

Branch: `feat/file-import-episode-rewatches`

## What it does

The Trakt import brings every play of an episode (trakt-episode-rewatches-plan.md). TV Time and
Simkl files can hold repeat plays too, but the file import keeps only the latest and counts the
rest as "Episode rewatches (latest kept)". This brings them in as rewatches, with the Trakt rules.

- **TV Time, official GDPR export:** each rewatch is its own `rewatch` row in
  `tracking-prod-records.csv` with its date (`watch-date-<epoch>`). The parser already sends
  these as plays.
- **Simkl:** VIP backups add one row per rewatch session (`is_rewatch: true`) with episode dates.
  The parser already sends those sessions' episodes as plays. Free accounts have none.
- **Not covered:** TV Time third-party exports (Liberator, Refract) have only a `rewatch_count`
  without dates, and Showly and IMDb keep one watch per title.

The TV Time GDPR v2 fixture has `rewatch-episode` rows in the format of real exports (see its
README); a watch and its first rewatch can share a time and are then one play. The Simkl VIP
shape comes from Simkl's docs (no VIP account to export from), so its tests use rows in the
documented shape. The TV Time golden files were regenerated for this change: the GDPR fixture's
3 repeat plays become 3 rewatches, and nothing else in the stored data changes.

## The rule

The Trakt rule (`mergeImportedPlays`, `planEpisodeWatches`): plays are matched against the
watches ShowSeek already has, closest dates first; unmatched plays are added, so an episode ends
with as many watches as the larger side, never the sum. When the file has more plays than
ShowSeek has watches, matched watches take the file's dates. The earliest watch is the first.

- Episodes already in ShowSeek are merged too, but only when the file has more plays than
  ShowSeek has watches. An episode the file played once keeps today's rule: the episode already
  in ShowSeek is left alone (Trakt instead lets the newer date win).
- Watch ids are `tvtime-t<ms>` and `simkl-t<ms>` (no play ids in these files). Matching goes by
  date, so importing again, or resuming a stopped import, changes nothing.

## Edge cases

1. **A long show's plays are sent in parts** (over 1,500 plays). A part must never split one
   episode's plays, or the later part would find the episode "already there" and drop its plays.
   The TV Time, Simkl and Showly prepare steps cut only between episodes. Shows are ordered
   (heaviest first) before they're split, so a show's parts are still sent in index order even
   when a later part ends up bigger than part 0: the server decides "following" on the last part
   and expands "watched up to" on part 0.
2. **Two source episodes can map to one TMDB episode** (a two-part pilot TV Time lists twice,
   TMDB once). Only plays of the same source episode are rewatches. When different source
   episodes collide, the one with the most plays is kept, so no fake rewatch appears. The old
   "Episode rewatches (latest kept)" count included these collisions: the TV Time Liberator and
   Refract fixtures list every episode once yet reported 8, and the GDPR fixture's 11 were 3
   real rewatches plus the same 8. They're now one watch each, not counted.
3. **"Watched through" episodes** (Simkl completed shows, one date for all) are only added where an
   episode has no real plays, so they never become rewatches.
4. **Anime** plays are only placed for a single Simkl entry, so merged cours with clashing
   numbering can't produce rewatches.
5. **Writes are atomic:** each show is already written in a transaction (overflow pages included);
   its rewatch document joins it.
6. **Limit:** 100 rewatches per episode. Watches already in ShowSeek stay; the oldest extra plays
   are left out and counted as "Episode rewatches over the limit".
7. **New episodes** take the earliest play as their first watch (today: the latest).
8. **Plays at the identical time** are one play.

## Summary

- A new imported count, "Episode rewatches", on the TV Time and Simkl summaries (7 locales).
- "Episode rewatches (latest kept)" becomes "Episode rewatches over the limit".
- The server works without an app update; the summary rows need an OTA.

## Phases

Each phase ends with the type check, lint on the changed files and the full Jest suite.

1. **Shared server rules:** the episode import planning moves from Trakt's module to a shared one,
   with a rule for single plays (Trakt: newer date wins; files: keep) and a watch id prefix.
2. **Client chunking:** never split an episode's plays; tests for TV Time and Simkl rewatch rows.
3. **Server import:** keep every play per episode, grouped by source episode; merge in the show's
   transaction; the new count.
4. **Summary screens:** the new row and the relabelled one.
