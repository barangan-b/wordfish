# Private Duels on Supabase Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Status:** built. Approved by the owner on 2026-12-31, starting with one project, now named `wordfish-dev`.

**Goal:** Two people on different networks can play a whole private duel through the owner's Supabase project.

**Architecture:** The rules in `supabase/schemas/duels.sql` move to Supabase almost unchanged. The app gets a second `DuelApi`, which signs guests in without an account, calls the same functions, and listens on a private live channel. The local server stays for development and tests.

**Tech Stack:** The existing app, plus `@supabase/supabase-js` 2.121.0. On the server: Postgres 17, Supabase Auth, Realtime and `pg_cron`.

**Spec:** [Live duels design](../specs/2026-12-30-duels-design.md). The local part was built from [this plan](2026-12-30-private-duel-rooms.md).

## Not in this plan

Public matches, CAPTCHA, Vercel and match history. Nothing is uploaded to GitHub until the owner asks.

## What was checked on 2026-12-31

Read-only, through the `supabase-wordfish` connection:

| Checked | Found |
| :--- | :--- |
| Project | Empty: no tables of ours, no migrations, no users. Postgres 17.12 |
| Guest sign-in | **On** |
| `pg_cron` 1.6.4, `http` 1.6 | Available, not installed |
| `realtime.send` | `(payload jsonb, event text, topic text, private boolean default true)`, as the rules expect. It adds a random `id` to the payload. If it fails, it only logs a warning |
| `realtime.messages` | Row level security on, no policies. The `postgres` role may add policies, but not alter the table |
| Default rights | New functions in `public` can still be run by everyone, so the grants loop in `duels.sql` is needed |
| Event triggers | One turns on row level security for new tables in `public`. It doesn't affect the `duel` schema |
| Advisors | Two warnings, both about Supabase's own `rls_auto_enable()`. Nothing to do |
| Word lists | 2,000 answers and 8,844 allowed words, already public on GitHub, and the same as in this folder |

**Not visible from here:** whether "Allow public access" is off in the Realtime settings. A test in Task 5 finds out. It was on, and the owner turned it off on 2026-12-31.

## For the owner

- [x] Turn on anonymous sign-ins.
- [x] Turn off **Allow public access** in Supabase under Realtime, Settings. Without this, strangers could use the project's live channels for their own chatter. They still couldn't see or change a duel.
- [x] **Decide: one project or two?** The design wanted one for testing and one real. The owner chose one for now, and a second before Wordfish goes online.
  - **One for now (recommended).** Nothing is online yet, so there are no real players to disturb. Make the second one just before Wordfish goes online. Tasks 1 and 2 leave files that set it up the same way.
  - **Two from the start.** Safer later, but there are two to set up and keep awake now, and the connection in this folder reaches only the first.

## Global Constraints

- Change nothing in Supabase before the owner approves this plan.
- Use only the MCP server `supabase-wordfish`. Never the general Supabase connector, which belongs to another account. It loads only in this exact folder, so don't use a worktree.
- Never run `supabase/local/stand-ins.sql` on Supabase.
- The repo is public. No real name, email, database password or secret key in any file. The project address and the publishable key are safe to ship. No test may need a secret key.
- Install with `bun add --exact`. Run tests with `bun run test`, never `bun test`.
- Solo play stays offline, and its first download grows by less than 10 KB.
- `bun run check` and `bun run test:e2e` never reach Supabase. Only `bun run test:live` does.
- Supabase allows 30 new guests an hour from one network. One `test:live` run makes at most 5.
- Commit to the branch `duels-supabase` after each task. Upload only when the owner asks.

## Review Focus

1. The live channel can't open, as on some school networks or when 200 players are connected: the match still works, by asking every 2 seconds (Task 3).
2. The waiting room turns into round 1, and the app listens to the same match again: live messages keep coming (Task 3).
3. The device's clock is wrong by hours, so an expired sign-in looks valid: the app renews it once and carries on (Task 3).
4. The saved guest is gone in the middle of a match: the player reads "That duel is over", and no new guests are made in a loop (Task 3).
5. The project is paused: "Duels are unavailable right now" within 8 seconds, and solo still works (Tasks 3 and 4).

