# Private Duel Rooms Implementation Plan (local)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Two people can play a whole private duel, from room code to review, against a server that runs on this computer.

**Architecture:** The match rules are Postgres functions in one SQL file, written so the same file later runs on Supabase. Locally they run in PGlite, a small Postgres inside the Vite dev server. The app talks to a `DuelApi` interface, so connecting Supabase later means writing one more implementation of it. The server is the only judge: the app sends guesses and draws the match it is given.

**Tech Stack:** The existing app, plus `@electric-sql/pglite` 0.6.4 as a development dependency only.

**Spec:** [Live duels design](../specs/2026-12-30-duels-design.md) and the [main spec](../../../wordfish_agent_handoff_specification.md).

**Tried first:** a throwaway test ran a private schema, locked-down functions and live messages in PGlite. Guests could not read tables, and the SQL coloring matched `feedback.ts` on 20,000 random pairs.

## Not in this plan

- **Supabase:** guest sign-in, the real live channel, deployment, scheduled clean-up, deleting old guest accounts, and two solves arriving at the very same moment. PGlite runs one request at a time, so it can't prove the last one. This gets its own plan once the owner has an account.
- **Public matches:** waiting line, made-up names, CAPTCHA.

## Global Constraints

- Install with `bun add --exact`. Never `npm install`. Run tests with `bun run test`, never `bun test`.
- `src/engine/` gets no React, DOM, worker or storage imports.
- A normal build contains no local server, PGlite or test code, and solo play works offline as before.
- First to 5 points. At most 15 rounds. Rounds last 3 minutes, with a 3-second countdown and a 5-second reveal.
- Room codes have 5 characters and expire after 10 minutes. Names are 2 to 12 letters or numbers.
- A player missing for 60 seconds loses. The app sends a heartbeat every 10 seconds.
- Before a round ends, nothing sent to a player may contain its word or the other player's letters.
- Every SQL function sets `search_path = ''`. Players can run only the `public.duel_*` functions.
- The phone layout fits 320 by 568 without scrolling.
- Work on the branch `duels-private-rooms` and commit there after each task. Upload only when the owner asks.

## Review Focus

1. The host switches to a chat app to send the code, and the friend joins while the host's page is asleep: the match waits for the host instead of starting without them (Task 3).
2. The connection drops after a guess is sent, and the app sends it again: it counts once (Task 2).
3. The phone's clock is wrong by minutes: countdown and timer still match the other player's (Task 7).
4. A player leaves before making any guess: the review shows no accuracy instead of "NaN%" (Task 10).
5. The hold is interrupted by a call, a new round or the finger sliding off: the player's own board comes back, with the half-typed guess kept (Task 9).

## Decisions made while planning

- **Live messages carry only a version number.** The app then asks for the match. This costs one short request, and means a message can never leak anything.
- **`submit_guess` also takes the turn number,** so a repeated send can be told apart from playing the same word twice.
- **Round 1 starts only when both players are there.** See Review Focus 1.
- **Two extra functions:** `duel_current` finds the match to return to after reopening the app, and `duel_sweep` does the clean-up.
- **Names use A to Z and 0 to 9 only,** so the app and the server always agree. Accented letters would need more work.

## Files

| File | Responsibility |
| :--- | :--- |
| `supabase/schemas/duels.sql` | Tables, rules and permissions. The only place match rules live |
| `supabase/local/stand-ins.sql` | Local versions of what Supabase provides: roles, `auth.uid()`, `realtime.send()` |
| `supabase/local/database.ts` | Starts PGlite with both files and the word lists. Used by tests and the local server |
| `supabase/local/duelServer.ts` | Vite plugin that serves the functions and live messages at `/duel-api` |
| `supabase/tests/*.test.ts` | Rules, access and secrecy tests |
| `src/duel/types.ts`, `api.ts`, `localApi.ts` | What a match looks like, and how the app talks to a server |
| `src/duel/clock.ts`, `peek.ts`, `duelReducer.ts`, `useDuel.ts` | Phases, the hold button, typing, and the live connection |
| `src/duel/*.tsx` | Start, waiting, match, result and review screens |
| `src/components/HomeScreen.tsx`, `SoloGame.tsx` | The new first screen, and today's game moved out of `App.tsx` |

