# Spoiler protection for episodes

Branch: `feat/episode-spoilers`

## What it does

The Premium setting "Blur movie and TV plot" becomes **Spoiler protection**. Besides covering
movie and show plots, it now hides the details of every episode the user hasn't marked watched:

- **Title** becomes "Episode 5" (or "Title hidden" where "Episode 5" is already shown).
- **Still** is blurred, with an eye icon.
- **Summary** is covered with "Tap to reveal".

Tapping a cover reveals that episode until the user leaves the screen. Marking an episode
watched reveals it, and marking it unwatched hides it again.

Decisions:

- Every unwatched episode counts, in any show, started or not, including skipped episodes and
  specials.
- Premium, like the plot blur. A saved setting keeps working if Premium lapses (the same as the
  other Premium settings); Premium only locks turning it on.
- One combined setting. It's still stored as `blurPlotSpoilers`, so nothing migrates, and anyone
  who had plot blur on gets episode protection too. The What's New entry tells them.

## Where it applies

| Surface | Hidden | Reveal |
| --- | --- | --- |
| Seasons list: episode rows | Title ("Title hidden"), still, summary | Tap the still or summary |
| Seasons list: season summaries | Covered until every aired episode in the season is watched | Tap the cover |
| Episode page | Still, title, summary, photos, videos | Any tap reveals the whole page |
| Episode page: other episodes row | Still and title per unwatched episode | Tap the still |
| Show page: Up Next card | Still and title | Tap the still |
| Watch Progress cards | Title (shows "S2E5") | None needed |
| Release calendar | Episode titles (codes stay) | None needed |
| Reminder setup sheet | Next episode's title | None needed |
| Reminder notifications | Episode title ("Show S2E5 airs today!") | None needed |

Left alone on purpose: favorites, episode ratings, notes and share cards (the user chose those),
guest stars and crew.

## How it works

- `src/utils/episodeSpoilers.ts`: the rules (an episode is hidden when protection is on and it
  isn't in the show's watched map; a season summary until every aired episode is watched).
  Watched data that hasn't loaded yet counts as nothing watched, so details never flash.
- `src/hooks/useSpoilerProtection.ts`: the setting, per-show checks from the tracking data the
  show's screens already load (no extra reads), and per-screen reveal state.
- `SpoilerImage` (blur via `expo-image`'s `blurRadius`, applied when the image is decoded and
  cached), `SpoilerCover` (a "Tap to reveal" cover that keeps layout and hides the text from
  screen readers), and a controlled mode for `BlurredText`.
- Notifications: their text is fixed when scheduled, so `reminderSpoilers.ts` stores on the
  device the value scheduled notifications were built with. `useSpoilerSafeReminders` (app root)
  compares it with the setting once preferences load, and only when they differ stores the new
  value and reschedules active per-episode reminders (one small write each).

## Phases

Each phase ended with the type check, lint on the changed files and the full Jest suite.

1. Groundwork: the renamed setting and Premium feature text in 7 languages, the rules, hooks,
   `SpoilerImage`, `SpoilerCover`, controlled `BlurredText`, and `MediaImage` redrawing when its
   blur changes.
2. Seasons list: episode rows and season summaries.
3. Episode page: still, title, summary, photos, videos and the other-episodes row.
4. Everywhere else: Up Next, Watch Progress, the calendar, the reminder sheet, and notifications.
5. What's New entry (new artwork), this doc.

## Edge cases

| Case | Handling |
| --- | --- |
| Watched data still loading | Counted as unwatched: hidden, never flashes |
| Preferences not loaded yet on a fresh install | The setting reads as off until they load (they're in the persisted cache after the first launch) |
| Episode with no still and no summary | Its hidden title on the episode page is tappable |
| Season with nothing aired yet | Summary stays covered |
| Specials (season 0) | Treated like any episode |
| Watched through Trakt or Stremio sync | Same tracking data |
| Notifications scheduled before the setting changed | Rescheduled once, when the setting changes |
| Reminder rescheduled at startup before preferences load | Uses the stored value, which is right |
| A reminder fails to reschedule | Logged and skipped; the others still update |
| Guests | Can't turn on a Premium setting |
| Screen readers | Covered text is skipped; covers are announced as "Reveal spoilers" |
