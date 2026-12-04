# Betting Game App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An Android APK where friends bet free points on real hockey and football matches, with two-week rounds, a leaderboard and win/loss notifications.

**Architecture:** All rules live in Postgres functions on Supabase; clients only read tables and call a few RPCs. One scheduled Edge Function (`sync`) fetches odds and results, settles, closes rounds and sends pushes. The Expo app is a thin client.

**Tech Stack:** Supabase (Postgres, Auth, Storage, Edge Functions, pg_cron, pg_net), pgTAP, TypeScript, Vitest, React Native with Expo SDK 58, expo-router, TanStack Query, i18next, jest-expo, Firebase Cloud Messaging HTTP v1.

**Spec:** `docs/superpowers/specs/2026-12-04-betting-game-design.md`

**Execution:** Native, in this session. The owner asked to start building once the plan was written.

## Global Constraints

- Rounds: 14 days, start 1000, change Monday 00:00 `Europe/Bratislava`. Profit is `max(0, balance - 1000)`.
- Tickets: 1 to 10 selections, one per match, whole stake of at least 1. Payout is `floor(stake * product(odds))`.
- Void selections count as 1.00. All void means refund. Postponed means over 48 hours after the start stored on the selection.
- Odds older than 36 hours cannot be bet on.
- Request limit: 245 per rolling 31 days, all attempts counted.
- Leagues and market IDs exactly as in the spec tables. Bookmaker `pinnacle`.
- Languages: `sk`, `cs`, `en`, `de`, `hu`. Fallback `en`.
- Android 7 (API 24) or newer. If Expo SDK 58 requires a higher minimum, stop and tell the owner.
- `.env`, `app/.env`, `google-services.json`, keystores and service-account files are never committed. The OddsPapi key never reaches `app/`.
- All point amounts are `bigint`. A potential payout over 10^15 is refused as `payout_too_large`, so numbers stay exact in JavaScript.
- Every `security definer` function sets `search_path = ''`. Execute is revoked from `public` and `anon`, then granted explicitly.

## Review Focus

1. The phone loses the reply after placing a bet and the user taps again: exactly one ticket and one deduction (Task 3).
2. Two people use one phone in turn: no cached bets, slip or notifications carry over (Tasks 9 and 12).
3. Names such as `Žofia`, `  anna`, or one starting with an emoji: the initial is a whole, sensible character (Task 8).
4. The round changes while a bet slip is open: the bet is refused or lands in the new round, and the balance shown refreshes (Tasks 3 and 10).
5. A stake typed or pasted as `12.5`, `1 000` or `-5`: never silently becomes a different bet (Task 10).

## File Structure

```
supabase/
  config.toml, seed.sql
  migrations/  0001_schema  0002_rounds_access  0003_betting  0004_settlement
               0005_push  0006_sync_support  0007_storage  0008_cron
  tests/       one pgTAP file per migration that has behaviour
  functions/
    sync/index.ts              HTTP entry: checks secret, runs the job
    _shared/feeds/types.ts     provider interface
    _shared/feeds/oddspapi.ts  parse and fetch OddsPapi
    _shared/feeds/nhl.ts       parse and fetch NHL scores
    _shared/budget.ts          pure request-limit decisions
    _shared/job.ts             orchestration, with injected dependencies
    _shared/push.ts            FCM auth, messages, sending
  functions-tests/             Vitest tests and recorded fixtures
app/
  app.config.ts
  app/                         routes: _layout, (auth)/, (tabs)/, slip, ticket/[id], player/[id]
  src/lib/                     supabase, api, errors, format, slip, push, session
  src/i18n/                    index.ts, locales/{sk,cs,en,de,hu}.json
  src/components/, src/theme.ts
scripts/build-apk.sh
README.md                      setup, manual results, backup of the signing key
```

Migration files use the CLI's timestamp prefix; the numbers above give the order.

---

