# Add to phone calendar

Branch: `feat/add-to-calendar`

## What it does

Release dates and reminders stay inside ShowSeek. This adds **Add to calendar** for an upcoming
movie release or episode air date: the phone's calendar app (Google Calendar, Samsung Calendar,
…) opens with the event filled in, and the user saves it there.

Decisions:

- **Free.** It's small, needs no server, and reminders remain the Premium-limited way to be
  alerted.
- **Where:** inside the existing reminder sheets on movie and show pages (`ReminderModal`,
  `TVReminderModal`), and on the page of an episode that hasn't aired. No new button on the
  movie or show action rows, which are already full.
- **No link** in the event's notes. Only the `showseek://` scheme opens the app, and calendar
  apps don't reliably make custom-scheme links tappable.
- **Version stays 1.0.0.** The new store build ships with the calendar module; the feature
  checks the module is there, so installs on older 1.0.0 builds simply don't show it and every
  install keeps receiving OTA updates.
- Android only, like every current release.

## How it works

- `expo-calendar` (`~15.0.8`, the SDK 54 version) provides `createEventInCalendarAsync`. On
  Android it sends the standard "insert event" intent (`ACTION_INSERT` on
  `CalendarContract.Events.CONTENT_URI`) with the title, notes, all-day flag and dates as
  extras. The user's calendar app shows its own new-event screen.
- **No calendar permission.** That call isn't behind the library's permission check. The
  library's config plugin is what adds `READ_CALENDAR` and `WRITE_CALENDAR`, so it is not
  added to `app.json`, and both permissions go into `withAndroidPermissionsFilter.js`'s remove
  list so no other library can bring them in. The library's own manifest only adds a
  `<queries>` entry for opening events.
- **Unknown outcome.** Android reports the same result whether the user saved or cancelled, so
  the app shows no "Added" state and never stores anything.
- **Module check.** `requireOptionalNativeModule('ExpoCalendar')` (from `expo`) tells whether
  the running build has the module. Without it, the option is hidden. One helper,
  `src/utils/phoneCalendar.ts`, owns this check and the call, and loads `expo-calendar` only after
  the check passes: importing it on a build without the module throws at once. Jest mocks `expo`
  globally (`jest.setup.js`), with no optional module present unless a test says so.

## The event

- **Title:**
  - Movie: its display title, e.g. "Dune: Part Three".
  - Episode: "Northwind S2E5 · Into the Storm", localized like other episode labels. With
    spoiler protection on, the episode name is left out: "Northwind S2E5".
- **Date:** an all-day event on the release date. TMDB gives dates only, never times, and an
  all-day event has no time zone to shift it to the wrong day. Android expects all-day events
  at UTC midnight, so the event starts at UTC midnight of the date and ends at UTC midnight of
  the next day.
- **Movie date:** the one the movie page already shows (`getRegionalReleaseDate`: the region's
  theatrical release, then digital, then TMDB's primary date).
- **Notes:** "Added from ShowSeek".
- Alerts, calendar and availability are left to the calendar app.

## Where it appears

- **The reminder sheets open for everyone.** They used to open only for signed-in users under
  the free reminder limit, which would have kept Add to calendar from guests and from free users
  with 3 reminders. Sign-in and the limit are now checked when **Set reminder** is tapped
  (`onBeforeSet`): a guest's sheet closes and the sign-in prompt opens; at the limit, the usual
  upgrade alert shows.
- **Movie page:** the reminder sheet (shown only for an upcoming release) gets an **Add to
  calendar** button under its reminder actions.
- **Show page:** the TV reminder sheet gets the same button, following the frequency picked in
  the sheet: the next episode it already shows, or the season premiere ("Northwind · Season 3
  premiere"). Hidden when that release has no date. Its label says which it adds ("Add this
  episode to calendar", "Add premiere to calendar"): it's one event, and later episodes are not
  added (the app never hears back from the calendar, so it can't add or move events later).
- **Episode page:** an unwatched episode that hasn't aired and has an air date gets **Add to
  calendar** under its watch button. Spoiler protection always leaves its name out of the event,
  even after a reveal on the page.
- Not in this version: the release calendar screen, and adding every episode of a season
  (each would open the calendar app separately).

## Edge cases

- **No calendar app** (the intent finds nothing to open it): a "No calendar app found" toast.
- **Released, TBA or missing dates:** no option, as with reminders.
- **The date changes later:** the event stays where it was. The app can't find it again, so it
  can't move it. Reminders follow date changes.
- **Added twice:** possible, since the app can't tell. No "Added" state is shown.
- **Guests:** allowed. Nothing touches their account.
- **Older 1.0.0 installs** (no calendar module): the option is hidden.
- **Releases today:** shown, as reminders allow "on release day".

## Phases

Each phase ends with the type check, lint on the changed files and the full Jest suite.

1. **Library and event builder:** `expo-calendar` installed (no config plugin), calendar
   permissions on the remove list, `src/utils/phoneCalendar.ts` (module check, event building
   for movies and episodes with spoiler protection, the call, the "no calendar app" error), with
   tests.
2. **Movie and show reminder sheets:** the button in `ReminderModal` and `TVReminderModal`.
3. **Episode page:** the action for unaired episodes.
4. **Translations and What's New:** every new string in all 7 languages (added with each
   phase). The What's New announcement waits until the store build is out: an OTA also reaches
   older 1.0.0 builds, which don't show the button.

After the phases: a store build (`eas build --platform android --profile production`), then
the OTA for the JS side. The store build has to reach users before the feature shows; the
module check keeps the OTA safe for everyone else.