## Decisions made while planning

- **The rules go in as one hand-written migration.** Supabase's schema diff skips data and may skip grants, so it could lose the settings row and the permissions. A fingerprint of every function, column and permission then proves that Supabase matches the file.
- **The database fetches the word lists from GitHub itself,** from one fixed commit, and checks their count and checksum. That avoids copying 8,844 words by hand. The `http` extension is removed again right after.
- **A guest is made only when someone creates or joins a room.** Opening the Duel screen makes none. This saves sign-ins and stores nothing about people who only look.
- **Identity:** the installed app keeps the guest in `localStorage`, so a reload or restart is the same player, and all tabs of one browser are one player. `bun run dev` uses `sessionStorage`, so two tabs are two players there. In a real build, use a private window or a second browser.
- **Live tests play fair.** They work out the word from the colors with `src/engine/`, so nothing on the server has to give it away.
- **The Supabase library is a separate file of about 61 KB** (compressed), loaded when Duel opens. The installed app also saves it in the background, as it does the duel screens, so an update can't leave an old version without it.
- **Live messages are a shortcut, not the truth.** A new project may drop the first ones until its live service has started. The app then catches up through its heartbeat, every 10 seconds.

## Files

| File | Responsibility |
| :--- | :--- |
| `supabase/schemas/duels.sql` | Gains the live channel's policy and the guest clean-up |
| `supabase/migrations/<version>_duels.sql` | What was run on Supabase. Never edited afterwards |
| `supabase/setup/words.sql`, `jobs.sql` | Word lists and scheduled jobs. Safe to run again |
| `supabase/fingerprint.sql` | One query that lists everything the rules consist of |
| `supabase/local/stand-ins.sql` | Gains small versions of the tables the new rules touch |
| `src/duel/project.ts` | The project's address and publishable key |
| `src/duel/supabaseApi.ts` | The second `DuelApi`. Small, and part of the first download |
| `src/duel/supabaseClient.ts` | The only app file that imports the library |
| `tests/live/` | Tests against the real project |

---

### Task 1: Rules that are ready for Supabase

**Files:** Modify `supabase/schemas/duels.sql`, `supabase/local/stand-ins.sql`, `supabase/local/database.ts`. Create `supabase/fingerprint.sql`. Test: `supabase/tests/live.test.ts`, `supabase/tests/guests.test.ts`, `supabase/tests/migrations.test.ts`.

**Interfaces**
- Produces, in SQL:
  - policy `duel players can listen` on `realtime.messages`, `for select to authenticated`. No other policy, so nobody can send
  - `duel.settings.guests_for interval not null default '30 days'`
  - `duel.forget_guests() returns void`, which players cannot run
- Produces, in `database.ts`: `loadSchema(sql: PGlite, paths: string[]): Promise<void>`, which runs the stand-ins and then the given files, without words or the movable clock
- Produces: `fingerprint.sql`, a single `select` returning rows of `kind, name, detail`, sorted

**The policy's condition.** `case` keeps Postgres from casting a topic that isn't a match:

```sql
extension = 'broadcast' and case
  when (select realtime.topic()) ~ '^duel:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
  then duel.is_member(substr((select realtime.topic()), 6)::uuid)
  else false
end
```

**The fingerprint** covers the schema `duel`, `public.duel_*` and policies on `realtime.messages`: each function's argument types, `md5(prosrc)`, `prosecdef`, `provolatile`, `proconfig` and who of `anon`, `authenticated` and `service_role` may run it; each column's type, default and null rule; each index name; each table's row level security; each policy's name, command and roles. It leaves out anything that differs between Postgres versions, because PGlite is version 19 and Supabase is 17.

