# List share card: Grid style

Branch: `feat/list-grid-card`

## What it does

Lists already share as a card (PR #209): the list's name, its item count and three fanned
posters, in the classic, profile-on-top or cinematic style. This adds a **Grid** style for lists
that shows what's in the list:

- Posters in the order the screen shows them (its sort and filters), with rank numbers
  (1, 2, 3…): portrait 3×3, square 3×2, landscape 4×2.
- "+12 more" on the last tile when the list is longer than the grid.
- The list's name and count, the optional note, and the usual name/photo and ShowSeek footer.
- A switch to turn the numbers off, for lists that aren't rankings.

Also:

- **Share as text** in the editor for lists: a numbered list of titles through the share sheet.

Decisions: Grid style for lists, numbers on by default, Share as text. The card stays in the
list's "…" menu: a header share button was tried and dropped, since four header icons crowded
even large phones.

## Edge cases

- **Styles are remembered per device.** List cards get their own remembered style (Grid by
  default), so picking Grid for a list doesn't leave title cards with a style they lack, and
  picking Cinematic for a movie doesn't change list cards. The style picker offers Grid only for
  lists.
- **Short lists** get fewer, bigger columns (1 item: one poster; 2–3: one row; 4: 2×2), never a
  mostly empty grid. An empty list can't open the card, as now.
- **Missing or slow posters:** every tile shows the title in text under its poster, so a poster
  that's missing or still loading when the editor's 6-second wait runs out leaves a readable
  tile, not a hole.
- **Same custom poster twice:** each entry keeps its tile and rank (the fan removes duplicates;
  a ranking can't).
- **Episodes and seasons** in custom lists use the show or season poster with a small label
  ("S2E5", "Season 2"), so they aren't mistaken for the whole show.
- **Fitting:** the grid sizes its tiles to the room left after the name, note and footer, so long
  names (2 lines at most) and notes never push it off the card.
- **Share as text** lists at most 100 titles, then "…and 412 more". Movies and shows read
  "Alien (1979)", seasons and episodes as in the list ("S2E5 · Show").
- Lists need an account, so guests never see this. Spoiler protection stays out of share cards.

## Phases

Each phase ends with the type check, lint on the changed files and the full Jest suite.

1. **Data and settings:** list card data carries its entries (up to 100: title, poster, label);
   the remembered list style (Grid by default) and the numbers switch; Grid offered only for
   lists; the text builder.
2. **Grid layout** in portrait, square and landscape, with image tracking for every tile.
3. **Editor:** Grid in the style picker, the numbers switch, Share as text.
