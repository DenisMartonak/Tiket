# Betting game app: design

Date: 2026-12-04. Status: approved by the owner, with push notifications added at approval.

Items marked **[call]** were chosen by the designer, not asked for by the owner.

## Intent

An Android app for a group of friends. They bet free points (never money) on real
hockey and football matches with real bookmaker odds, and compete on a leaderboard.
The owner is building it for a friend.

## Goals

- Register, see upcoming matches with odds, place single and accumulator bets.
- Win or lose points automatically from real results.
- Two-week rounds feeding a permanent total score and a leaderboard.
- Profile with name and picture, or the first initial of the name if no picture.
- A push notification when a ticket wins or loses.
- Installable as an `.apk`.
- Free to run.

## Non-goals (v1)

- FIFA / national-team football. Not in the friend's final list of leagues. Adding a league must only need a new row in the leagues table.
- Real money, prizes, live (in-play) betting, other markets (over/under, exact score).
- iOS, Play Store, chat. **[call]**
- Notifications about anything other than a ticket's outcome. **[call]**

## Anti-goals

- Never betting must not be a way to climb the leaderboard.
- Nobody can gain points by tampering with the app, the clock, or the API.
- Nobody loses points because a match finished after a reset.

## Rules of the game

### Rounds and score

- A round lasts 14 days. Everyone starts each round with exactly 1000 points.
- When a round is final, `max(0, final balance - 1000)` is added to the total score.
  A bad round never lowers the total.
- Rounds change on Monday at 00:00 Europe/Bratislava, every second Monday,
  following local time across daylight saving changes. The first start date is a
  setting chosen at launch. **[call]**
- A new round starts immediately. The previous one stays "finishing" until all its
  bets are settled, then its profit is added once. Balances are per user, per round,
  so late winnings go to the old round.
- Someone who registers mid-round gets the full 1000 for that round. **[call]**

- Before round 1 (7 December 2026) a practice round runs. It adds nothing to the score, and
  its tickets, decided or not, are deleted when it ends.

### Bets

- A ticket has 1 to 10 selections, each home, draw or away, at most one per match.
  **[call: limit of 10]**
- A ticket belongs to the current round. Every match on it must start before that
  round ends.
- Stake: a whole number, at least 1, at most the current balance. Deducted on placing.
- Total odds are the product of the selections' odds. Payout is stake x total odds,
  rounded down, and includes the stake. **[call: rounding]**
- Odds lock on placing. If the stored odds changed since the user saw them, the bet is
  refused and the new odds are shown for confirmation. **[call]**
- No betting from the scheduled start of a match. The server's clock decides.
- A ticket can be cancelled or edited until the first of its matches starts (added by the
  owner on 2026-12-04). Cancelling returns the whole stake and deletes the ticket. Editing
  replaces the ticket in one step: picks and stake can change, and every pick gets the
  current odds. If the new version is refused, the old ticket stays. **[call: current odds]**
- A ticket wins if every selection wins and loses as soon as one loses.

### Results

- Hockey is settled on regulation time (60 minutes). A match that goes to overtime or
  a shootout is a draw. The bet slip and match screen say so.
- Football is settled on the full-time result, so extra time and penalties in a Champions
  League knockout match do not count.
- Cancelled or postponed match: a single ticket is refunded. In an accumulator that
  selection counts as odds 1.00 and the rest stand. If every selection is void, the
  stake is refunded.
- A match not played within 48 hours of the start time stored when the bet was placed
  counts as postponed. Missing data, such as an exhausted request limit, is never
  treated as postponement. **[call]**
- A result is final once tickets are settled. Only results the feed marks as finished are
  used, and there is no automatic reversal if a feed later corrects itself. **[call]**

### Leaderboard

- Ranks everyone by total score, highest first. Equal scores share a rank.
- Also shows each person's current-round balance, which does not affect rank. **[call]**

## Leagues

| Sport | League | OddsPapi tournament ID |
|---|---|---|
| Hockey | Slovak Extraliga (Tipsport liga) | 236 |
| Hockey | Czech Extraliga | 237 |
| Hockey | NHL | 234 |
| Football | Slovak Superliga | 211 |
| Football | Czech 1. Liga | 172 |
| Football | English Premier League | 17 |
| Football | Italian Serie A | 23 |
| Football | Spanish LaLiga | 8 |
| Football | German Bundesliga | 35 |
| Football | UEFA Champions League | 7 |

This is the list the owner's friend gave on 2026-12-04. It replaced the Austrian leagues,
which are switched off in the database.

## Data feed: what was verified on 2026-12-04

Checked with the owner's free OddsPapi key (base `https://api.oddspapi.io/v4`, `apiKey`
as a query parameter):