### Task 1: Repository, local Supabase and schema

**Files:** Create `.gitignore`, `package.json` (root: Vitest, `supabase` as dev dependency), `supabase/config.toml`, migration `schema`, `supabase/seed.sql`; test `supabase/tests/schema.test.sql`.

**Interfaces — Produces** (tables in `public`):
- `leagues(id int pk, sport text 'hockey'|'football', code text unique, sort int, active bool)`; codes `nhl, cz_hockey, sk_hockey, at_hockey, sk_football, cz_football, at_football, it_football`
- `teams(sport, id int, name, primary key (sport, id))`
- `matches(id text pk, league_id, home_team_id int, away_team_id int, home_name, away_name, starts_at, status 'scheduled'|'finished'|'void', odds_home, odds_draw, odds_away numeric(8,3), odds_updated_at, home_score int, away_score int, outcome 'home'|'draw'|'away', result_attempts int default 0, next_result_check_at)`
- `rounds(id bigint identity, number int unique, starts_at, ends_at, closed_at)`
- `profiles(id uuid pk -> auth.users, name, avatar_path, total_score bigint default 0, created_at)`
- `balances(user_id, round_id, balance bigint check >= 0, pk(user_id, round_id))`
- `round_results(user_id, round_id, final_balance bigint, profit bigint, pk(user_id, round_id))`
- `tickets(id uuid pk, client_ref uuid, user_id, round_id, stake bigint, total_odds numeric, potential_payout bigint, status 'pending'|'won'|'lost'|'refunded', payout bigint default 0, created_at, settled_at, unique(user_id, client_ref))`
- `ticket_selections(ticket_id, match_id, pick, odds numeric(8,3), starts_at, result 'pending'|'won'|'lost'|'void', pk(ticket_id, match_id))`
- `settings(key text pk, value text)`, seeded with `round_anchor = 2026-11-30`

- [ ] **Step 1:** `git init -b main`, write `.gitignore` first, and confirm `git check-ignore .env` prints `.env`. Commit the docs, then work on branch `build-v1`.
- [ ] **Step 2:** `npx supabase init`, then `npx supabase start`. Expected: local URL and keys printed.
- [ ] **Step 3:** Write `schema.test.sql`: all tables exist, `leagues` holds exactly the eight IDs `234,237,236,256,211,172,45,23`, every table has row level security enabled, a negative balance is rejected.
- [ ] **Step 4:** `npx supabase test db`. Expected: FAIL, tables missing.
- [ ] **Step 5:** Write the migration. Leagues and the anchor go in the migration, not `seed.sql`, because hosted deploys skip the seed. `seed.sql` holds demo matches for local use only.
- [ ] **Step 6:** `npx supabase db reset && npx supabase test db`. Expected: PASS. Commit.

### Task 2: Rounds, registration and access rules

**Files:** migration `rounds_access`; test `supabase/tests/rounds_access.test.sql`.

**Interfaces — Produces:**
- `round_bounds(p_at timestamptz) returns table(number int, starts_at timestamptz, ends_at timestamptz)`, number 1 starting at the anchor
- `ensure_round(p_at timestamptz default now()) returns public.rounds`: creates the round and a 1000 balance for every profile; safe to repeat
- trigger on `auth.users` insert: creates the profile from `raw_user_meta_data->>'name'` and a balance in the current round
- `leaderboard` view (`security_invoker`): `user_id, name, avatar_path, total_score, round_balance, rank`

- [ ] **Step 1:** Write failing tests:
  - `round_bounds('2026-12-04 12:00+01')` is number 1, from `2026-11-29 23:00Z` to `2026-12-13 23:00Z`.
  - The round containing 2027-03-28 starts and ends at local midnight, so it lasts one hour less than 14 days.
  - Calling `ensure_round()` twice leaves one round and one balance per user.
  - A user inserted mid-round has balance 1000. Name `'  Anna '` is stored as `Anna`. A missing name becomes `Player`. A 40-character name is cut to 30.
  - Totals 50, 50, 10 rank 1, 1, 3.
  - As `authenticated`: can update own `name` and `avatar_path`; cannot update own `total_score`, anyone else's profile, or any `balances`, `matches`, `rounds` or `tickets` row. A name of 0 or 31 characters is rejected.
  - Another user's pending ticket and its selections are invisible; their settled ticket is visible. `anon` reads nothing.