- [x] **Step 1:** Add to the stand-ins: `realtime.messages (topic text, extension text, payload jsonb, event text, private boolean)` with row level security on and `select, insert` granted to `anon` and `authenticated`; `realtime.topic()`, which reads the setting `realtime.topic`; `auth.users (id uuid primary key, is_anonymous boolean, created_at timestamptz, last_sign_in_at timestamptz)`; `auth.sessions (user_id uuid references auth.users on delete cascade, created_at timestamptz, updated_at timestamptz, refreshed_at timestamp)`. Grant `usage` on schema `realtime`.
- [x] **Step 2: Failing tests** in `live.test.ts`, with one row in `realtime.messages` for a match
  - with the topic set to the match, both players see 1 row. A third guest and `anon` see 0
  - a player of another match sees 0
  - the topics `duel:`, `duel:x` and `room-1` give 0 rows and no error
  - a player's `insert` into `realtime.messages` is refused with "row-level security"
- [x] **Step 3: Failing tests** in `guests.test.ts`, calling `duel.forget_guests()`
  - deletes a guest made 31 days ago with no session, and one whose session was last refreshed 31 days ago
  - keeps a guest made 60 days ago whose session was refreshed yesterday, one made 29 days ago, and a user of any age who isn't anonymous
  - `authenticated` may not run it
- [x] **Step 4: Failing test** in `migrations.test.ts`: the fingerprint after running every file in `supabase/migrations/` in order equals the fingerprint after `duels.sql`. Skip it while that folder doesn't exist.
- [x] **Step 5:** Run `bun run test supabase`. Expected: FAIL, the policy and function are missing.
- [x] **Step 6:** Write them, above the permissions at the end of `duels.sql`. "Last used" is the latest of the user's `created_at` and `last_sign_in_at` and their sessions' `created_at`, `updated_at` and `refreshed_at at time zone 'utc'`. Compare it with `duel.clock()`.
- [x] **Step 7:** Run `bun run check`. Expected: PASS, with the older access tests unchanged.
- [x] **Step 8:** Commit `Prepare the duel rules for Supabase`.

### Task 2: Set up the Supabase project

This is the first task that changes Supabase.

**Files:** Create `supabase/migrations/<version>_duels.sql`, `supabase/setup/words.sql`, `supabase/setup/jobs.sql`.

**Interfaces**
- Consumes: `duels.sql` and `fingerprint.sql` from Task 1.
- Produces: a project where the eight `public.duel_*` functions work for signed-in guests.

- [x] **Step 1:** Look again with `list_migrations` and `list_tables`. Expected: still empty. If not, stop and ask the owner.
- [x] **Step 2:** Run `duels.sql` with `apply_migration`, named `duels`. Read the version from `list_migrations`, and save the same text as `supabase/migrations/<version>_duels.sql`.
- [x] **Step 3:** Run `fingerprint.sql` on Supabase and in PGlite. Expected: the same rows. If they differ, the copy went wrong: undo it as described below, and start this task again.
- [x] **Step 4:** Write `words.sql` and run it with `execute_sql`. In one transaction, it:
  - installs `http` in the schema `extensions` and sets a 20 second limit
  - reads both files from `https://raw.githubusercontent.com/barangan-b/wordfish/4b7aa43421544dec69ae4363825feb6cc79c6bd9/src/data/`: `allowed_guesses.json` and `answers.json`
  - makes `duel.words` match them, and sets `list_version` to `b595696e`
  - raises an error, which undoes everything, unless `md5(string_agg(word, ',' order by word collate "C"))` is `ba9b238830ad3ec339fb9376f9694a23` for all 8,844 words and `e719fca99a2eb5933d05267c1ab329e2` for the 2,000 answers
  - drops `http`
- [x] **Step 5:** Write `jobs.sql` and run it: `create extension if not exists pg_cron with schema pg_catalog`, then three `cron.schedule` calls. Using the same name again replaces a job.

  | Job | When (UTC) | Does |
  | :--- | :--- | :--- |
  | `duel-sweep` | `*/5 * * * *` | `select duel.sweep()` |
  | `duel-forget-guests` | `17 4 * * *` | `select duel.forget_guests()` |
  | `duel-forget-job-runs` | `27 4 * * *` | deletes rows of `cron.job_run_details` that ended over 7 days ago |