- `odds-by-tournaments?bookmaker=pinnacle&tournamentIds=a,b,c&oddsFormat=decimal`
  returns several leagues in one request. All eight leagues returned matches with
  three-way odds. The football response was about 2.9 MB.
- Football full-time market `101`: outcomes `101` home, `102` draw, `103` away.
  Hockey regulation market `153`: `153` home, `154` draw, `155` away.
  The price is at `outcomes.<id>.players["0"].price`.
- Odds rows carry participant IDs but no team names. `fixtures?tournamentId=&from=&to=`
  includes names and status (2 Finished, 3 Cancelled) but no scores.
- `scores?fixtureId=` returns one match with a score per period. `fulltime` is the
  regulation score in both sports and appears only once regulation is over. Checked on a
  football match, a hockey overtime win (`fulltime` 4-4, `result` 4-5), a shootout win
  (`fulltime` 2-2, `result` 3-2) and a live match (no `fulltime`).
- `settlements` returned HTTP 500 in the one attempt. Do not depend on it.
- Hockey odds were available only for that evening and night. Serie A went 10 days out.
- The NHL's own feed, `https://api-web.nhle.com/v1/score/YYYY-MM-DD`, is free, needs no
  key, and gives the score and `gameOutcome.lastPeriodType` (`REG` or not). It is
  undocumented and may change.

Not verified: how the 250 requests a month are counted and when they reset, and at what
hour hockey odds first appear.

## Approaches considered

- **A. Free odds feed (OddsPapi), chosen by the owner.** Real odds at no cost, in
  exchange for infrequent refreshes and late results.
- **B. Paid feed (API-Sports).** Fresher, but a monthly fee, and unconfirmed odds for
  the small leagues.
- **C. Odds computed from team form.** No odds feed needed, but not real odds and easy
  for sharp players to exploit.

The owner also asked about using several API keys. Decided: one key, with data saved to
the database, so usage does not grow with the number of users.

## How it is built

```
OddsPapi ─┐                      ┌─ bets, rounds, scores (database functions)
NHL feed ─┴─> scheduled job ──> Supabase <──> Android app
```

- **App:** React Native with Expo, TypeScript, built locally into a signed release APK.
- **Backend:** Supabase for accounts, database, picture storage and scheduled jobs.
- The app never contacts the feeds. The OddsPapi key is stored only as a Supabase
  secret, never in the app or in version control (`.env` must be ignored).
- The feed code sits behind one small interface, so the provider can be replaced.
- Clients can read what they need but cannot write balances, bets, odds or results.
  Bets are placed only through one database function that checks every rule above in a
  single transaction, including two simultaneous bets with the same points.
- Settling a ticket and closing a round must be safe to run twice without paying twice.

### Request budget (250 a month)

- Odds: two requests (OddsPapi allows five leagues in each, of any sport), twice a day, about 120 a month. Suggested times
  are 08:00 and 15:30 local, before the evening hockey. **[call]**
- Team names: cached, and refreshed only when an unknown team appears.
- NHL results: the NHL feed, not counted.
- Other results: one request per match, only for matches with an unsettled bet, first
  tried about 3 hours after the start and retried sparingly.
- Every request is logged. The job stops at 245 in any rolling 31 days. When results
  need the room, odds drop to once a day, but never lower: two requests a day are always
  reserved for odds, so there is always something to bet on. That leaves roughly 185
  results a month.
- Results beyond that wait. Tickets stay pending, and the round stays "finishing", until
  requests are available or the result is entered by hand. The owner chose this over
  offering fewer matches or finding another results source. Revisit if it happens often.
- The owner can enter a result by hand through a database function run from the
  Supabase dashboard. No admin screen in v1. **[call]** This may be used regularly, so it
  must be simple: a list of matches waiting for a result, and one call taking the match
  and the score. For hockey that is the regulation-time score.

## Accounts and profile

- Email and password, plus a display name at registration. No email confirmation, to
  avoid Supabase's limits on its built-in mail. **[call]**
- A forgotten password is reset by the owner through Supabase. **[call]**
- Anyone with the APK can register. No invite code. **[call]**
- Name (1 to 30 characters, need not be unique) and picture can be changed at any time.
- Without a picture, a coloured circle shows the first letter of the name.
- Tapping someone on the leaderboard opens their profile: name, picture, total score,
  round history, and settled tickets. Pending tickets stay private, so nobody can copy
  them. **[call: big wins are fun to talk about]**

## Screens

Four tabs: Matches, My bets, Leaderboard, Profile. Sign-in and registration come first.