- [ ] **Step 2:** Run, expect FAIL. Implement with local-date arithmetic and `at time zone 'Europe/Bratislava'`, never by adding 14 x 24 hours. Protect profile columns with column-level grants.
- [ ] **Step 3:** Run, expect PASS. Commit.

### Task 3: Placing bets

**Files:** migration `betting`; test `supabase/tests/betting.test.sql`; concurrency test `supabase/functions-tests/concurrency.test.ts`.

**Interfaces — Produces:** `place_bet(p_ref uuid, p_stake bigint, p_selections jsonb) returns uuid`, granted to `authenticated`. Selections are `[{"match_id": text, "pick": "home"|"draw"|"away", "odds": number}]`.
Failures raise `P0001` with `message` set to one of: `not_signed_in, invalid_stake, invalid_selection, too_many_selections, duplicate_match, match_unavailable, match_started, match_after_round, odds_changed, insufficient_points, payout_too_large`. `odds_changed` carries `detail` = JSON array of `{match_id, pick, odds}` with current values.

- [ ] **Step 1:** Write failing tests:
  - Stake 100 on 1.870 and 3.780: balance 900, total odds `7.0686`, potential payout 706.
  - One failing case for every code above, each leaving balance and ticket count unchanged. Include: 11 selections, zero selections, the same match twice, stakes 0 and 1001, a match starting exactly at the round's end, and odds 37 hours old.
  - The same `p_ref` twice returns the same ticket ID and deducts once, even if the odds changed or the match started in between.
  - With the old round over, a bet creates the new round and is charged to its fresh 1000.
  - Concurrency: two parallel 600-point bets with different refs leave one ticket, one `insufficient_points`, and balance 400. Two parallel calls with the same ref leave one ticket.
- [ ] **Step 2:** Run, expect FAIL. Implement in this order: sign-in, `ensure_round`, lock the balance row, look up `p_ref`, validate, deduct, insert. The lock must come before the ref lookup, or parallel retries race.
- [ ] **Step 3:** Run `npx supabase test db` and `npx vitest run concurrency`, expect PASS. Commit.

### Task 4: Settlement and closing rounds

**Files:** migration `settlement`; test `supabase/tests/settlement.test.sql`.

**Interfaces — Produces** (`service_role` only):
- `settle_match(p_match text, p_home int, p_away int) returns boolean`: regulation score; false if the match was already finished or void
- `void_match(p_match text) returns boolean`
- `reschedule_match(p_match text, p_starts_at timestamptz) returns void`: also voids pending selections moved by over 48 hours
- `close_rounds() returns int`: number of rounds closed
- `matches_waiting_for_result` view: `match_id, league, home_name, away_name, starts_at, pending_tickets`
- Internal `resolve_tickets(p_match text)`, shared by the functions above

- [ ] **Step 1:** Write failing tests:
  - Winning single: stake 100 at 1.87 pays 187. Losing single: pays 0.
  - Accumulator: lost at its first lost selection while others are pending; won only when all have won.
  - 100 on 2.00 and 3.00 with the second void pays 200. All void: status `refunded`, stake returned.
  - Hockey 2-2 settles as a draw.
  - A selection stored more than 48 hours before the match's new start is void even if the match is later played. A bet placed after the reschedule stands. A move of exactly 48 hours stands.
  - Calling `settle_match` twice, or `settle_match` after `void_match`, pays once and returns false.
  - Round closing: balances 1640, 1000, 300 add 640, 0, 0. A round with a pending ticket stays open, and its late win counts in the old round and leaves the new balance at 1000. Calling `close_rounds()` twice adds once.
  - `authenticated` gets permission denied on all of these, and cannot read the waiting view.
