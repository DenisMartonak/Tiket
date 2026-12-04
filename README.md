# Tiket

An Android betting game for a group of friends. Points only, no money.

- `app/` is the Android app (Expo, React Native).
- `supabase/` is the server: the rules in `migrations/`, the scheduled job in `functions/`.
- `docs/superpowers/specs/` holds the design with all the rules of the game.

## First setup

You need Node, Docker (only for local testing), the Android SDK, and a JDK (version 21 works) in
`~/.local/share/betting-game/jdk`. Run `npm install` in this folder and in `app/`.

### 1. Server (Supabase, free)

1. Create a project at supabase.com.
2. Under **Authentication, Sign In / Providers, Email**: turn **Confirm email** off and set the
   minimum password length to 8.
3. In this folder:

   ```bash
   npx supabase login
   npx supabase link --project-ref YOUR-PROJECT
   npx supabase db push --remote
   npx supabase functions deploy sync
   npx supabase secrets set --env-file supabase/functions/.env
   ```

   `supabase/functions/.env` holds `ODDSPAPI_KEY` and `CRON_SECRET`, a long random text such as the
   output of `openssl rand -hex 32`. It is never committed.
4. In the dashboard's SQL editor, tell the database how to start the job every 10 minutes. Use the
   same `CRON_SECRET`:

   ```sql
   select vault.create_secret('https://YOUR-PROJECT.supabase.co/functions/v1/sync', 'sync_url');
   select vault.create_secret('YOUR-CRON-SECRET', 'cron_secret');
   ```
5. Set the Monday on which round 1 starts. Until then a practice round runs: everything works, but
   nothing is added to the score. Do not change the date once round 1 has started:

   ```sql
   update settings set value = '2026-12-07' where key = 'round_anchor';
   ```

### 2. Notifications (Firebase, free, optional)

1. Create a project at console.firebase.google.com and add an Android app with the package name
   `sk.tiket.bettinggame`.
2. Save its `google-services.json` as `app/google-services.json`.
3. Under **Project settings, Service accounts**, generate a private key. Then:

   ```bash
   npx supabase secrets set FCM_SERVICE_ACCOUNT="$(cat the-downloaded-file.json)"
   ```

   Delete the downloaded file afterwards. Anyone who has it can send notifications.

### 3. The APK

Copy `app/.env.example` to `app/.env`, fill it in, and run:

```bash
scripts/build-apk.sh
```

The result is `dist/betting-game.apk`. Send it to your friends; they have to allow installing apps
from that source.

**Back up `release.keystore` and `release.password`** from `~/.local/share/betting-game/`. Without
them you cannot update the app, and everybody would have to uninstall it first.

### 4. Releases and automatic updates

The app looks at this repository's latest release when it starts (at most every 12 hours) and from
**Profile, Check for updates**. It downloads a newer APK, checks its checksum and signature, and
opens Android's installer. The repository must be public for this.

**Once:** in the GitHub repository open **Settings, Secrets and variables, Actions** and add two
repository secrets:

| Secret | Value |
| --- | --- |
| `TIKET_KEYSTORE_BASE64` | the output of `base64 -w0 ~/.local/share/betting-game/release.keystore` |
| `TIKET_KEYSTORE_PASSWORD` | the content of `~/.local/share/betting-game/release.password` |

**For every release:**

1. Raise `version` in `app/app.config.ts`, for example to `1.2.1`. Each part must stay below 100.
2. Commit and push, then push a tag with the same number:

   ```bash
   git tag v1.2.1 && git push origin v1.2.1
   ```

GitHub builds, tests and publishes it in about half an hour. If the release needs database changes,
run `npx supabase db push --remote` first, and keep the database working with the older app, because
not everybody updates at once.

### 5. Download page

`site/` is the page to send to friends: https://denismartonak.github.io/Tiket/. Its button always
leads to the newest release, so it needs no change when a new version comes out. Turn it on once in
**Settings, Pages, Source: GitHub Actions**, then run **Actions, Website, Run workflow**. After that,
every pushed change in `site/` is published by itself.

## Running the game

All of this happens in the SQL editor of the Supabase dashboard.

**Enter a result by hand**, for example when the month's free requests have run out. For hockey
enter the score after 60 minutes. A result is final.

```sql
select * from matches_waiting_for_result;
select settle_match('MATCH-ID', 3, 1);   -- home, away
select void_match('MATCH-ID');           -- cancelled: stakes are returned
```

**Reset a forgotten password.** There is no email for this. Choose a temporary one and tell the player:

```sql
update auth.users set encrypted_password = extensions.crypt('NEW-PASSWORD', extensions.gen_salt('bf'))
where email = 'player@example.com';
```

**See how many requests are used** (the job stops at 245 in 31 days):

```sql
select * from feed_usage();
```

**Check that the job runs:** Edge Functions, `sync`, Logs. Each run reports its errors.

**Remove a league:** `update leagues set active = false where code = 'the_code';` Its matches disappear within 36 hours.

**Add a league:** ten fit into the free requests, so switch one off first. Find its tournament ID in OddsPapi and add a row. Its name must also be added
under `leagues` in each file of `app/src/i18n/locales/`, followed by a new APK.

```sql
insert into leagues (id, sport, code, sort) values (12345, 'football', 'new_code', 13);
```

## Development

```bash
npx supabase start                  # local server with demo matches
npx supabase test db                # rules of the game
npx vitest run                      # feeds and scheduled job
cd app && npm test                  # app
cd app && npx expo start --web      # try the app in a browser
```

`app/.env` must then point to the address and key printed by `npx supabase status`.