---

### Task 1: Rooms

**Files:** Create `supabase/schemas/duels.sql`, `supabase/local/stand-ins.sql`, `supabase/local/database.ts`. Modify `vite.config.ts` (test include), `tsconfig.json` (include `supabase`). Test: `supabase/tests/rooms.test.ts`, `supabase/tests/access.test.ts`.

**Interfaces**
- Produces, in SQL. Each returns `{"match": <view>}`, or `{"problem": <code>}` with `match` added when there is one:
  - `public.duel_create_room(player_name text, is_hard boolean, list_version text)`
  - `public.duel_join_room(room_code text, player_name text, list_version text)`
  - `public.duel_get_match(match_id uuid)`
  - `public.duel_current()` returns the caller's waiting or playing match, or `{"match": null}`
  - `duel.is_member(match_id uuid) returns boolean`, also for the live channel's rule later
  - `duel.clock() returns timestamptz`, which tests replace
- Produces, in `database.ts`:
  - `createDuelDatabase(options?: { settings?: Partial<DuelSettings> }): Promise<DuelDatabase>`
  - `DuelDatabase { call(guest: string | null, name: string, args?: Record<string, unknown>): Promise<DuelReply>; onChange(listener: (matchId: string, version: number) => void): () => void; moveClock(ms: number): Promise<void>; currentWord(matchId: string): Promise<string>; close(): Promise<void> }`

**Tables,** all in the private schema `duel`, with row level security on and no policies:

| Table | Columns |
| :--- | :--- |
| `settings` (one row) | `target_points 5`, `max_rounds 15`, `countdown '3s'`, `round_length '180s'`, `reveal '5s'`, `heartbeat '10s'`, `away_after '20s'`, `gone_after '60s'`, `code_expires '10min'`, `keep_for '7 days'`, `list_version` |
| `words` | `word` primary key, `is_answer` |
| `matches` | `id`, `code`, `is_hard`, `status` (`waiting`, `playing`, `finished`), `version`, `winner_seat`, `end_reason` (`points`, `rounds`, `left`, `disconnected`, `abandoned`, `cancelled`), `next_match_id`, `created_at`, `finished_at` |
| `players` | `match_id`, `seat` (1 or 2), `user_id`, `name`, `score`, `seen_at`, `wants_rematch`. Key `(match_id, seat)`, unique `(match_id, user_id)`, index on `user_id` |
| `rounds` | `match_id`, `number`, `answer`, `starts_at`, `ends_at`, `ended_at`, `winner_seat`. Key `(match_id, number)`, unique `(match_id, answer)` |
| `guesses` | `match_id`, `round`, `seat`, `turn` (1 to 6), `word`, `colors` (five digits, 0 grey, 1 yellow, 2 green), `received_at`. Key `(match_id, round, seat, turn)` |

A partial unique index keeps `code` unique among waiting matches. Codes use `23456789BCDFGHJKMNPQRSTVWXZ`: no lookalikes, and no vowels, so none spells a word.

**The view,** as sent to one player. Times are milliseconds since 1970:

```ts
interface DuelView {
  id: string; version: number; serverNow: number;
  status: 'waiting' | 'playing' | 'finished';
  code: string | null; expiresAt: number; isHard: boolean;
  timing: { countdown: number; reveal: number; heartbeat: number; goneAfter: number };
  me: DuelPlayer; them: DuelPlayer | null;
  rounds: DuelRound[];
  result: { winner: 'me' | 'them' | null; reason: string } | null;
  nextMatchId: string | null;
}
interface DuelPlayer { name: string; score: number; isAway: boolean; wantsRematch: boolean; hasLeft: boolean }
interface DuelRound {
  number: number; startsAt: number; endsAt: number; endedAt: number | null;
  winner: 'me' | 'them' | null; word: string | null;
  mine: DuelGuess[]; theirs: DuelGuess[];
}
interface DuelGuess { word: string | null; colors: string }
```