- [ ] **Step 2:** Run, expect FAIL. Implement. Lock tickets in ID order to avoid deadlocks. `close_rounds` must take the same round lock as `place_bet`, so no ticket can enter a round while it closes.
- [ ] **Step 3:** Run, expect PASS. Commit.

### Task 5: Push tokens and outbox

**Files:** migration `push`; test `supabase/tests/push.test.sql`.

**Interfaces — Produces:**
- `push_tokens(token text pk, user_id, lang, updated_at)`; no direct client access
- `register_push_token(p_token text, p_lang text)` and `unregister_push_token(p_token text)`, for `authenticated`. Registering a known token moves it to the caller.
- `push_outbox(ticket_id, token, state 'queued'|'sending'|'sent'|'failed', attempts int, next_attempt_at, pk(ticket_id, token))`, filled by a trigger when a ticket leaves `pending`
- `claim_pushes(p_limit int) returns table(ticket_id uuid, token text, lang text, status text, stake bigint, payout bigint)`, marks rows `sending`
- `finish_push(p_ticket uuid, p_token text, p_result text)`, where result is `sent`, `retry` or `dead_token`. `retry` requeues after 5 minutes and becomes `failed` at 3 attempts. `dead_token` deletes the token and its queued rows.

- [ ] **Step 1:** Write failing tests: one row per ticket and phone; none for users without a phone; settling twice queues once; a claimed row is not claimed again; three retries end in `failed`; a token registered by Anna then Peter receives only Peter's tickets, and Anna's queued rows for it are gone; language `fr` is stored as `en`; a user cannot unregister someone else's token.
- [ ] **Step 2:** Run, expect FAIL. Implement. A row left in `sending` after a crash is never resent: the spec forbids duplicates, so a lost notification is the accepted failure.
- [ ] **Step 3:** Run, expect PASS. Commit.

### Task 6: Feeds and request limit

**Files:** `_shared/feeds/{types,oddspapi,nhl}.ts`, `_shared/budget.ts`, migration `sync_support`; tests `functions-tests/{oddspapi,nhl,budget}.test.ts`, recorded responses in `functions-tests/fixtures/`.

**Interfaces — Produces:**
```ts
type Sport = 'hockey' | 'football'
interface OddsRow { matchId: string; leagueId: number; homeTeamId: number; awayTeamId: number;
  startsAt: string; odds: { home: number; draw: number; away: number } }
interface FixtureRow { matchId: string; leagueId: number; startsAt: string;
  status: 'scheduled' | 'finished' | 'cancelled';
  home: { id: number; name: string }; away: { id: number; name: string } }
type ResultAnswer = { kind: 'final'; home: number; away: number } | { kind: 'not_finished' }
interface Feed {
  odds(sport: Sport, leagueIds: number[]): Promise<OddsRow[]>
  fixtures(leagueId: number, from: string, to: string): Promise<FixtureRow[]>
  result(sport: Sport, matchId: string): Promise<ResultAnswer> }
// nhl.ts
nhlResult(homeName: string, awayName: string, startsAt: string, fetchFn): Promise<ResultAnswer | { kind: 'not_found' }>
// budget.ts
interface Usage { total: number; extras: number }   // rolling 31 days; extras = all but reserved odds
canSpend(purpose: 'odds_reserved' | 'odds_optional' | 'result' | 'fixtures', usage: Usage, count: number): boolean
```
- `feed_requests(id, purpose, endpoint, ok bool, created_at)` and `feed_usage()` returning `total, extras`, `service_role` only

