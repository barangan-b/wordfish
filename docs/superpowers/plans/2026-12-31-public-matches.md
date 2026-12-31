# Public Matches Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Status:** waiting for the owner's approval. Nothing is built.

**Goal:** A player presses **Find a match** and duels a stranger, with a made-up name on both sides and bots kept out.

**Architecture:** A search is an ordinary waiting match with one player in it, marked public. One new server function, `find_match`, joins the longest-waiting search or starts one, and is safe to call again and again. From the ready check on, a public match is the same as a private one. A CAPTCHA protects making a guest and goes live first, on its own.

**Tech Stack:** as today (Supabase Postgres functions, React, Vitest with PGlite, Playwright). Cloudflare Turnstile is loaded as a script from Cloudflare, so there is no new npm dependency.

**Spec:** [Live Duels Design](../specs/2026-12-30-duels-design.md), build order step 3.

## Decisions for the owner

The design leaves these open. The plan uses the first column unless the owner says otherwise.

| Planned | Why | Alternative |
| :--- | :--- | :--- |
| 20 seconds to type READY in a public match. Whoever was ready goes back to searching by themselves. Whoever wasn't returns to the Duel screen | A stranger who walked away can't hold anyone up. Private rooms keep no limit | A longer limit |
| **Play solo** on the search screen ends the search | Simple and predictable | Keep searching during solo play. Better with few players, but a much bigger change, so it can come later |
| After 30 seconds the search screen says it's quiet and suggests a private room | With few players, most searches will wait | Say nothing |
| Cloudflare Turnstile as the CAPTCHA | Free, and most people never see it. The other choice Supabase supports, hCaptcha, shows more puzzles | hCaptcha |

## Global Constraints

- "Strangers never see typed names." No reply about a public match may contain a typed name.
- "One active match or search per player."
- "A CAPTCHA protects guest sign-in before public matches open."
- Solo play never downloads the duel screens, the Supabase library or the CAPTCHA script, and works offline.
- The CAPTCHA **secret** key goes only into the Supabase dashboard, typed by the owner. Never into a file, a commit or the chat. The **site** key is public.
- Use only `supabase-wordfish` and, when the owner says so, `supabase-wordfish-prod`. Tests never touch prod.
- Never edit a migration that has been run. New rules go into `duels.sql` **and** one new migration.
- Everything works by keyboard and screen reader, at 4.5:1 contrast, and fits 320 by 568.
- `bun run check` before every commit. Commit messages are one short sentence starting with a verb.
- Work on a new branch, `public-matches`. Ask the owner before each push, merge, prod migration and dashboard change.

## Review Focus

1. **Two people press Find a match at the same instant.** They must meet, not both wait. Task 6 (real server, because PGlite handles one request at a time).
2. **Cancel is pressed before the server has answered.** No forgotten search may stay behind for a stranger to join. Task 4.
3. **The phone is locked while searching.** Nobody is matched with it after 20 seconds, and it searches again when it wakes, even if another search started meanwhile. Tasks 2 and 4.
4. **An ad blocker stops the CAPTCHA.** The player is told why, and guests who already exist can still play. Task 1.
5. **An old copy of the app is still installed.** Its private rooms keep working with the new server. Task 6.

## Files

| File | Change |
| :--- | :--- |
| `src/duel/captcha.ts` | New. Loads Turnstile and returns one token |
| `src/duel/supabaseApi.ts`, `project.ts`, `problems.ts`, `types.ts` | Token at sign-in, site keys, the new problem |
| `supabase/schemas/duels.sql`, `supabase/migrations/20270102000000_duel_public_matches.sql` | Search, names, ready limit |
| `supabase/tests/public.test.ts` | New. Every rule below |
| `src/duel/SearchScreen.tsx` | New. Looks for a match until one is found or the player stops |
| `src/duel/StartScreen.tsx`, `DuelApp.tsx`, `DuelMatch.tsx`, `WaitingRoom.tsx`, `clock.ts`, `useDuel.ts`, `api.ts`, `localApi.ts` | The button, the search, the ready limit |
| `tests/e2e/duel-public.spec.ts`, `tests/live/public.live.ts` | New |