`word` on a round, and on the other player's guesses, is `null` until `endedAt` is set.

- [x] **Step 1:** `bun add --exact --dev @electric-sql/pglite@0.6.4`. Write `stand-ins.sql` and `database.ts`. `call` runs in a transaction that sets the guest's ID and `set local role authenticated`, or `anon` when the guest is `null`.
- [x] **Step 2: Failing tests** in `rooms.test.ts`
  - creating a room returns status `waiting`, `me.name` as given, `them` null, and a code matching `/^[2-9BCDFGHJKMNPQRSTVWXZ]{5}$/`
  - joining with the code in lower case gives both players the same match ID, with each seeing the other's name
  - problems: `bad-name` for `'A'`, `'ThirteenChars'` and `'a b'`; `old-version`; `not-found`; `own-room`; `room-full` for a third player; `expired` after `moveClock(600_001)`; `already-playing` when creating or joining during a match
  - creating a second room cancels the first, so its code gives `not-found`
  - `duel_current` returns the open match, and `null` for a new guest
- [x] **Step 3: Failing tests** in `access.test.ts`. They read the list of functions from the database, so later ones are covered without editing the test.
  - `anon` is refused by every `public.duel_*` function
  - a guest cannot select from any `duel` table, or run any `duel.*` function except those the public ones call
  - a guest outside the match is refused by every function that takes a match ID
- [x] **Step 4:** Run `bun run test supabase`. Expected: FAIL, functions do not exist.
- [x] **Step 5:** Write the schema and these functions. The rules live in `duel.*` functions marked `security definer`. Each `public.duel_*` function is a thin `security invoker` wrapper. Revoke `execute` from `public` and `anon`, then grant it to `authenticated`. Creating and joining take an advisory lock on the caller's ID, so one guest can't enter two matches at once.
- [x] **Step 6:** Run `bun run test supabase`, then `bun run check`. Expected: PASS.
- [x] **Step 7:** Commit `Add private duel rooms to the match rules`.

### Task 2: Rounds and points

**Files:** Modify `supabase/schemas/duels.sql`. Test: `supabase/tests/rounds.test.ts`, `supabase/tests/sameRules.test.ts`, `supabase/tests/secrets.test.ts`.

**Interfaces**
- Consumes: Task 1.
- Produces:
  - `public.duel_submit_guess(match_id uuid, round_number int, turn_number int, guess text)`
  - `public.duel_heartbeat(match_id uuid)`, which says the player is still here and ends a round whose time ran out
  - `duel.score(guess text, answer text) returns text` and `duel.breaks_hard_mode(guess text, earlier text[], colors text[]) returns boolean`
  - `duel.advance(match_id uuid)`, which ends whatever has run out of time. Every changing function locks the match row and calls it first
  - `duel.changed(match_id uuid)`, which adds 1 to `version` and sends `{"version": n}` to `duel:<match id>`

**When a round ends,** the next one is created at once, starting after the reveal and the countdown. No timer has to fire on the server.

- [x] **Step 1: Failing tests** in `sameRules.test.ts`
  - `duel.score` equals `feedback` for 10,000 random pairs, and for one pair of each pattern that the word lists can produce
  - `duel.breaks_hard_mode` agrees with `hardModeCheck` for 5,000 random games of 1 to 5 guesses, including repeated letters
