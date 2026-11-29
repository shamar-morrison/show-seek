# Manual order in lists

Branch: `feat/list-custom-order`

## What it does

Custom lists and Favorites can be put in any order by hand, for rankings like "My Top 10". A
**Custom order** sort shows the list that way, and the Grid share card and Share as text follow
it.

Decisions:

- Custom lists and Favorites (watch-status lists like Should Watch can follow later).
- New items go to the bottom.
- A **Reorder** screen from the list's "…" menu: compact rows with drag handles. Every row also
  has "Move to top / bottom / position…", the only way to reorder lists too long to drag.
- Each list remembers its chosen sort on the device.

## Performance

**Storage: a `position` number on each item.**

- Moving an item writes one field on that item, in the document or overflow page it lives on:
  one small write, whatever the list's size. Nothing else in the list is rewritten.
- No extra reads: positions come with the items the screen already loads. Sorting by them is
  one more in-memory sort, like the other eight.
- Items without a position use their `addedAt`, so existing lists need no migration and new
  items naturally land at the bottom.
- A drop takes the midpoint of its neighbours' positions. When a gap gets too small (many drops
  into the same place), a small window of neighbouring items gets fresh, evenly spaced
  positions in one write per page. This is rare.
- Rejected: an order array on the list document. Every move would rewrite the whole array
  (50 KB+ for big lists), eat into the 1 MiB document limit, and two devices would overwrite
  each other.

**Dragging.** `react-native-sortables` (already installed) renders every row at once rather
than virtualizing, so:

- Reordering happens in its own screen with compact rows (the smallest poster size, title,
  handle), not in the list's grid.
- Lists of up to 100 items drag. Longer lists show a virtualized list where each row's
  "Move to…" does the job, so the screen stays fast at any size. (Started at 200; lowered after
  trying it on a device.)
- The rows are built once the screen has slid in, with light placeholders meanwhile, so the
  transition stays smooth. Row text and poster URLs are worked out once for the screen, and rows
  redraw only when their own data or rank changes.
- Saving happens on drop, not during the drag; the screen updates at once and rolls back if the
  save fails.

## Edge cases

- A list opens in Custom order once it has been ordered by hand (unless another sort was chosen
  for it since).
- A list never ordered by hand starts in Reorder from the order its screen was showing (items
  filtered out follow, newest first). The first move saves positions for the whole list in that
  order (one write per stored page, once), so the list and Reorder always agree afterwards.
  Positions then start at 0, below any added date, so later items still land at the bottom.
- Reorder always works on the whole list; filters and search don't apply there. With filters on,
  the list still shows in custom order.
- Copying or moving an item to another list leaves its position behind, so it doesn't land
  somewhere random. Undo restores items with their positions.
- Older lists store some items under legacy keys; position writes target each item's stored key.
- Each write checks the item is still there (another device or the web app may have removed it);
  a missing item is skipped, never written as a partial entry.
- The web app ignores the new field; items it adds take their added-date place.
- Two devices dropping into the same gap can tie; ties keep a stable order (added date, then key).

## Phases

Each phase ends with the type check, lint on the changed files and the full Jest suite.

1. **Order model:** `position` on list items; ordering and move planning (`listOrder.ts`);
   `ListService.updateListItemPositions` (per page, stored keys, existence checks); new items in
   other lists drop the position.
2. **Custom order sort** for custom lists and Favorites, and each list's sort remembered.
3. **Reorder screen:** drag for lists up to 200, "Move to…" for every row and for longer lists,
   instant updates with rollback, from the "…" menu.
