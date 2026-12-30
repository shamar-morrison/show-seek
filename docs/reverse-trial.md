# Reverse trial (7 days of Premium for new accounts)

New accounts skip the paywall and get full Premium for 7 days. The onboarding questions come
before sign-in whether the trial is on or off (see [onboarding.md](onboarding.md)).
After that the Premium locks come back and they keep using the free tier until they subscribe.
It can be switched off at any time to go back to the hard paywall.

## The switch

The Firestore document `config/reverseTrial` (public-read, edited in the Firebase console only):

| Field          | Type      | Meaning                                              |
| -------------- | --------- | ---------------------------------------------------- |
| `enabledFrom`  | timestamp | When the reverse trial was switched on.              |
| `disabledFrom` | timestamp | When it was switched off. Absent or null while it's on. |

- **Switch on:** create the document with `enabledFrom` = now (leave `disabledFrom` out).
- **Switch off:** set `disabledFrom` = now. Don't delete the document: accounts created while it
  was on keep their running trial only while `enabledFrom` is still there.
- **Switch on again later:** set `enabledFrom` = the new time and remove `disabledFrom`.
  Accounts from the earlier window lose any days they still had left, so wait until 7 days after
  switching off, which is when the last of those trials end anyway.

A missing or unreadable document counts as **off**, so a failed read never gives anyone free
Premium. The app reads it once per launch (remembering the last value for offline use), so a
change reaches people the next time they open the app. Cloud Functions cache it for a minute.

## Who gets the trial

An account gets the trial when its user document was created (`users/{uid}.createdAt`) while
the switch was on. `createdAt` is set by the server: the Firestore rules require it to equal
`request.time` and never let it change. Older accounts, guests (until they create a real
account), and accounts created while the switch is off don't get it. It lasts 7 days from
`createdAt`. Nothing about the trial is stored per user.

The rules live in `functions/src/shared/reverseTrial.ts`, shared by the app (`PremiumContext`)
and Cloud Functions (`functions/src/reverseTrialAccess.ts`).

## What each position does

|                                     | Switch on                               | Switch off                                  |
| ----------------------------------- | --------------------------------------- | ------------------------------------------- |
| After sign-in                       | Onboarding answers are saved, then Home | Onboarding answers are saved, then the hard paywall |
| Google Play monthly free trial      | Hidden; purchases buy the base plan     | Back, except for accounts that already had the reverse trial |
| Trials already running              | Continue                                | Continue to the end of their 7 days         |

Switching it on also marks anyone who hasn't passed the paywall as past it (without a trial), so switching off later never sends a mid-trial user to the hard paywall.

## During and after the trial

- `isPremium` (PremiumContext) is paid **or** an active trial and unlocks features.
  `isPaidPremium` is a paid subscription only, used for billing: the Premium screen, purchases,
  win-back, the Polar checks, and the "Premium Member" label, avatar ring and drawer badge.
- The Account page shows "N days left in trial" with Upgrade (the Settings tab shows no prompt
  during the trial). The Premium screen's subtitle says how long is left, or that the trial
  ended, with the call to subscribe on its own line.
- When it ends: a one-time "Your free trial has ended" screen (held for a later launch if What's
  New shows), and the usual upgrade prompt. From then on the account can get the
  [comeback paywall](comeback-paywall.md).
- Over-limit data from the trial stays visible and usable. The free limits only block adding
  more. Spoiler protection and Hide watched content stop applying until the user subscribes;
  the saved choice is kept.
- Cloud Functions accept the trial for the Trakt ZIP import, the file imports and the Stremio
  list cap. Import chunks are accepted for an hour after the trial ends, so a running import
  can finish.

## Analytics

The `reverse_trial` event, with `trial_action`: `started`, `ended_prompt_shown`,
`ended_prompt_upgrade`, `ended_prompt_dismiss`, `purchased_during_trial`, `purchased_after_trial`.