- [x] **Step 2: Failing tests** in `rounds.test.ts`
  - round 1 starts 3 seconds after joining and ends 3 minutes later
  - a solve gives 1 point, reveals the word to both, and starts round 2 after 8 seconds
  - the second player's solve sent after that gives `round-over` and no point
  - problems: `not-started`, `not-a-word`, `breaks-hard-mode` (Hard matches only), `no-guesses-left`, `wrong-turn`. None of them uses a turn
  - sending the same round, turn and word twice stores one guess and returns no problem
  - six misses by one player leave the round open with the word still `null`. Six by both end it with no winner
  - `duel_heartbeat` ends a round after 3 minutes with no winner, and does nothing before that
  - the fifth point finishes the match with reason `points` and creates no more rounds
  - after 15 rounds the higher score wins with reason `rounds`, and equal scores give winner `null`
  - no word repeats across 15 rounds
- [x] **Step 3: Failing test** in `secrets.test.ts`: play 20 random matches. After every step, look at both players' views and every live message. The open or upcoming round's word never appears, and the other player's words are `null`.
- [x] **Step 4:** Run `bun run test supabase`. Expected: FAIL.
- [x] **Step 5:** Write the functions. Read `duel.clock()` after taking the row lock, so the order of guesses is the order in which they were let in.
- [x] **Step 6:** Run `bun run test supabase`, then `bun run check`. Expected: PASS.
- [x] **Step 7:** Commit `Add duel rounds, points and time limits`.

### Task 3: Leaving, coming back and rematches

**Files:** Modify `supabase/schemas/duels.sql`. Test: `supabase/tests/presence.test.ts`.

**Interfaces**
- Consumes: Tasks 1 and 2.
- Produces: `public.duel_leave(match_id uuid)`, `public.duel_rematch(match_id uuid)`, and `duel.sweep()`, which players cannot run.