---

## Part A: the CAPTCHA, released first

### Task 1: Send a CAPTCHA token when making a guest

**Files:** Create `src/duel/captcha.ts`, `src/duel/captcha.test.ts`. Modify `src/duel/supabaseApi.ts`, `src/duel/api.ts`, `src/duel/project.ts`, `src/duel/problems.ts`, `src/duel/types.ts`, `src/index.css`, `src/components/Credits.tsx`, `tests/live/guests.ts`, `tests/live/setup.ts`. Test: `src/duel/supabaseApi.test.ts`, `src/duel/project.test.ts`.

**Interfaces:**
- Produces: `askCaptcha(siteKey: string): Promise<string>`, which rejects when there is no token.
- Produces: `createSupabaseApi(load: () => Promise<SupabaseClient>, captcha: () => Promise<string>): DuelApi`.
- Produces: `DUEL_PROJECT.captchaKey: string`, and `ProblemCode` `'captcha-failed'` with the text `Couldn't check that you're human. An ad blocker may be in the way.`

- [ ] **Step 1: Failing tests** in `supabaseApi.test.ts`:
  - `a new guest signs in with a captcha token`: `signInAnonymously` was called with `{ options: { captchaToken: 'token' } }`.
  - `a saved guest is never asked for a captcha`: with a saved session, `captcha` was not called.
  - `two calls at once ask for one captcha`.
  - `time spent on the captcha does not count as a slow server`: a captcha that takes 60 seconds (fake timers), then a normal reply, resolves. After the captcha, the 8-second limit applies again.
  - `a captcha that fails is a problem, not a lost server`: a rejected `captcha`, and a sign-in error with code `captcha_failed`, both resolve to `{ match: null, problem: 'captcha-failed' }`. The next call asks again.
- [ ] **Step 2: Failing tests** in `captcha.test.ts`, with a stand-in `window.turnstile`: resolves with the token; rejects on `error-callback`, `unsupported-callback`, a script that doesn't load, and after 2 minutes; removes its box afterwards every time; loads the script once, and again after it failed.
- [ ] **Step 3:** Run `bun run test src/duel`. Expected: the new tests fail.
- [ ] **Step 4: Implement `askCaptcha`.** Script: `https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit`, added to the page on the first call only. Render with `appearance: 'interaction-only'`, `theme: 'dark'`, `retry: 'never'`, `response-field: false`, into a new `div.captcha` with `role="dialog"` and the label `Checking that you're human`. It is centered over the page, and hidden until `before-interactive-callback`, which also moves focus into it. A token works once and for 5 minutes, so never keep one.
- [ ] **Step 5: Implement** the sign-in change. The 8-second timer stops while `captcha()` runs and starts afresh after it.
- [ ] **Step 6: Site keys** in `project.ts`. `DEV.captchaKey` is Cloudflare's always-passing test key, `1x00000000000000000000AA`. `PROD.captchaKey` is the owner's site key from Task 1b. Extend `project.test.ts`: production never uses a key starting with `1x`, `2x` or `3x`, and every other build uses the test key.
- [ ] **Step 7:** In `tests/live`, sign guests in with the token that Cloudflare's test key gives, `XXXX.DUMMY.TOKEN.XXXX`. Look it up in Cloudflare's testing page first. Task 1b, step 3 proves that it works.
- [ ] **Step 8:** Add to Credits: `Duels use Cloudflare Turnstile to keep bots out.`
- [ ] **Step 9:** Run `bun run check`, then `bun run test:e2e`. Expected: all pass. Commit `Send a CAPTCHA token when making a guest`.

### Task 1b: Switch the CAPTCHA on (with the owner)

The order matters. A project with the CAPTCHA on refuses new guests from an app that sends no token. Guests who already exist are not affected.

An installed app updates only after it was fully closed and opened again. Until then, someone who has never played a duel would read "Duels are unavailable right now" in an old copy. We can't see how many people installed it. If that matters, leave a week between steps 5 and 6.