- [x] **Step 6:** After 5 minutes, read `cron.job_run_details`. Expected: `duel-sweep` with status `succeeded`.
- [x] **Step 7:** Run the security and performance advisors. Expected: no warning about anything named `duel`, apart from notes that its tables have row level security and no policies, which is intended.
- [x] **Step 8:** Call `duel_current` over the web with only the publishable key. Expected: status 401 and code `42501`.
- [x] **Step 9:** Run `bun run check`. Expected: PASS, now including `migrations.test.ts`. Commit `Set up duels on Supabase`.

**If the connection doesn't work:** the owner pastes the same three files, in the same order, into Supabase's SQL Editor. Nothing else changes.

**To undo it all:** unschedule the three jobs, drop the policy, the `public.duel_*` functions and the schema `duel`, and remove the row for this migration from the history. This deletes all matches, so ask the owner first once anyone has played.

### Task 3: Talk to Supabase

**Files:** Create `src/duel/project.ts`, `src/duel/supabaseApi.ts`, `src/duel/supabaseClient.ts`. Test: `src/duel/supabaseApi.test.ts`.

**Interfaces**
- Consumes: `DuelApi`, `DuelListener`, `DuelReply`, and the function names and arguments used in `localApi.ts`.
- Produces:
  - `DUEL_PROJECT = { url: 'https://nwpjuhkjqyfvzssiqpxb.supabase.co', key: 'sb_publishable_Ns7EiA04Rc7866_WrdA_VA_AoKc0cyS' }`
  - `createSupabaseApi(load: () => Promise<SupabaseClient>): DuelApi`. It imports only types from the library
  - `connect(storage?: Storage): SupabaseClient` in `supabaseClient.ts`, with the storage key `wordfish-guest` and `detectSessionInUrl: false`. Without `storage`, the library uses `localStorage`, or memory where that is blocked

**How a call works.** The whole call, including loading the library and signing in, gets 8 seconds and then rejects.

| Situation | Result |
| :--- | :--- |
| No saved guest, `createRoom` or `joinRoom` | Signs in first. Calls at the same moment share one sign-in |
| No saved guest, `current` | `{ match: null }` without asking the server |
| No saved guest, any call about a match | `{ match: null, problem: 'no-match' }` without asking the server |
| Error code `42501` in a call about a match | `{ match: null, problem: 'no-match' }` |
| Status 401 | Renews the sign-in once and tries again |
| Anything else, including a refused sign-in | Rejects, which the screens show as "Duels are unavailable right now" |
| Loading the library failed | Rejects. The next call loads it again |

**How listening works.** `subscribe` waits for `realtime.setAuth()`, then opens the channel `duel:<match id>` with `private: true` and listens for the event `changed`. `SUBSCRIBED` reports `connection(true)`. `CHANNEL_ERROR`, `TIMED_OUT` and `CLOSED` report `connection(false)`, which is repeated every 2 seconds until the channel is back. `useDuel` already asks for the match on each report, so it needs no change.

The library's `channel()` returns the old channel while it is still closing, and adding a listener to that one throws an error. So each `subscribe` first waits until the previous `removeChannel` is done.

- [x] **Step 1:** `bun add --exact @supabase/supabase-js@2.121.0`.
- [x] **Step 2: Failing tests** with a fake client and fake timers
  - each method calls its function with the same arguments as `localApi.ts`, including `list_version`
  - every row of the table above. For "share one sign-in", `createRoom` and `joinRoom` together call `signInAnonymously` once
  - a 401 that stays a 401 rejects after one renewal, not more
  - a request that never answers rejects after 8,000 ms, and so does a library that never loads
  - `setAuth` finishes before the channel opens, and the channel is private
  - a message with `{ version: 7, id: '…' }` calls `change(7)`
  - `CHANNEL_ERROR` calls `connection(false)` at once and every 2,000 ms, until `SUBSCRIBED` calls `connection(true)`
  - subscribing again to the same match right after unsubscribing opens the second channel only once the first is removed, and its messages arrive
  - unsubscribing before the library has loaded opens no channel, and nothing is reported after unsubscribing
