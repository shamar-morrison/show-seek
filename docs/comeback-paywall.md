# Comeback paywall

A free user who opens the app after 2 days or more away sees the Premium screen, at most once
every 3 days. It closes like any Premium screen; nothing is locked by it.

| A free user who opens the app | Sees it            |
| ----------------------------- | ------------------ |
| Daily                         | Never              |
| Every 2 days                  | About every 4 days |
| Weekly                        | Every time         |

## The settings

The Firestore document `config/comebackPaywall` (public-read, edited in the Firebase console only):

| Field            | Type    | Meaning                                                          |
| ---------------- | ------- | ---------------------------------------------------------------- |
| `enabled`        | boolean | `true` switches it on. Anything else, or no document, is off.    |
| `awayDays`       | number  | Days away before it is due. 2 when missing; 1 is the lowest.     |
| `minDaysBetween` | number  | Days since the last paywall. 3 when missing; 1 is the lowest.    |

`minDaysBetween` only makes a difference when it is longer than `awayDays`. A day is 24 hours. A
change applies the next time someone comes back; no release is needed.

## Who doesn't get it

Subscribers, accounts in their 7-day trial, guests (Premium needs an account) and iOS (purchases
are only set up on Android).

## When it shows

Between 1 and 5 seconds after the app opens, while the user is still on the main tab they landed
on and the prices are loaded. Otherwise it stays owed and the next visit tries again:

- a reminder, link or widget opened another screen, or the user has moved on;
- What's New is showing;
- the one-time "Your free trial has ended" screen is due. It goes first and counts as a paywall;
- the server hasn't confirmed that the account is free. A failed check can make a subscriber look
  free, so being offline never shows a paywall.

Any paywall restarts the `minDaysBetween` wait, including one the user opened. The store rating
request is skipped on a launch that showed the comeback paywall or the "trial has ended" screen.

A return within 30 minutes (another app, a permission dialog) is the same visit.

## Where things are

- `src/utils/comebackPaywall.ts`: the rules.
- `src/services/comebackPaywallService.ts`: what the device remembers, and the server check.
- `src/components/ComebackPaywallOnLaunch.tsx`: when to show it, beside the tab navigator.

Last use is kept on the device, per account (`comebackPaywall_{uid}`), so another phone or a
reinstall counts from its own first use. The Firestore reads (the settings and the account) only
happen after at least a day away.

## Trying it out

In a development build, `EXPO_PUBLIC_FORCE_COMEBACK_PAYWALL=true` in `.env` shows it on every
launch, whatever the settings and the days say. Use a free account whose trial has ended; What's
New and the main-tab rule still apply. Production and preview builds ignore the flag.

## Analytics

The `comeback_paywall` event, with `comeback_action`: `shown`, `dismissed` (left without paying,
however it was closed), `purchased`.