- [ ] **Step 1, owner:** make a free Cloudflare account and add a Turnstile widget for the hostname `wordfish.vercel.app`, type **Managed**. Paste only the **site key** in the chat. It goes into `PROD.captchaKey`.
- [ ] **Step 2, owner:** in Supabase, open **wordfish-dev**, Authentication, **Attack Protection**. Turn on **Enable Captcha protection**, choose Turnstile, and enter Cloudflare's public test secret `1x0000000000000000000000000000000AA`. It lets everyone through, so dev is not protected by it. Its purpose is to test the real path.
- [ ] **Step 3:** Run `bun run test:live`. Expected: all pass. Also add and run one live test, `a guest stays signed in with the captcha on`: `auth.refreshSession()` without a token succeeds.
- [ ] **Step 4:** Check by hand with site key `3x00000000000000000000FF`, which forces a puzzle: the box is readable at 320 pixels wide, works with only a keyboard, and the room opens afterwards. Put the normal key back.
- [ ] **Step 5, ask the owner:** merge and push. Check on the live site that a private room still opens.
- [ ] **Step 6, owner:** the same switch on **wordfish-prod**, with the real **secret** key from Cloudflare, typed straight into Supabase.
- [ ] **Step 7, owner:** open the live site in a private browser window, which makes a new guest, and create a room. If it fails, turn the switch off again. Everything then works as before.

---

## Part B: public matches

### Task 2: The server finds a match

**Files:** Modify `supabase/schemas/duels.sql`, `supabase/local/database.ts`. Create the migration and `supabase/tests/public.test.ts`. Test: also `access.test.ts`, `secrets.test.ts`, `migrations.test.ts`.

**Interfaces:**
- Produces: `public.duel_find_match(is_hard boolean, list_version text) returns jsonb`, calling `duel.find_match(p_is_hard boolean, p_list_version text)`.
- Produces: every match view has `isPublic: boolean`. `code` is null for public matches.
- Produces: `duel.matches.is_public boolean not null default false`, and `duel.made_up_name(p_taken text) returns text`.
- Produces, in `supabase/tests/helpers.ts`: `find(db, guestId, isHard = false)`.

- [ ] **Step 1: Failing tests** in `public.test.ts`:
  - `the first player waits, and the second joins them`: the first reply has `status: 'waiting'`, `isPublic: true`, `code: null`, `them: null`. The second has the same `id` and a `them`. The first player gets a live message.
  - `joins whoever has waited longest in the same mode`: three searches, one of them Hard.
  - `asking again keeps the same search`, and returns the match once someone has joined.
  - `skips a player whose app went quiet`: 21 seconds without a call, and the next player starts a new search.
  - `two searches left waiting meet when one asks again`: A goes quiet, B starts a search, A asks again. Both are in one match, and the other search is `cancelled`.
  - `never pairs a guest with themselves`.
  - `changing the mode replaces the search`.
  - `a search ends an open private room, and creating or joining a room ends a search`.
  - `refuses during a match`: `already-playing`, with that match. `refuses an app with other word lists`: `old-version`.
  - `the code of a public match cannot be joined`: read the code from the table, and `join_room` answers `not-found`.
  - `strangers see made-up names`: both match `/^[A-Z][a-z]{2,6} [A-Z][a-z]{2,6}$/` and differ, and a name typed earlier in a private room appears nowhere in either reply.
  - `a search is found again after a reload, and forgotten after 60 seconds`, through `duel_current`.
  - `the clean-up closes a search nobody came back to`.
- [ ] **Step 2:** Run `bun run test supabase/tests/public.test.ts`. Expected: fails, because the function doesn't exist.
- [ ] **Step 3: Names.** `made_up_name` joins one word from each list and picks again while the result equals `p_taken`.
  - Swift, Brave, Calm, Clever, Bright, Quick, Merry, Jolly, Gentle, Lucky, Sunny, Witty, Bold, Happy, Nimble, Cosmic
  - Otter, Seal, Turtle, Puffin, Whale, Dolphin, Heron, Marlin, Squid, Orca, Penguin, Walrus, Shrimp, Pelican