- [ ] **Step 1:** Record fixtures: trim the saved odds responses to two matches per league, with no key in any file. Spend up to four requests on a finished football match, a hockey match decided after regulation, and one still scheduled, to settle the spec's unverified score formats. If a format differs from the spec, update the spec.
- [ ] **Step 2:** Write failing tests:
  - Odds parse with the right home, draw and away values for markets 101 and 153. Rows with a missing market, an inactive or suspended price, or a price of 1 or less are dropped without failing the rest.
  - Hockey uses `p1 + p2 + p3`, so an overtime win is a draw. Football uses regular time. A match without its final marker is `not_finished`.
  - NHL: `REG` 4-1 stays 4-1. `OT` or `SO` 3-2 becomes 2-2. A live game is `not_finished`. A 01:00 Bratislava start is looked up on the previous US Eastern date. Names match on the club name, such as `Toronto Maple Leafs` and `Maple Leafs`.
  - Errors thrown by the client never contain the API key.
  - Budget: reserved odds are allowed while `total + count <= 245`. Results and fixtures also need `extras + count <= 183`, which is 245 minus 62 reserved. Optional odds need `extras + count <= 163`, so results keep priority.
- [ ] **Step 3:** Run `npx vitest run`, expect FAIL. Implement. Shared modules use no `Deno` globals, so Vitest can load them. The 15:30 refresh is the reserved one, because hockey odds appear late; 08:00 is optional.
- [ ] **Step 4:** Run, expect PASS. Commit.

### Task 7: The scheduled job and sending pushes

**Files:** `_shared/job.ts`, `_shared/push.ts`, `sync/index.ts`, migration `cron`; tests `functions-tests/{job,push}.test.ts`.

**Interfaces — Produces:**
- `runJob(deps: { db: JobDb; feed: Feed; nhl: typeof nhlResult; push: PushSender; now: Date }): Promise<JobReport>`. `JobDb` is an interface over the Task 2 to 6 functions, with a Supabase implementation and an in-memory fake.
- `pushText(lang, status, stake, payout): { title: string; body: string }` in five languages
- `PushSender.send(token, text, ticketId): Promise<'sent' | 'retry' | 'dead_token'>`
- `POST /functions/v1/sync` with header `x-cron-secret`; anything else gets 401

Each run, every 10 minutes: ensure the round, refresh odds if a slot (08:00, 15:30 local) is due, check due results, close rounds, send pushes. A failure in one stage is reported and does not stop the later ones.

- [ ] **Step 1:** Write failing tests:
  - A slot runs once. After a failure it is retried once, then waits for the next slot.
  - An unknown team triggers one `fixtures` request for its league, at most once a day. The match stays unlisted until it has names.
  - Finished or void matches are never reopened by an odds refresh. A changed start goes through `reschedule_match`.
  - Results are requested only for matches with pending selections, first 3 hours after the start, then after 1, 3, 12 and 24 more hours.
  - From 24 hours after the start, `not_finished` leads to one `fixtures` lookup: cancelled is voided, moved is rescheduled, and still unplayed at 48 hours is voided. When the limit blocks the lookup, nothing is voided.
  - NHL matches use the NHL feed and no counted requests. After three `not_found` answers they use OddsPapi.
  - Push: a 404 `UNREGISTERED` is `dead_token`; 429 and 5xx are `retry`; a timeout is recorded as `sent`, because delivery is unknown. With no Firebase secret, sending is skipped and rows stay queued.
  - `pushText` is non-empty and contains the payout for a win in all five languages.
- [ ] **Step 2:** Run, expect FAIL. Implement. FCM uses HTTP v1 with a service-account JWT signed by WebCrypto, Android channel `results`, `tag` = ticket ID, and `data.ticketId`. Queued rows older than 24 hours are dropped instead of sent.
- [ ] **Step 3:** The cron migration schedules `pg_net` to post to the function, reading its URL and secret from Vault, and does nothing while those are unset.
- [ ] **Step 4:** Run the tests, expect PASS. Then run `npx supabase functions serve` and call `sync` once with the real key: `matches` holds rows with names and odds. Commit.