- [x] **Step 3:** Run `bun run test src/duel/supabaseApi.test.ts`. Expected: FAIL, the module is missing.
- [x] **Step 4:** Write the three files.
- [x] **Step 5:** Run `bun run check`. Expected: PASS. Commit `Let the app talk to duels on Supabase`.

### Task 4: Turn duels on in the app

**Files:** Modify `src/duel/api.ts`, `src/App.tsx`, `src/components/HomeScreen.tsx`, `playwright.config.ts`, `tests/e2e/home.spec.ts`. Test: `tests/e2e/online-duel.spec.ts`.

**Interfaces**
- Consumes: Task 3.
- Produces: `duelBackend(): DuelApi`, never `null`. The modes `duels` and `duels-test` keep the local server. Every other mode uses Supabase, loading `supabaseClient.ts` with a dynamic `import()`, and passes `sessionStorage` to `connect` when `import.meta.env.DEV` is true.
- `DuelStatus` becomes `'ready' | 'offline'`, since every build now has a duel server.

- [x] **Step 1:** In `playwright.config.ts`, start Chrome with `--host-resolver-rules=MAP *.supabase.co ~NOTFOUND`. These tests then can't reach Supabase, which also looks just like a paused project.
- [x] **Step 2: Failing tests** in `online-duel.spec.ts`, run by the `chrome` project against the normal build
  - Duel is enabled. Creating a room shows "Duels are unavailable right now" within 10 seconds, and so does joining one
  - after that, **Wordfish** and **Play solo** lead to a working game
  - with service workers blocked, opening the app and playing solo never requests a file named `supabaseClient-*.js`. Opening Duel does
  - when that file can't be downloaded, creating a room shows the same message
- [x] **Step 3:** Remove the test "a build without a duel server says duels are unavailable" from `home.spec.ts`.
- [x] **Step 4:** Run `bun run test:e2e online-duel`. Expected: FAIL, Duel is disabled.
- [x] **Step 5:** Make the changes.
- [x] **Step 6:** Run `bun run check` and `bun run test:e2e`. Expected: PASS.
- [x] **Step 7:** Search `dist/` for `duel-api` and `pglite`. Expected: no matches. Search `dist/assets/index-*.js` for `GoTrueClient`. Expected: no match. Compare that file's compressed size with `main`. Expected: less than 10 KB more.
- [x] **Step 8:** Commit `Play duels through Supabase`.

### Task 5: Check the real server

**Files:** Create `vitest.live.config.ts`, `tests/live/guests.ts`, `tests/live/solver.ts`, `tests/live/access.live.ts`, `tests/live/match.live.ts`. Modify `package.json`. Test: `src/engine/` is reused, not changed.

**Interfaces**
- Produces:
  - script `test:live:server`: `vitest run --config vitest.live.config.ts`, which includes `tests/live/**/*.live.ts`, one file at a time, with a 3 minute limit per test
  - `liveGuest(): Promise<{ client: SupabaseClient; api: DuelApi }>`, signed in, with its own storage in memory. Both files share three guests, made in a global setup
  - `nextGuess(clues: Clue[]): { word: string; isCertain: boolean }`, the answer that splits the remaining ones into the most groups. `isCertain` means only one is left

- [x] **Step 1:** Write `access.live.ts`
  - without signing in, all eight functions give code `42501`
  - for a third guest, every function that takes a match gives `42501`, and `api.getMatch` gives `no-match`
  - the schemas `duel` and `realtime` can't be reached: reading `duel.matches`, `duel.rounds`, `duel.words` and `realtime.messages`, and calling `duel.sweep`, each give an error and no data
  - both players' private channels reach `SUBSCRIBED`. The third guest's gives `CHANNEL_ERROR`
  - a channel without `private: true` is refused for everyone. If this fails, "Allow public access" is still on: ask the owner to turn it off
  - a message sent by a player or the third guest, over the channel or over the web, reaches nobody within 3 seconds
  - a real message holds only `version` and `id`