- [ ] **Step 4: `find_match`.** Guests are locked first, then the search line, then matches. `join_room` takes the search lock too, right after `duel.lock_guest`. Otherwise a host who searches while a searching friend joins their room could each hold what the other needs. `find_match` compares only the word list version, because `entry_problem` would refuse the missing name.

```sql
  -- After the old-version check. v_open is a duel.matches row, v_open_id a uuid.
  perform duel.lock_guest(v_user);
  -- One at a time, or two players asking at once would both miss each other and wait.
  perform pg_advisory_xact_lock(hashtextextended('duel-search', 0));
  v_open_id := duel.settle_open_match(v_user);
  select * into v_open from duel.matches m where m.id = v_open_id;
  if v_open.status = 'playing' then
    return duel.reply(v_open_id, duel.seat_of(v_open_id, v_user), 'already-playing');
  elsif v_open.is_public
    and exists (select 1 from duel.players p where p.match_id = v_open_id and p.seat = 2) then
    return duel.reply(v_open_id, duel.seat_of(v_open_id, v_user));
  end if;

  select m.id, p.name into v_target, v_name
  from duel.matches m join duel.players p on p.match_id = m.id
  where m.status = 'waiting' and m.is_public and m.is_hard = v_is_hard
    and p.user_id <> v_user and p.seen_at > duel.clock() - v_settings.away_after
    and not exists (select 1 from duel.players o where o.match_id = m.id and o.seat = 2)
  order by m.created_at limit 1
  for update of m;

  if v_target is null and v_open.is_public and v_open.is_hard = v_is_hard then
    update duel.players p set seen_at = duel.clock() where p.match_id = v_open_id;
    return duel.reply(v_open_id, 1::smallint);
  end if;
  if v_open_id is not null then
    perform duel.finish(v_open_id, null, 'cancelled');
  end if;
  perform duel.leave_finished(v_user);
  -- Then either take seat 2 of v_target and call duel.changed, or add a public match with seat 1.
```

- [ ] **Step 5: Existing functions.**
  - `view`: add `isPublic`; no `code` for a public match; its `expiresAt` is `duel.clock() + gone_after`, because a search has no code to run out.
  - `join_room`: ignores public matches.
  - `open_match`: a public search counts while its player was seen within `gone_after`.
  - `advance`: a public search with nobody there is cancelled at once, without waiting for `code_expires`.
  - `rematch`: the new match copies `is_public`.
  - Add `create index matches_search on duel.matches (is_hard, created_at) where status = 'waiting' and is_public`.
- [ ] **Step 6: Migration.** The same changes with `alter table` and `create or replace function`. As in `20270101000000_duel_ready.sql`, close each new function to `public, anon` and open only `duel.find_match` and `public.duel_find_match` to `authenticated`. `duel.made_up_name` is also closed to `authenticated`.
- [ ] **Step 7:** Run `bun run test supabase`. Expected: all pass, including the checks that strangers, visitors and direct table access are refused, and that the migrations add up to `duels.sql`. Commit `Let the server pair strangers`.

### Task 3: The server limits the ready check

**Files:** Modify `duels.sql`, the same migration (not run anywhere yet), `supabase/local/database.ts`, `supabase/local/duelServer.ts`. Test: `public.test.ts`.

**Interfaces:**
- Produces: `duel.settings.ready_within interval not null default '20 seconds'` (6 seconds in `TEST_SETTINGS`), and `duel.matches.ready_by timestamptz`, null in private matches.
- Produces: the match view has `readyBy: number | null`, only while the match is waiting.

- [ ] **Step 1: Failing tests:**
  - `both have 20 seconds to type READY`: `readyBy - serverNow` is 20,000 when paired. Both ready in time starts round 1.
  - `the match is cancelled when one never gets ready`: after 20 seconds, the ready player's heartbeat gives `result.reason` `cancelled` and `me.isReady` true. The other player sees `me.isReady` false.
  - `READY sent too late does not start it`.
  - `READY in the last second still starts the match`: one is ready early, the other types READY at 19.9 seconds, and the first heartbeat of the early one comes at 20.2 seconds.
  - `leaving the ready check frees the other player`: they see `cancelled` and `them.hasLeft`, and can search again at once.
  - `a public rematch has the limit too`, and `a private room has none`: after 5 minutes it is still waiting.