### Task 8: App foundation, languages and shared logic

**Files:** `app/` via `create-expo-app`, `app/app.config.ts`, `src/i18n/*`, `src/lib/{format,errors}.ts`, `src/theme.ts`, `src/components/{Avatar,Button,Screen,StateMessage}.tsx`; tests alongside as `*.test.ts(x)`.

**Interfaces — Produces:**
- `initialOf(name: string): string`; `formatPoints(n, lang)`, `formatOdds(n, lang)`, `formatKickoff(iso, lang)`
- `errorKey(error: unknown): string`, an `errors.*` translation key, with `errors.network` and `errors.unknown` as fallbacks
- `setLanguage(lang)`, `currentLanguage()`, persisted on the phone
- `<Avatar name path size />`, `<StateMessage kind="loading"|"empty"|"error" onRetry? />`

- [ ] **Step 1:** Scaffold, then load the `frontend-design` skill and set colours, type and spacing in `theme.ts`. The odds button is the most-used control and must be at least 48 dp high.
- [ ] **Step 2:** Write failing tests:
  - All five locale files have identical keys, apart from plural suffixes. Each has every plural form `Intl.PluralRules` lists for its language, and no empty values.
  - Every `place_bet` error code and every league code has a translation.
  - Phone language `sk-SK` gives `sk`, and `fr` gives `en`. A saved choice wins over the phone's.
  - `initialOf`: `'Žofia'` gives `Ž`, `'  anna'` gives `A`, `'👍🏽 Bob'` gives `👍🏽`, and `''` gives `?`.
- [ ] **Step 3:** Run `npx jest`, expect FAIL. Implement, and confirm `Intl` plural rules and segmentation work in Hermes, adding a polyfill if not. Run again, expect PASS. Commit.

### Task 9: Sign-in, session and profile

**Files:** migration `storage`; `src/lib/{supabase,session,api}.ts`, `app/_layout.tsx`, `app/(auth)/{sign-in,sign-up}.tsx`, `app/(tabs)/profile.tsx`, `app/player/[id].tsx`; tests `supabase/tests/storage.test.sql`, `session.test.ts`, `sign-up.test.tsx`.

**Interfaces — Produces:**
- `avatars` bucket: public read, 2 MB, JPEG, PNG or WebP, writes only under `<own user id>/`
- `useSession(): { userId: string | null; loading: boolean }`, `signOut(): Promise<void>`
- `api.ts` query hooks: `useMatches, useCurrentRound, useMyBalance, useLeaderboard, useMyTickets, useTicket, usePlayer`; mutations `usePlaceBet, useUpdateName, useUploadAvatar`

- [ ] **Step 1:** Write failing tests: writing to another user's avatar folder is denied. Sign-up needs a name of 1 to 30 characters, a valid email and a password of at least 8, with translated messages. `signOut` unregisters the push token first, then clears the query cache and the bet slip, and still signs out if unregistering fails.
- [ ] **Step 2:** Implement. Email confirmation is off in `config.toml`. Pictures are cropped square, resized to 512 px JPEG and uploaded under a new file name, then the old file is deleted. Profile shows total, round balance, round history, language, notification switch and sign out. Player shows the same history plus settled tickets.
- [ ] **Step 3:** Run both test suites, expect PASS. Commit.

### Task 10: Matches and bet slip

**Files:** `src/lib/slip.ts`, `app/(tabs)/index.tsx`, `app/slip.tsx`, `src/components/{MatchCard,OddsButton,SlipBar}.tsx`; tests `slip.test.ts`, `slip-screen.test.tsx`.

**Interfaces — Produces:** slip store with `toggle(match, pick)`, `remove(matchId)`, `applyNewOdds(rows)`, `clear()`, `totalOdds()`, `payout(stake)`, and `ref`, a UUID that changes whenever picks, odds or stake change; `parseStake(text: string): number | null`.

