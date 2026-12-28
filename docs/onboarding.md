# Onboarding

The 12 personalized questions come first, before sign-in. The answers wait on the phone and are
saved to the account the user creates next. Someone who imports a library from another app skips
the questions ([below](#importing-from-another-app)).

1. **First launch** (`hasCompletedOnboarding` not set on the device): `/onboarding` shows the
   welcome screen, "Coming from another app?", then the questions (`OnboardingContainer`). "I
   already have an account" goes straight to sign-in.
2. **Sign-in:** if something was picked, the heading asks to sign in to save it.
3. **New account:** `/personalized-onboarding` (`AccountSetupScreen`) shows "Setting things up
   for you" with a bar that follows the actual saving, then opens Home. With the reverse trial
   switched off, the hard paywall comes in between ([reverse-trial.md](reverse-trial.md)).

Which of these screens is due is decided in one place, `src/navigation/launchRedirect.ts`.

## Importing from another app

Picking Trakt, IMDb, TV Time, Simkl or Showly goes to sign-in first (no guests), then to
`/onboarding-import`: the import screens of Settings, with a bar at the bottom to go on.

| How the import ends                          | New account                                | Existing account |
| -------------------------------------------- | ------------------------------------------ | ---------------- |
| At least one item is in the library          | Home, starting with Watching and Watchlist | Home             |
| Trakt still syncing on the server            | The same, with "Continue while it syncs"   | Home             |
| Nothing imported, failed, or "Do this later" | The questions, saved to this account       | Home             |

- `src/utils/importOutcome.ts` decides what counts as imported. A partly finished import does.
- `src/utils/onboardingImport.ts` keeps the choice on the phone. It is claimed at sign-in like the
  answers below, so a closed app reopens on the import, and another account never gets it.
- Imports need Premium, which the reverse trial gives to new accounts. With the trial switched
  off the paywall comes first, and closing it without buying leads to the questions.
- Skipped questions: region and language come from the phone, the name from the account.
- The import screens know they are in onboarding through `OnboardingImportHostContext`.

## The answers on the phone

`src/utils/onboardingDraft.ts` keeps one draft per device, updated with every answer, so a closed
app reopens at the same question.

| What happens                       | The answers                                                     |
| ---------------------------------- | --------------------------------------------------------------- |
| Creates an account                 | Claimed by that account, saved, then removed from the phone     |
| Signs in to an existing account    | Discarded; the account's own data stays as it is                |
| Continues as a guest               | Region, language and accent color apply; the rest keeps waiting |
| Saving fails or is interrupted     | What is left is tried again on later launches (5 times at most) |
| Another account signs in meanwhile | Never receives answers claimed by someone else                  |

An account is new when it has no user document. `createUserDocument` claims the answers _before_
it creates the document, so a document without a claim always means an older account.

## Which answers do what

- Region, language, accent color, name, home lists and genres are saved to the account.
- Shows go to Watching, movies to Favorites and Already Watched, actors to Favorite People.
- Streaming services and genres choose which movies and shows the later questions offer
  (`src/hooks/useOnboardingTitles.ts`). Too few on those services: popular titles follow.
- Skipped region: the phone's. The questions start in the phone's language.

## "Finish setup" reminder

Leaving the app during the questions schedules a local notification for 15 minutes later
(`useOnboardingReengagement`); coming back cancels it. Android 13+ shows it only after the
notifications question (the 8th) was allowed.

## Releasing changes

A fresh install's first launch runs the code inside the store build; an OTA update applies from
the second launch. A change to the first-launch flow therefore needs a new Play Store build.

## Analytics

`onboarding_step_view` (each question), `onboarding_complete` (finished the questions), then
`onboarding_account` with `onboarding_action`: `existing_account`, `account_created`,
`answers_saved`, `answers_save_failed`, `import_chosen`, `import_done`, `import_skipped`.