- [ ] **Step 2:** Run them. Expected: fail.
- [ ] **Step 3: Implement.** `find_match` sets `ready_by` when seat 2 is taken, and `rematch` when the match is public. `advance` finishes a waiting match as `cancelled` once `ready_by` has passed, or `ready_for` later when both have typed READY, because the start still needs a sign of life from both apps.
- [ ] **Step 4:** Run `bun run test supabase`. Expected: all pass. Commit `Limit the ready check in public matches`.

### Task 4: Search from the app

**Files:** Create `src/duel/SearchScreen.tsx`, `tests/e2e/duel-public.spec.ts`. Modify `api.ts`, `localApi.ts`, `supabaseApi.ts`, `types.ts`, `testViews.ts`, `StartScreen.tsx`, `DuelApp.tsx`, `src/App.tsx`, `tests/e2e/duels.ts`.

**Interfaces:**
- Consumes: `duel_find_match`, `isPublic`, `readyBy`.
- Produces: `DuelApi.findMatch(isHard: boolean): Promise<DuelReply>`.
- Produces: `SearchScreen({ api, isHard, notice, onMatch, onCancel, onSolo, onHome })`, where `onMatch(view: DuelView): void` is called once the view has a `them`.
- Produces: `DuelApp` has a new prop `onSolo: () => void`, and shows the search while its state `search: { isHard: boolean; notice: string } | null` is set.
- Produces, in `tests/e2e/duels.ts`: `findMatch(page: Page, isHard?: boolean): Promise<void>`.

- [ ] **Step 1: Failing browser tests:**
  - `two strangers find each other and play`: both press **Find a match**, type READY and reach round 1. Each sees a made-up name, and neither page contains the other's typed name.
  - `no name is needed to find a match`, and a name typed for private rooms is still there afterwards.
  - `Cancel ends the search`: a second player who searches next is not matched with the first.
  - `Cancel before the server answers leaves no search behind`: hold the first reply back with `page.route`, press Cancel, let it through, and check with a second player.
  - `Play solo ends the search and opens the solo game`.
  - `a reload keeps searching`.
  - `a search without a connection says Reconnecting, and goes on when it is back`.
  - `after a while the screen suggests a private room`, using Playwright's clock.
  - `the search screen fits 320x568 and 844x390`, and works with only a keyboard.
- [ ] **Step 2:** Run `bun run test:e2e duel-public`. Expected: fail.
- [ ] **Step 3: Start screen,** in the design's order: Name, Mode, **Find a match** (main button), **Create a private room**, then Code and **Join**. The Name field gets the hint `Only friends see it. Strangers see a made-up name.` Hidden with an invite link, like the private room button.
- [ ] **Step 4: Search screen.** Heading `Finding a match`, the mode, and a status line: `Looking for another player`, or `Reconnecting`, or after 30 seconds `It's quiet right now. A private room with a friend may be faster.` Buttons **Cancel** and **Play solo**. A `notice` shows above the status.
  - Calls `findMatch` when it opens, every `timing.heartbeat`, after each live message, and when the app comes back into view. It never calls while the page is hidden, so a locked phone drops out by itself.
  - The reply may be about another match than before, so live messages always follow the newest `id`. Each reply goes to `rememberDuel`, which is what brings a reload back here.
  - Stopping calls `api.leave(id)`. If the first reply is still on its way, it leaves as soon as the reply arrives.
  - A problem such as `old-version` or `captcha-failed` goes back to the start screen with its text.
- [ ] **Step 5: `DuelApp`.** A public match without a `them` from `api.current()` opens the search. A match found in a search never changes the saved name.
- [ ] **Step 6:** Extend `ask the same functions as the local server` in `supabaseApi.test.ts` with `findMatch`. Only `findMatch`, `createRoom` and `joinRoom` may make a guest.
- [ ] **Step 7:** Run `bun run check`, then the duel browser tests. Expected: all pass. Commit `Find a match against a stranger`.

