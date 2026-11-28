# Not Interested: hide a title from recommendations

Branch: `feat/not-interested`

## What it does

Long-pressing a movie or show still opens the Add to List sheet. On browse screens the sheet
gains a **Not interested** row at the bottom. Tapping it hides the title from Discover,
Home's TMDB rows, For You, Mood results, and the Similar and Recommendations rows (and their
"See all" screens), closes the sheet, and shows a toast with **Undo**. On a hidden title the
row reads **Show in recommendations again**. A **Hidden titles** screen under Profile lists
everything hidden, with an Unhide button on each.

Decisions:

- Free for everyone.
- Hiding never touches the user's lists.
- Hidden titles stay visible in Search, the library, person filmographies and the calendar.
- No "Not interested" note on detail pages for v1: the sheet row already shows the state and
  reverses it.

## Data

One Firestore document per user: `users/{uid}/not_interested/titles`.

```ts
{
  items: {
    'movie-603': { id: 603, media_type: 'movie', title: 'The Matrix',
                   poster_path: '/x.jpg', release_date: '1999-03-30', hiddenAt: 1764300000000 },
    'tv-1396': { … },
  },
  updatedAt: <server timestamp>,
}
```

- Keys use the list-entry format (`buildListItemKey`), so `movie-123` and `tv-123` never clash.
- Hide and unhide each write only their own key (`setDoc` with `merge`), with no read first, so
  two devices can't overwrite each other.
- Capped at 3,000 titles (about 1 MB is Firestore's document limit). The app checks the cap from
  its cached copy and the security rule enforces it.
- Account deletion already removes everything under `users/{uid}`, so it needs no change.

## Performance

- One `getDoc` per user, cached by React Query for 30 minutes and saved in the persisted query
  cache, so most launches cost no read and don't wait on the network.
- Hide and unhide update the cache straight away and roll back on failure.
- The filter checks each title against a `Set` of keys that's rebuilt only when the hidden list
  changes. Lists are about 20 titles a page, so the cost is negligible.
- Browse screens never wait for the hidden list. Until it loads they show results unfiltered.

## Phases

Each phase ends with the type check, lint on the changed files, and the full Jest suite. The
next phase starts only once all three pass. A locale-parity test requires every string in all 7
languages, so translations land in the same phase as the text that uses them.

### Phase 1: data layer

- `src/types/notInterested.ts`: entry type, cap, key helper.
- `src/services/NotInterestedService.ts`: fetch (audited read), hide, unhide.
- `src/hooks/useNotInterested.ts`: the query, a `Set` of hidden keys, and hide/unhide mutations
  with instant updates and rollback, refusing past the cap.
- Add `notInterested` to the persisted query roots.
- `firestore.rules`: owner-only, signed-in (not guest) access, `titles` document only,
  `items` must be a map of at most 3,000 entries.
- Tests for the service and hook.

### Phase 2: filtering

- `useContentFilter`: drop hidden titles for signed-in users. New option
  `includeNotInterested` keeps them, used by Search. New `removedByNotInterested` flag in the
  diagnostics, also counted in `removedByPreferences`, so a Home row emptied this way shows the
  existing "hidden by your preferences" message.
- `useForYouRecommendations`: the same check, since it filters separately.
- Tests for both.

### Phase 3: the sheet row and Undo

- `Toast`: optional action button (`show(message, { action })`). The toast stays tappable only
  while it has an action.
- `AddToListModal`: `showNotInterested` prop. The row shows only for a single movie or show, not
  in bulk mode, and switches between hide and unhide. Tapping it closes the sheet and reports
  back through `onShowToast(message, action)` with Undo.
- Turn it on for Discover, Home, Search, Mood results, More titles (Similar and Recommendations
  "See all"), the Similar and Recommendations rows on movie and show pages, the list button on
  movie and show pages, and person pages and filmographies. Not on library screens, seasons or
  episodes.
- Person pages and filmographies had no toast at all, so they get one (they now also show the
  usual "Lists updated" toast after a save).
- `Toast` fix found on the way: replacing a toast that was still on screen could let the old
  one's hide callback hide the new one.
- Tests for the toast action and the row.

### Phase 4: For You long-press

- For You has no long-press today. Wire it to the same sheet, with the row on.
- Test.

### Phase 5: Hidden titles screen, export, translations, Discover paging

- `app/(tabs)/profile/hidden-titles.tsx`: newest first, poster and title, Unhide button (with
  Undo), empty state. Linked from Settings → Content as **Hidden titles**, with a count badge,
  so it also turns up in Settings search.
- Data export: a "Not interested" section in both the Markdown and CSV exports, and a row in
  the export's "What gets exported" sheet.
- Discover's endless scroll (`useAutoLoadFilteredPages`): load the next page automatically when
  filtering leaves fewer than 12 titles, or when a newly loaded page adds nothing visible, up to
  3 pages in a row. The count restarts when filters change or a page fills the screen.
- Tests for the screen and the paging guard.

## Edge cases

| Case | Handling |
| --- | --- |
| Guest or signed out | Long-press already asks guests to sign in, and the filter skips the check without a user. |
| A whole Home row hidden | The existing "hidden by your preferences" message. |
| Discover page fully hidden | The automatic next-page load (Phase 5). |
| Hiding from a detail page's own rows | The title leaves those rows, and Undo is in the toast. |
| A hidden title in the user's lists | The lists are untouched, and it still appears in Home's list rows. |
| Save fails or no connection | The instant change rolls back, with an error toast instead of Undo. |
| At the 3,000 cap | Hiding is refused with a message that says why. |
| Results without `media_type` | The filter's existing type detection (title and date fields). |
| Sign out or account switch | The data is keyed by user, so nothing carries over. |

## Not in v1

- Syncing with Trakt's hidden list.
- Importing hidden titles from other apps.
- Using hidden titles to shape For You.

## Deploy

Deploy `firestore.rules` with the Firebase CLI before the app update goes out (the MCP rules
deploy silently does nothing). The app changes can ship as an over-the-air update.