- [ ] **Step 1:** Write failing tests:
  - Tapping the same pick removes it, another pick on that match replaces it, and an eleventh match is refused with a message.
  - `payout(100)` for 1.870 and 3.780 is 706, and 100 at 1.15 is 115, not 114. Compute in integer thousandths with `BigInt`.
  - `parseStake`: `'100'` gives 100; `'12.5'`, `'1 000'`, `'-5'`, `'0'` and `''` give null, and the button is disabled.
  - After a network error, retrying sends the same `ref`. After `odds_changed`, the new odds are shown and a second tap is needed. After any refusal the balance is refetched.
  - A started match is marked in the slip and blocks placing until removed.
- [ ] **Step 2:** Implement. Matches are grouped by league with All, Hockey and Football filters, the balance in the header, the odds' update time, pull to refresh, and the regulation-time note on hockey. The list shows only matches that are scheduled, not started, within the current round, and have odds at most 36 hours old.
- [ ] **Step 3:** Run, expect PASS. Commit.

### Task 11: My bets and leaderboard

**Files:** `app/(tabs)/{bets,leaderboard}.tsx`, `app/ticket/[id].tsx`, `src/components/{TicketCard,LeaderboardRow}.tsx`; tests `ticket-card.test.tsx`, `leaderboard.test.tsx`.

- [ ] **Step 1:** Write failing tests: pending tickets come first. A ticket shows stake, total odds, possible or actual payout, and each selection's state with score. Won, lost and refunded differ by text and icon, not only colour. The leaderboard shows shared ranks, highlights the signed-in user, and gives the days left in the round with correct Slovak plurals for 1, 3 and 5 days. Tapping a row opens `player/[id]`.
- [ ] **Step 2:** Implement, run, expect PASS. Commit.

### Task 12: Notifications in the app

**Files:** `src/lib/push.ts`, `app/_layout.tsx`, `app/(tabs)/profile.tsx`; test `push.test.ts`.

**Interfaces — Produces:** `enablePush(): Promise<'on' | 'denied' | 'unavailable'>`, `disablePush()`, `syncPushToken()`, called at start, on sign-in, and on token or language change.

- [ ] **Step 1:** Write failing tests: permission is first asked after a successful bet, and only once. Refusal leaves the app working and the switch off. Changing language re-registers with the new one. Tapping a notification opens `/ticket/<id>`, also from a cold start, and after sign-in if signed out. A build without Firebase returns `unavailable` and does not crash.
- [ ] **Step 2:** Implement with `expo-notifications` device tokens and channel `results`. `app.config.ts` includes `google-services.json` only if the file exists. Run, expect PASS. Commit.

### Task 13: Release APK, deployment and real check

**Files:** `scripts/build-apk.sh`, `README.md`.

- [ ] **Step 1:** Install a Temurin JDK of the version this React Native release requires under `~/.local/share/`, with its checksum verified. No system packages.
- [ ] **Step 2:** `build-apk.sh` runs `expo prebuild` and Gradle `assembleRelease`, signs with a keystore outside the repository, and stops if `app/.env` points to a local address. Expected: `dist/betting-game.apk`, and `apksigner verify` passes.
- [ ] **Step 3:** Confirm that the minimum SDK is 24 and that the unpacked APK contains neither the OddsPapi key nor the Supabase service key.
- [ ] **Step 4 (needs the owner):** Create the Supabase and Firebase projects and sign in to the Supabase CLI. Then push migrations, deploy `sync`, set the secrets, and set the round start date.
- [ ] **Step 5 (needs the owner's phone):** Install the APK, register two people, check all five languages for cut-off text, place a bet, let it settle, and receive the notification with the app closed.
- [ ] **Step 6:** Write the README: setup, entering results by hand, resetting passwords, adding a league, backing up the signing key. Commit.