### Task 5: The ready limit on screen

**Files:** Modify `clock.ts`, `useDuel.ts`, `WaitingRoom.tsx`, `DuelMatch.tsx`, `DuelApp.tsx`. Test: `clock.test.ts`, `duel-public.spec.ts`.

**Interfaces:**
- Consumes: `readyBy`, and `DuelApp`'s `search` state.
- Produces: `Phase` `{ kind: 'waiting'; isExpired: boolean; secondsLeft: number | null }`, null without a limit.
- Produces: `DuelMatch` has a new prop `onSearch: (isHard: boolean, notice: string) => void`.

- [ ] **Step 1: Failing tests.** In `clock.test.ts`: seconds count down to `readyBy` and stop at 0; private rooms give null. In the browser:
  - `the ready player goes on searching when the other isn't ready in time`, with the notice `Your opponent wasn't ready`. The other player lands on the start screen with `You weren't ready in time`.
  - `a stranger who cancels sends you back to searching`, ready or not, with the notice `Your opponent left`.
  - `private rooms show no time limit`, and still close with `The room was closed`.
- [ ] **Step 2:** Run them. Expected: fail.
- [ ] **Step 3: Ready check.** Shows `You are Swift Otter` and the seconds left, both only in public matches. The seconds are hidden from screen readers, and the first status says `Type READY and press Enter. You have 20 seconds.`
- [ ] **Step 4: `useDuel`** sends a heartbeat when `readyBy` passes, the way it already does at the end of a round, and repeats it until the match is closed.
- [ ] **Step 5: `DuelMatch`,** when a public match is cancelled: search again if `them.hasLeft` or `me.isReady`, otherwise exit to the start screen.
- [ ] **Step 6:** Check the longest name, `Clever Penguin`, on the score bar, round message and result at 320 pixels.
- [ ] **Step 7:** Run `bun run check`, then `bun run test:e2e`. Expected: all pass. Commit `Show the ready limit and search again after a no-show`.

### Task 6: Try it on `wordfish-dev`

**Files:** Create `tests/live/public.live.ts`. Modify `tests/live/access.live.ts`.

- [ ] **Step 1, ask the owner:** run the migration on `wordfish-dev`. Compare `supabase/fingerprint.sql` with the repo. Expected: the same.
- [ ] **Step 2: Live tests.** `two guests asking at the same moment meet`, ten times with `Promise.all`: afterwards both have the same match, with both players in it. Add `duel_find_match` to the functions that visitors are refused.
- [ ] **Step 3:** Run `bun run test:live`. Expected: all pass. Supabase allows 30 new guests an hour from one address, so reuse the guests from `setup.ts`.
- [ ] **Step 4:** Run the live tests of the commit that is on `main` against the migrated project. Expected: they pass, so installed old apps keep working.
- [ ] **Step 5:** Run the security advisor. Expected: nothing about the new functions.
- [ ] **Step 6:** Commit `Test public matches on the real server`.

### Task 7: Documents and release

- [ ] **Step 1:** Update the design: public matches are built, the ready limit, the decisions above, and `find_match` replacing `cancel_search()` with `leave_match`. Add the CAPTCHA setup to the README's steps for a new project.
- [ ] **Step 2:** Run `bun run check` and `bun run test:e2e`. Commit `Describe public matches`.
- [ ] **Step 3, owner:** play one public match on `wordfish-dev` between the computer and a phone, using `bun run dev --host`. Lock the phone once while searching.
- [ ] **Step 4, ask the owner:** confirm the CAPTCHA is on in `wordfish-prod`, then run the migration there and compare fingerprints. The live app keeps working during this step.
- [ ] **Step 5, ask the owner:** merge into `main` and push. Check that the live site shows **Find a match**.
- [ ] **Step 6, owner:** find a match between two devices on the live site.

**If something goes wrong after the release:** put the app before Part B back. The new server rules keep working with it, so private duels are not affected.

## Not in this plan

Rankings, accounts, chat, reporting or blocking players, bots to play against, and searching while playing solo.