- [x] **Step 1: Failing tests**
  - a host last seen 25 seconds ago (this replaces Task 2's start as soon as someone joins, for this case only): joining gives status `waiting` with both names. The host's next heartbeat starts round 1 for both
  - a player silent for 20 seconds shows as `isAway` to the other. Their next heartbeat clears it and sends a live message
  - after 60 seconds of silence, the other player's heartbeat finishes the match: reason `disconnected`, winner the one who stayed
  - both silent for 60 seconds: reason `abandoned`, no winner, even if one of them comes back first
  - returning at 59 seconds continues the match with the same round and guesses
  - leaving mid-round gives the other player the win with reason `left` and reveals the word. Leaving during the reveal drops the round that hasn't started
  - leaving a waiting room gives `cancelled`, and its code stops working. The same goes for a friend who gives up waiting for the host
  - one rematch request sets `wantsRematch`. Two create one new match with the same names and mode, and both see the same `nextMatchId`
  - `duel.sweep()` finishes matches that both players abandoned and deletes those finished over 7 days ago
- [x] **Step 2:** Run `bun run test supabase`. Expected: FAIL.
- [x] **Step 3:** Write the functions. A heartbeat calls `duel.advance` before updating `seen_at`, so someone who was gone too long can't undo their own loss.
- [x] **Step 4:** Run `bun run test supabase`, then `bun run check`. Expected: PASS.
- [x] **Step 5:** Commit `Handle players leaving, returning and asking for a rematch`.

### Task 4: The local server

**Files:** Create `supabase/local/duelServer.ts`, `src/duel/types.ts`, `src/duel/api.ts`, `src/duel/localApi.ts`. Modify `vite.config.ts`, `package.json`, `playwright.config.ts`, `.gitignore`. Test: `supabase/tests/duelServer.test.ts`.

**Interfaces**
- Consumes: `createDuelDatabase`.
- Produces:
  - `duelServer(options: { isTest: boolean }): Plugin`, working in both `vite` and `vite preview`
  - in `types.ts`: the view types from Task 1, and `ProblemCode`
  - in `api.ts`: `duelBackend(): DuelApi | null`, which is `null` in a normal build
  - ```ts
    interface DuelReply { match: DuelView | null; problem?: ProblemCode }
    interface DuelApi {
      createRoom(name: string, isHard: boolean): Promise<DuelReply>;
      joinRoom(code: string, name: string): Promise<DuelReply>;
      current(): Promise<DuelReply>;
      getMatch(id: string): Promise<DuelReply>;
      submitGuess(id: string, round: number, turn: number, word: string): Promise<DuelReply>;
      heartbeat(id: string): Promise<DuelReply>;
      leave(id: string): Promise<DuelReply>;
      rematch(id: string): Promise<DuelReply>;
      /** Calls back with each new version, and whenever the connection drops or returns. */
      subscribe(id: string, on: { change(version: number): void; connection(isUp: boolean): void }): () => void;
    }
    ```

**Modes:** `--mode duels` turns on the plugin and the local API. `--mode duels-test` also shortens the times (countdown 0.3 s, reveal 0.5 s, heartbeat 0.5 s, away 1.5 s, gone 4 s) and serves `GET /duel-api/test/word/<match id>`, so browser tests know what to type. Neither mode exists in a normal build.

**Players:** each browser tab keeps its own random guest ID in `sessionStorage`. Two tabs are two players, and a reload is the same player.

- [x] **Step 1: Failing tests:** two guests create and join over HTTP; a change reaches both through server-sent events; a third guest's subscription gets status 403; an unknown function name gets 404; the word address gets 404 unless `isTest`.
- [x] **Step 2:** Run `bun run test supabase/tests/duelServer.test.ts`. Expected: FAIL.
- [x] **Step 3:** Write the plugin and `localApi.ts`. Import PGlite only when the plugin is on. Reject request bodies over 10 KB.
- [x] **Step 4:** Add scripts `"dev:duels": "vite --mode duels"` and `"build:duels": "vite build --mode duels-test --outDir dist-duels"`. Serve that build with `"preview:duels": "vite preview --mode duels-test --outDir dist-duels"`. In Playwright, add a second web server on port 4174 for that build, and a project `duels` that runs `duel*.spec.ts` against it. The `chrome` project keeps testing the normal build. Ignore `dist-duels/`.
- [x] **Step 5:** Run `bun run check` and `bun run build`, then search `dist/` for `duel-api` and `pglite`. Expected: PASS, and no matches.
- [x] **Step 6:** Commit `Run duels on a local server`.

### Task 5: Home screen

**Files:** Create `src/components/HomeScreen.tsx`, `src/components/SoloGame.tsx`. Modify `src/App.tsx`, `tests/e2e/helpers.ts` and the specs that open or reload the app. Test: `tests/e2e/home.spec.ts`.

**Interfaces**
- Consumes: `duelBackend()`.
- Produces:
  - `HomeScreen({ canContinue, duel, onSolo, onDuel, onSettings })`, where `duel` is `'ready' | 'offline' | 'unavailable'`
  - `App` holds settings and which screen is open: `'home' | 'solo' | 'duel'`. `SoloGame` holds everything else that is in `App.tsx` today
  - helper `openSolo(page)`, used after every load or reload

- [x] **Step 1: Failing tests**
  - the app opens on "Wordfish" with **Play solo**, **Duel** and **Settings**
  - an unfinished game changes the button to **Continue solo**, which restores the board
  - the title in a solo game returns home, and the game is still there afterwards
  - a normal build shows Duel turned off with "Duels are unavailable right now"
  - in the `duels` project, going offline shows "Duels need internet", and solo still opens
  - the screen fits 320 by 568, and works with only a keyboard
- [x] **Step 2:** Run `bun run test:e2e home`. Expected: FAIL.
- [x] **Step 3:** Move the solo game out of `App.tsx` without changing how it behaves. Then add the home screen, and load `DuelApp` with `lazy` so solo players never download it at start.
- [x] **Step 4:** Run `bun run check` and `bun run test:e2e`. Expected: PASS, with the earlier tests changed only in how they open the game.
- [x] **Step 5:** Commit `Open on a home screen with solo and duel`.

### Task 6: Boards that don't know the answer

**Files:** Modify `src/components/Board.tsx`, `WordRow.tsx`, `src/game/tiles.ts`, `refusal.ts`, `src/worker/useReviews.ts`, `src/review/describeMove.ts`, `src/components/MoveCard.tsx`, and their callers and tests. Create `src/components/ColorBoard.tsx`.

A duel player's app has colors but no answer, so these pieces must work from colors.

**Interfaces**
- Produces:
  - `interface PlayedRow { word: string; states: TileState[] }`
  - `playedRows(guesses: string[], answer: string): PlayedRow[]` and `rowFromColors(word: string, colors: string): PlayedRow`
  - `keyStates(rows: PlayedRow[]): Map<string, TileState>`
  - `refusalFor(input: { rows: PlayedRow[]; draft: string; isHard: boolean }): string | null`
  - `Board({ rows, draft, rejections, revealedRow })`
  - `ColorBoard({ name, guesses }: { name: string; guesses: DuelGuess[] })`. Each row is labelled like "Maya, guess 2: 1 right spot, 2 wrong spot". Letters show once `word` is set
  - `useReviews(games: ReviewableGame[]): Map<string, ReviewState[]>`, keyed by game ID
  - `describeMove(move, isSolved, isTheirs = false)`, where `isTheirs` changes "Your guess" to "Their guess" and "About your guess" to "About their guess"

- [x] **Step 1: Failing unit tests:** `rowFromColors('moist', '00102')` gives absent, absent, present, absent, correct; `refusalFor` gives the same messages from rows as it did from an answer; `describeMove` with `isTheirs` never says "your".
- [x] **Step 2:** Run `bun run test src`. Expected: FAIL.
- [x] **Step 3:** Change the pieces and their callers.
- [x] **Step 4:** Run `bun run check` and `bun run test:e2e`. Expected: PASS, with solo looking and behaving the same.
- [x] **Step 5:** Commit `Let boards and reviews work without knowing the answer`.

### Task 7: Following a live match

**Files:** Create `src/duel/clock.ts`, `src/duel/duelReducer.ts`, `src/duel/useDuel.ts`. Test: `src/duel/clock.test.ts`, `src/duel/duelReducer.test.ts`.

**Interfaces**
- Consumes: `DuelApi`, `refusalFor`.
- Produces:
  - `addSample(clock: ServerClock, sentAt: number, receivedAt: number, serverNow: number): ServerClock` and `serverTime(clock: ServerClock, now: number): number`, using the sample with the shortest round trip
  - `phaseOf(view: DuelView, now: number): Phase`, where `Phase` is one of `{kind:'waiting'}`, `{kind:'countdown', seconds}`, `{kind:'playing', secondsLeft}`, `{kind:'spent', secondsLeft}` (your six guesses are used), `{kind:'reveal', round, secondsLeft}`, `{kind:'result'}`
  - `duelReducer(state: DuelState, action: DuelAction): DuelState`, with `DuelState { view, draft, isSending, refusal, rejections, isConnected }`
  - `useDuel(api: DuelApi, matchId: string)`, returning the state, the phase, and `type`, `erase`, `submit`, `leave`, `rematch`

- [x] **Step 1: Failing tests**
  - a device clock 7 minutes fast or slow gives the same phase as a correct one
  - phases at each boundary: 1 ms before and at `startsAt`, `endsAt`, the end of the reveal, and the end of the countdown
  - the last round's reveal shows for 5 seconds before `result`. A match that ended by leaving goes straight to `result`
  - a view older than the current version is ignored
  - a new round clears the draft and refusal. The other player's guess keeps them
  - a refused guess keeps the draft and adds a rejection. An accepted one clears the draft
  - submitting while a guess is being sent does nothing
- [x] **Step 2:** Run `bun run test src/duel`. Expected: FAIL.
- [x] **Step 3:** Write them. `useDuel` fetches the match when a message brings a newer version, when the connection returns and when the page becomes visible. It sends heartbeats at the interval in `timing`, and one more just after `endsAt`. A guess that fails to send is tried again with the same turn number.
- [x] **Step 4:** Run `bun run check`. Expected: PASS.
- [x] **Step 5:** Commit `Follow a live match in the app`.

### Task 8: Starting a duel

**Files:** Replace the stand-in `src/duel/DuelApp.tsx`. Create `src/duel/StartScreen.tsx`, `src/duel/WaitingRoom.tsx`, `src/duel/problems.ts`. Modify `src/storage/settings.ts` and `db.ts` (optional `duelName`). Test: `tests/e2e/duel-start.spec.ts`.

**Messages** in `problems.ts`:

| Code | Text |
| :--- | :--- |
| `bad-name` | Use 2 to 12 letters or numbers |
| `not-found` | No room has that code |
| `expired` | That code has expired |
| `room-full` | That room is full |
| `own-room` | That's your own room |
| `already-playing` | You're already in a duel |
| `old-version` | Update Wordfish to play duels |
| No answer from the server | Duels are unavailable right now |

- [x] **Step 1: Failing tests,** with two browser contexts
  - creating a room shows the code and "Waiting for your friend". Joining from the second browser starts the countdown in both
  - the code works in lower case and with spaces around it
  - each message in the table that a player can cause appears next to its field, and goes away when they type
  - the name is remembered after a reload
  - **Copy** puts the code on the clipboard and says "Copied". **Share** appears only where the browser supports it
  - **Cancel** returns to the start screen, and the code stops working
  - reloading in the waiting room returns to it
  - a friend who joins while the host's page is asleep sees "Waiting for Alex to come back"
  - "Find a match" is not shown yet, since public matches come later
- [x] **Step 2:** Run `bun run test:e2e duel-start`. Expected: FAIL.
- [x] **Step 3:** Build the screens. The mode choice reuses the style of `ModePicker`. When the app opens with a match in progress, it goes straight back to it.
- [x] **Step 4:** Run `bun run check` and `bun run test:e2e duel-start`. Expected: PASS.
- [x] **Step 5:** Commit `Create and join private duel rooms`.

### Task 9: The match screen

**Files:** Create `src/duel/MatchScreen.tsx`, `src/duel/ScoreBar.tsx`, `src/duel/HoldButton.tsx`, `src/duel/peek.ts`. Modify `src/index.css`. Test: `src/duel/peek.test.ts`, `tests/e2e/duel-match.spec.ts`.

**Interfaces**
- Produces: `peekReducer(state: PeekState, event: PeekEvent): PeekState`, with `PeekState { isShown: boolean; isLatched: boolean; pressedAt: number | null }` and events `press`, `release`, `click` (a screen reader's press), `interrupt` and `type`. A press shorter than 250 ms is a tap.

- [x] **Step 1: Failing unit tests:** hold shows and release hides; a tap keeps it shown until the next tap; `interrupt` and `type` always hide it; `click` without a press switches it.
- [x] **Step 2: Failing browser tests**
  - countdown, then both boards open. Each side shows its name, five dots and "2 of 6 guesses"
  - the other player's colors appear on hold (phone size) and beside your board (wide), with no letters anywhere in the page until the round ends
  - releasing, sliding off the button and a new round each bring your board back, with the half-typed word still there except after a new round
  - tap, tap again, and typing a letter work as designed, as do Space and Enter on the button
  - a refused word shows its reason in the button's place on a phone, and nothing on the screen moves
  - after six misses it says "Out of guesses. Maya is still playing", without the word
  - when a round ends: "Maya got it first" or "You got it first" or "Nobody got it", then the word, letters on the other board, and the dot filled in
  - no scrolling at 320 by 568, 390 by 844 and 844 by 390. Both boards are the same size at 1280 by 800
- [x] **Step 3:** Run both. Expected: FAIL.
- [x] **Step 4:** Build it to the layouts in the design. The hold button captures the pointer, turns off the long-press menu and ignores repeated keydown events. The timer is not read aloud each second. Round results are.
- [x] **Step 5:** Run `bun run check` and `bun run test:e2e duel-match`. Expected: PASS. Look at screenshots of all four sizes in both color themes.
- [x] **Step 6:** Commit `Add the duel match screen`.

### Task 10: Result, rematch and review

**Files:** Create `src/duel/ResultScreen.tsx`, `src/duel/DuelReview.tsx`, `src/duel/matchAccuracy.ts`. Test: `src/duel/matchAccuracy.test.ts`, `tests/e2e/duel-result.spec.ts`.

**Interfaces**
- Produces: `matchAccuracy(rounds: ReviewState[][]): number | 'pending' | null`, the average over every guess in the match, or `null` when there are none.

- [x] **Step 1: Failing tests**
  - `matchAccuracy([])` and `matchAccuracy([[], []])` are `null`. It equals `gameAccuracy` for one round, and weighs each guess the same across rounds of different lengths
  - winning 5 rounds shows "You win" to one player and "Maya wins" to the other, with the score
  - a draw, "Maya left" and "Maya lost connection" each have their own text
  - review: both accuracies at the top, a list of rounds, and a switch between your guesses and Maya's. Your cards match a solo review of the same guesses
  - a player with no guesses shows "No guesses" instead of a number
  - rematch: the first click shows "Waiting for Maya". The second starts a new match for both, at 0 to 0
  - **Home** returns to the home screen, and the other player sees that a rematch isn't possible
- [x] **Step 2:** Run both. Expected: FAIL.
- [x] **Step 3:** Build them from `MoveCard` and `useReviews`. Rounds are analyzed as they end, so the review is usually ready when the match is over.
- [x] **Step 4:** Run `bun run check` and `bun run test:e2e duel-result`. Expected: PASS.
- [x] **Step 5:** Commit `Add duel results, rematches and reviews`.

### Task 11: When things go wrong, and a real try

**Files:** Modify `src/duel/MatchScreen.tsx`, `src/components/SoloGame.tsx`, `README.md`, both specs. Create `src/game/newId.ts`. Test: `tests/e2e/duel-trouble.spec.ts`, `src/game/newId.test.ts`.

- [x] **Step 1: Failing tests**
  - reloading mid-round returns to the same round, guesses and time left
  - going offline shows "Reconnecting" to that player and "Maya lost connection" to the other. Coming back clears both
  - staying offline too long gives the other player the win, and the returning player sees that result
  - **Leave** asks first. "Keep playing" changes nothing, and "Leave" ends the match for both
  - a guess whose reply is lost is sent again and counts once
  - a whole match with only a keyboard
  - `newId()` returns a valid ID when `crypto.randomUUID` is missing, as it is on plain `http`
- [x] **Step 2:** Run them. Expected: FAIL.
- [x] **Step 3:** Build what is missing. `newId()` replaces `crypto.randomUUID()` in the app, so a phone on the same Wi-Fi can open it without `https`.
- [x] **Step 4:** Run `bun run check` and all of `bun run test:e2e`. Expected: PASS.
- [x] **Step 5:** Search the normal build again for `duel-api` and `pglite`. Expected: no matches. Compare the size of the first download with the current one, and explain any growth over 10 KB.
- [x] **Step 6:** Compare the result with the duel design, and list anything missing.
- [x] **Step 7:** Update the README with `bun run dev:duels`, and the status lines in both specs. Commit `Handle lost connections and finish local duels`.
- [ ] **Step 8, for the owner:** play a match in two windows. To use a phone on the same Wi-Fi, run `bun run dev:duels --host` and open the address it prints. Windows may ask to allow it through the firewall. Installing the app and offline play still need `https`.