```
┌ Matches ──────── 1000 pts ┐   ┌ Bet slip ─────────────────┐
│ [All] [Hockey] [Football] │   │ Trencin - B. Bystrica     │
│ SLOVAK EXTRALIGA          │   │   Home             1.87 x │
│ Fri 18:00                 │   │ Inter - Como              │
│ Trencin - B. Bystrica     │   │   Draw             3.78 x │
│ [1 1.87] [X 4.01] [2 3.09]│   │ Total odds         7.06   │
│ ...                       │   │ Stake  [ 100 ]            │
│ ▲ 2 picks · 7.06          │   │ Win 706     [ Place bet ] │
└───────────────────────────┘   └───────────────────────────┘
┌ Leaderboard ──────────────┐   ┌ Profile ──────────────────┐
│ Round 7 ends in 4 days    │   │        ( A )  Anna        │
│ 1 (A) Anna   2140   [980] │   │ Total 2140 · Round 980    │
│ 2 (P) Peter  1410  [1320] │   │ Round 6  +640             │
│ 3 (M) Marek   300  [1000] │   │ Round 5    +0             │
└───────────────────────────┘   └───────────────────────────┘
```

- Under All, Hockey and Football, a second row lists the leagues that have matches now.
  Choosing one shows only its matches.
- Light or dark, or the same as the phone. Asked once at the first start, and can be changed
  in Profile. The betting slip stays yellow in both. **[call]**
- Match times are shown in the phone's time zone.
- Matches whose odds are more than 36 hours old are not offered, so one missed refresh
  does not empty the list. **[call]** The odds' last update time is visible.
- My bets shows pending tickets first, then settled ones, with each selection's state.
- Offline or failed requests show a clear message and a retry. A bet is shown as placed
  only after the server confirms it.

## Constraints

- Android 7 or newer, shared as an APK file. Updates are shared the same way and must be
  signed with the same key, which the owner must back up. **[call]**
- The owner creates the free Supabase and Firebase projects.
- The owner's computer has Node 26, JDK 21 and 25, and Android SDK platforms 35 to 37.

## Updates

Added by the owner on 2026-12-04, modelled on their other app, Songie. The app looks at the
latest GitHub release at startup (at most every 12 hours) and on request in Profile. It
downloads the APK, checks the published checksum, the package, the version and the signing
certificate, and opens Android's installer, which always asks the user. "Not now" asks again
after 12 hours. **[call]** Releases are built by GitHub Actions from a version tag.

## Push notifications

Skipped for launch at the owner's request (2026-12-04). The code stays, but a build without
Firebase shows nothing about notifications and never asks for permission.

- Sent to the ticket's owner when it is settled: won (with the payout) or lost (with the
  stake). A fully refunded ticket also sends one, so no ticket ends silently. **[call]**
- One notification per ticket, never one per selection, and never twice for the same
  ticket. An accumulator notifies as soon as it is lost. **[call]**
- Tapping it opens that ticket in My bets.
- Written in the language the app is using on that phone, so the server stores the
  language with each phone's push token. All five languages are covered.
- The app asks for permission after the first bet is placed, not at first launch. Refusing
  changes nothing else. Profile has an on/off switch. **[call]**
- Signing out removes the phone's token, so the next user does not get someone else's
  notifications. Tokens the push service reports as dead are deleted.
- Sent through Firebase Cloud Messaging, directly from Supabase. It is free, and the owner
  must create a Firebase project. Its server key is a Supabase secret. **[call]**
- Sending is separate from settlement: a failed notification never blocks or repeats a
  payout, and is retried a few times.

## Languages

- Slovak, Czech, English, German and Hungarian, all in v1.
- The app follows the phone's language, and falls back to English for any other. It can be
  changed in Profile, and the choice is remembered on the phone. **[call]**
- Covers all interface text, error messages, league names, dates and number formats.
  Plurals must be correct (Slovak and Czech have several forms). Team names stay as the
  feed gives them. **[call]**
- The server returns error codes, and the app translates them.
- The builder writes the translations. A native speaker should read each one before the
  app is shared. A test checks that no language is missing any text.
- Layouts must fit the longest texts, usually German or Hungarian.

## Done means

- A release APK installs on an Android phone, and two people can register, bet and see
  each other on the leaderboard.
- The app can be used in all five languages with no missing or cut-off text.
- A settled ticket produces one notification on a real phone, with the app closed.
- Automated tests cover bet placement, settlement (win, loss, void, overtime), round
  closing with late results, access rules, and the request limit.
- A real match has been fetched, bet on and settled without manual help.

## Left to the builder

Visual style, table layout, libraries, job scheduling details, retry timing, app name and
icon (placeholder is fine), and test tooling.