- [x] **Step 2:** Write `match.live.ts`: one match, played to 5 points
  - in each round, Alex guesses with `nextGuess` until it is certain, and doesn't send that word yet. Then both players send it at the same moment, each over their own connection
  - each time, exactly one reply has no problem and the other says `round-over`. Both players see the same winner, and the two scores together went up by exactly 1
  - at least 3 rounds were decided this way. If Alex is still unsure after 5 guesses, both play on until the round ends
  - until a round has ended, its `word` and the other player's words are `null` in every reply
  - the match ends for both with reason `points` and the same winner
- [x] **Step 3:** Run `bun run test:live:server`. Expected: PASS. A failure here is a finding about the real server: fix the cause, and add a local test for it where PGlite can show it.
- [x] **Step 4:** If a fix changes the rules, change `duels.sql` and add a **new** migration. Compare the fingerprints again.
- [x] **Step 5:** Run `bun run check`. Expected: PASS, and the live tests didn't run. Commit `Test duels against the real server`.

### Task 6: A whole match between two browsers

**Files:** Create `playwright.live.config.ts`, `tests/live/duel.spec.ts`. Modify `package.json`, `README.md`, `docs/superpowers/specs/2026-12-30-duels-design.md`.

**Interfaces**
- Consumes: `nextGuess`, the helpers in `tests/e2e/duels.ts` that don't ask the local server, and `STATE_LABELS` for reading colors off the board.
- Produces: script `test:live:browser`, and `test:live`, which runs both live scripts.

- [x] **Step 1:** Write `duel.spec.ts` against the normal build, with two separate browsers (two guests) and one test after the other
  - Alex creates a room, Maya joins with the code, and round 1 starts for both
  - Maya sees Alex's colors within 3 seconds of a guess, so live messages work and not only the heartbeat
  - Alex reloads in the middle of a round and gets the same round and guesses back
  - Maya goes offline and sees "Reconnecting". After coming back, the match goes on and live messages arrive again
  - Alex wins 5 rounds, reading the colors like a person would. Alex sees "You win", Maya sees "Alex wins", and both can open the review
  - both choose **Rematch**, and a new match starts at 0 to 0. Alex leaves it, and Maya wins
- [x] **Step 2:** Run `bun run test:live`. Expected: PASS.
- [x] **Step 3:** Run `bun run check` and `bun run test:e2e` once more. Expected: PASS.
- [x] **Step 4:** Look in Supabase: the advisors are as in Task 2, `duel-sweep` keeps succeeding, and the logs show no `WarnSendingBroadcastMessage` after the first minute.
- [x] **Step 5:** Update the README: duels work over the internet, what is stored and for how long, `bun run test:live`, how to try two players on one computer, and how to resume a paused project. Update the design's status, its testing section and the number of projects.
- [x] **Step 6:** Commit `Finish private duels on Supabase`.
- [ ] **Step 7, for the owner:** run `bun run dev`, open the address in two tabs, and play a match. Playing with a friend elsewhere has to wait until Wordfish is online.

## Limits of the free plan

| Limit | What it means here |
| :--- | :--- |
| 200 live connections | About 100 matches at once. Players beyond that can still play, a little slower |
| 100 live messages a second, counting each delivery | A guess counts about 3 times, so roughly 30 guesses a second across all matches |
| 30 new guests an hour from one network | A returning player isn't a new guest. A class or office trying it together could hit this, and would read "Duels are unavailable right now" |
| Pauses after about a week with little use | Supabase emails the owner a week before. Resuming takes one click in the dashboard and keeps everything. Our scheduled jobs may not count as use, so don't rely on them |
