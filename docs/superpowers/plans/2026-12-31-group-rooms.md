# Group Rooms Implementation Plan (step 1: rooms with a code)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Status:** approved by the owner on 2026-12-31, to be built natively on the branch `group-rooms`.

**Goal:** 2 to 10 friends join one room with a code. Three or more play a group match of 5 rounds, and two play today's duel.

**Architecture:** A group is a row in today's `duel.matches` with a new kind. Sign-in, words, coloring, channels and clean-up are shared, and rules that assume two seats run only for duels. Replies carry a group in a new `group` field beside `match`, so an old app never mistakes one for a duel. In the app, the live connection and typing are taken out of `useDuel` and shared, and the group screens are new files.

**Tech Stack:** as today (Supabase Postgres functions, React, Vitest with PGlite, Playwright). No new dependency.

**Spec:** [Group Rooms Design](../specs/2026-12-31-group-rooms-design.md), build order step 1. The [picture](../specs/2026-12-31-group-rooms-layout.png) shows the arrangement.

**Left for step 2, in its own plan:** Let anyone join, made-up names in groups, and the open rooms list. Until then the Duel page has no **Open rooms** button and the room has no switch.

## Global Constraints

- "Your board never moves", and nothing covers it except the countdown and the question after Leave.
- "At most 10 players in a room."
- A player who runs out of guesses doesn't see the word until the round ends. No message ever holds a word or a letter.
- Today's duels keep their rules and screens. Existing duel tests change only where they create or join a room.
- Tile colors come from the variables in `src/index.css`. Color is never the only sign.
- Everything works by keyboard and screen reader, at 4.5:1 contrast, without motion when reduced motion is on, and fits 320 by 568.
- Solo play never downloads the duel screens.
- Never edit a migration that has been run. New rules go into `duels.sql` **and** the one new migration.
- Use only `supabase-wordfish` and, when the owner says so, `supabase-wordfish-prod`. Tests never touch prod.
- `bun run check` before every commit. Commit messages are one short sentence starting with a verb.
- Work on a new branch, `group-rooms`. Ask the owner before each push, merge and migration.

## Review Focus

1. **Someone joins in the same moment as Start, or two take the last seat.** Either they are in the match or they are told why not. Task 1, 2 and 8.
2. **The host goes to a chat app to send the code.** The room must still be theirs when they return within 2 minutes. Tasks 1 and 5.
3. **A live message is lost or arrives late.** Boards must be right again at the next message. Task 4.
4. **One player's phone dies in the middle of a round.** The other nine must not wait 3 minutes. Task 2.
5. **An old copy of the app is still open.** Its duels work, and a group's code tells it to update. Tasks 1 and 8.

## Files

| File | Change |
| :--- | :--- |
| `supabase/schemas/duels.sql`, `supabase/migrations/20270103000000_duel_groups.sql` | Group rules |
| `supabase/local/database.ts`, `duelServer.ts` | New settings, messages with a guess in them |
| `supabase/tests/groupRooms.test.ts`, `groupRounds.test.ts` | New. Every rule below |
| `src/duel/useLiveMatch.ts` | New. Connection, clock, heartbeats and guessing, taken out of `useDuel.ts` |
| `src/duel/types.ts`, `api.ts`, `localApi.ts`, `supabaseApi.ts`, `problems.ts`, `duelReducer.ts`, `clock.ts`, `resume.ts` | Groups beside duels |
| `src/duel/group/` | New. `useGroup.ts`, `groupPhase.ts`, `applyGuess.ts`, `shortNames.ts`, `GroupMatch.tsx`, `GroupRoom.tsx`, `GroupScreen.tsx`, `PlayerStrip.tsx`, `PlayerList.tsx`, `MiniBoard.tsx`, `Ranking.tsx`, `GroupResult.tsx` |
| `src/duel/StartScreen.tsx`, `DuelApp.tsx`, `WaitingRoom.tsx`, `src/index.css` | The new Duel page, opening groups |
| `tests/e2e/group-room.spec.ts`, `group-match.spec.ts`, `group-result.spec.ts`, `groups.ts` | New |
| `tests/live/group.live.ts`, `tests/live/load.ts` | New |

---

## Part A: the server

### Task 1: Rooms for up to 10

**Files:** Modify `duels.sql`, `database.ts`, `helpers.ts`, `access.test.ts`. Create the migration and `groupRooms.test.ts`.

**Interfaces:**
- Produces, in the database: `matches.kind text not null default 'duel' check (kind in ('duel', 'group'))`, `matches.host_seat smallint`, `matches.code_from timestamptz` (when the code's 10 minutes began). `players.seat` allows 1 to 10. Table `duel.removed_players (match_id, user_id)`, locked like the others.
- Produces, in `duel.settings`: `max_players int 10`, `group_rounds int 5`, `group_reveal interval '8 seconds'`, `seat_for interval '2 minutes'`.
- Produces: `public.duel_create_group(player_name text, is_hard boolean, list_version text)`, `public.duel_join_group(room_code text, player_name text, list_version text)`, `public.duel_remove_player(match_id uuid, seat int)`, `public.duel_new_code(match_id uuid)`. Each calls the `duel.` function of the same name, as today.
- Produces: `duel.reply` returns `{ match: null, group: <view> }` for a group and `{ match: <view> }` for a duel.
- Produces: the group view, which is `GroupView` in Task 4.
- Produces: `duel.leave_open(p_match uuid, p_user uuid)`, which closes a waiting duel but only takes the guest out of a group.
- Produces, in `helpers.ts`: `createGroup(db, guest, name?, isHard?)`, `joinGroup(db, guest, code, name)`, `groupOf(reply): GroupView`, `fillGroup(db, size): Promise<{ id: string; code: string; guests: string[] }>`.

- [ ] **Step 1: Failing tests** in `groupRooms.test.ts`:
  - `a room takes ten players, and refuses the eleventh`: `room-full`.
  - `everyone sees the same players in the order they joined`, with their own seat in `mySeat` and the host in `hostSeat`.
  - `two players with one name are told apart`: `Alex`, then `alex`, gives `Alex` and `alex 2`.
  - `the code lasts 10 minutes from the last player who joined`: join at 9 minutes, and another can join at 18. At 10 minutes after the last one, `expired`.
  - `the host can get a new code, and the old one stops working`: the old one gives `not-found`, and nobody is removed.
  - `only the host can remove a player or change the code`: others get `not-host`, and nothing changes.
  - `a removed player is out and cannot come back`: `duel_get_match` raises `Not in this match`, and joining gives `not-found`. The host can't remove themselves.
  - `leaving frees the seat, and the longest-waiting player becomes host`.
  - `the last one to leave closes the room`.
  - `someone away for 2 minutes loses their seat`: at 119 seconds they still have it. A host who was away loses it too when a friend is there.
  - `a host alone keeps the room until the code runs out`: away for 9 minutes, and it is still there. After 10 minutes the clean-up closes it. A host who is there keeps it, and can get a new code.
  - `creating, joining or searching elsewhere takes you out of a group without closing it`: also for `duel_create_room` and `duel_find_match`.
  - `an old app is told to update`: `duel_join_room` with a group's code gives `old-version`.
  - `a new app can join a room made by an old one`: `duel_join_group` with the code of `duel_create_room` returns a `match`, ready for the READY check.
  - `duel_current returns to the room after a reload`, in `group`, with `match` null.
- [ ] **Step 2:** Run `bun run test supabase/tests/groupRooms.test.ts`. Expected: fails, because the functions don't exist.
- [ ] **Step 3: Implement.** Points the tests don't settle:
  - Every function that moves a guest between rooms takes `duel.lock_guest`, then `duel.lock_search`, then matches in order of ID. Add `lock_search` to `create_room` as well, or a rematch and a new room could wait for each other.
  - A new seat is the lowest free number. The order of joining comes from a new column, `players.joined_at`.
  - `create_room`, `join_room` and `find_match` call `duel.leave_open` where they now call `duel.finish(v_open, null, 'cancelled')`.
  - `open_match` counts a waiting group for as long as the guest has a row in it, and leaves out a match being played that the guest has left.
  - `advance` hands a group to a new `duel.advance_group`, which for a waiting room drops who was away longer than `seat_for`, passes on the host, and closes an empty or expired room.
  - `arrive` only updates `seen_at` in a group, and calls `changed` if the player was thought to be away.
- [ ] **Step 4: Migration.** The same changes with `alter table` and `create or replace`. As in `20270102000000_duel_public_matches.sql`, close each new function to `public, anon` and open only the pairs the app calls to `authenticated`.
- [ ] **Step 5:** In `access.test.ts`, the number of tables becomes 7.
- [ ] **Step 6:** Run `bun run test supabase`. Expected: all pass, including `the migrations add up to the rules in duels.sql`. Commit `Let up to ten players share a room`.

### Task 2: Group matches

**Files:** Modify `duels.sql`, the migration, `database.ts`, `helpers.ts`. Create `groupRounds.test.ts`.

**Interfaces:**
- Consumes: Task 1.
- Produces: `public.duel_start(match_id uuid)`, `public.duel_play_again(match_id uuid)`.
- Produces, in the database: `matches.player_count int` (set at Start), `players.place int`, `guesses.points int` (set on a solving guess in a group).
- Produces, in `helpers.ts`: `startGroup(db, size): Promise<{ id: string; guests: string[] }>`, in round 1 after the countdown; `passGroup(db, group, ms)`; `playGroup(db, guest, id, word)`.

- [ ] **Step 1: Failing tests** in `groupRounds.test.ts`:
  - Start: `only the host can start` (`not-host`). `a match needs two players who are here` (`not-enough-players`). `three start at once, without a ready check`: status `playing`, and round 1 starts 3 seconds later. `nobody can join after the start` (`started`).
  - `two players get today's duel`: after Start the reply has `match`, with the READY check, and `duel_current` agrees. Also when their seats were 2 and 3. Both READY starts round 1.
  - `solving gives points in order`: in a room of 4, the solvers get 4, 3 and 2, and the last player 0.
  - `solving does not end the round for the others`, and a second guess after solving gives `no-guesses-left`.
  - `scores change only when the round ends`, while the round's `boards` show the points at once.
  - `the round ends when everyone here is done`: solved, and out of guesses.
  - `the round does not wait for someone away`: 21 seconds without a heartbeat, the others are done, and the next heartbeat ends it.
  - `the round ends after 3 minutes`, and unsolved gives 0.
  - `the next round starts after 8 seconds and the countdown`.
  - `five rounds decide the match`: reason `rounds`, and `place` follows the points.
  - `equal points go to who solved more, then to who was faster, then share the place`.
  - `a player out of guesses is not told the word` until the round ends.
  - `leaving drops a player to the bottom, and the match goes on`. The others' round ends if they were the last one guessing. The points for first stay the same in the next round.
  - `going home after the result does not change the ranking`.
  - `a player who was gone for two rounds can come back`, with their points.
  - `the last player left wins`: reasons `left` and `disconnected`. `nobody left ends without a winner`: `abandoned`. Points of the round being played count.
  - Play again: `the first to press it hosts a new room, and the next one joins it`. Nobody else is moved. `if that room has started, a new one is made`. `a result can still be reopened after someone pressed it`.
- [ ] **Step 2:** Run `bun run test supabase/tests/groupRounds.test.ts`. Expected: fails.
- [ ] **Step 3: Implement.** `start` for two players sets `kind = 'duel'` and gives them seats 1 and 2, the lower seat first and in two updates, because the primary key is checked row by row. `finish` adds the open round's points for a group. `unseen_result` ignores `next_match_id` for a group. The two rules that are easy to get wrong:

```sql
/* Ends the open round of a group once nobody who is here can still guess, or its time is up. */
-- v_round is the open round, already started. "Here" is not has_left and seen within away_after.
  select count(*) filter (where h.is_here),
    count(*) filter (where h.is_here and not h.is_done)
  into v_here, v_guessing
  from (
    select not p.has_left and p.seen_at > v_now - v_settings.away_after as is_here,
      exists (
        select 1 from duel.guesses g
        where g.match_id = p_match and g.round = v_round.number and g.seat = p.seat
          and (g.points is not null or g.turn = 6)
      ) as is_done
    from duel.players p where p.match_id = p_match
  ) h;
  if v_round.ends_at > v_now and (v_here = 0 or v_guessing > 0) then return false; end if;

/* Places everyone by the rounds that ended. Runs after each round, when someone leaves and at the
   end, and never again after that, so going home can't change a result. */
  update duel.players p set place = r.place
  from (
    select q.seat, rank() over (
      -- p_winner is only set for the last player left, who wins whatever the points.
      order by q.has_left, p_winner is distinct from q.seat, q.score desc,
        count(g.turn) desc, coalesce(sum(g.received_at - d.starts_at), '0') asc
    ) as place
    from duel.players q
    left join (duel.guesses g join duel.rounds d
      on d.match_id = g.match_id and d.number = g.round and d.ended_at is not null)
      on g.match_id = q.match_id and g.seat = q.seat and g.points is not null
    where q.match_id = p_match
    group by q.seat, q.has_left, q.score
  ) r
  where p.match_id = p_match and p.seat = r.seat;
```

- [ ] **Step 4:** Run `bun run test supabase`. Expected: all pass, with every existing duel test unchanged. Commit `Play rounds with a whole group`.

### Task 3: Small messages

**Files:** Modify `duels.sql`, the migration, `database.ts`, `duelServer.ts`, `src/duel/localApi.ts`. Test: `secrets.test.ts`, `groupRounds.test.ts`, `duelServer.test.ts`.

**Interfaces:**
- Produces: `duel.changed(p_match uuid, p_guess jsonb default null)`. The migration drops the old one first, because both would fit a call with one argument.
- Produces: the message `{ version, guess?: { round, seat, turn, colors, points } }`, with `points` null unless solved.
- Produces: `DuelDatabase.onChange(listener: (matchId: string, message: ChangeMessage) => void)`. The local server's live stream sends the message as JSON instead of a bare number, and `localApi.ts` reads it that way. It passes on only the version until Task 4.
- Produces: `duel_get_match`, `duel_current`, `duel_join_group` and `duel_create_group` return all rounds. For a group, `duel_heartbeat` and `duel_submit_guess` return only the last two.

- [ ] **Step 1: Failing tests:**
  - `a guess in a group tells the others its colors`: exactly the fields above. A guess that ends the round sends only a version.
  - `a guess in a duel still sends only a version`.
  - `a heartbeat in round 5 leaves out the first three rounds, and opening the match returns all five`.
  - In `secrets.test.ts`, play 5 random matches of 4 players the way the test does for two. No reply to anyone holds the word of an open round. No reply ever holds another player's word, open round or not. A message holds only the allowed fields.
- [ ] **Step 2:** Run them. Expected: fail.
- [ ] **Step 3: Implement.** Run `bun run test supabase`. Expected: all pass. Commit `Send a group's guesses in the live message`.

---

## Part B: the app

### Task 4: Share the live connection

**Files:** Create `useLiveMatch.ts`, `group/useGroup.ts`, `group/groupPhase.ts`, `group/applyGuess.ts` with tests for the last two. Modify `types.ts`, `api.ts`, `localApi.ts`, `supabaseApi.ts`, `problems.ts`, `duelReducer.ts`, `clock.ts`, `resume.ts`, `useDuel.ts`, `testViews.ts`. Test: also `supabaseApi.test.ts`, `duelReducer.test.ts`.

**Interfaces:**
- Produces, in `types.ts`:

```ts
/** What every live match has in common. */
export interface LiveView {
  id: string;
  version: number;
  serverNow: number;
  status: 'waiting' | 'playing' | 'finished';
  isHard: boolean;
  timing: { countdown: number; reveal: number; heartbeat: number; goneAfter: number };
  rounds: LiveRound[];
}
export interface LiveRound {
  number: number;
  startsAt: number;
  endsAt: number;
  endedAt: number | null;
  /** Hidden until the round has ended. */
  word: string | null;
  mine: DuelGuess[];
}
/** A group as one player may see it. */
export interface GroupView extends LiveView {
  /** Only while the room is waiting. */
  code: string | null;
  expiresAt: number;
  /** The latest moment the match can end. Zero while waiting. */
  lastsUntil: number;
  maxPlayers: number;
  roundCount: number;
  mySeat: number;
  hostSeat: number;
  /** In the order they joined. */
  players: GroupPlayer[];
  rounds: GroupRound[];
  result: { reason: EndReason } | null;
}
export interface GroupPlayer {
  seat: number;
  name: string;
  score: number;
  /** Shared by equal players. Zero before the first round has ended. */
  place: number;
  isAway: boolean;
  hasLeft: boolean;
}
export interface GroupRound extends LiveRound {
  /** Everyone else's guesses, by seat. Colors only, even after the round. */
  boards: { seat: number; colors: string[]; points: number | null }[];
  /** What this player's solving guess was worth. */
  myPoints: number | null;
}
export interface ChangeMessage {
  version: number;
  guess?: { round: number; seat: number; turn: number; colors: string; points: number | null };
}
```

- Produces: `DuelReply.group?: GroupView | null`. New `ProblemCode`s: `started` (`That room has already started`), `not-enough-players` (`Wait for another player`), `not-host` (no text).
- Produces: `DuelApi.createGroup(name, isHard, giveUp?)`, `joinGroup(code, name, giveUp?)`, `start(id)`, `removePlayer(id, seat)`, `newCode(id)`, `playAgain(id)`. `DuelListener.change(message: ChangeMessage)`.
- Produces: `useLiveMatch<V extends LiveView>({ api, initial, vibration, viewIn, phaseOf, apply? }): LiveMatch<V>`. `viewIn(reply: DuelReply): V | null` picks this kind of view. `apply(view: V, message: ChangeMessage): V | null` draws a message, or returns null to fetch instead. `LiveMatch<V>` has everything `Duel` has today except `leave`, `ready` and `rematch`, plus `ask` and `update`.
- Produces: `applyGuess(view: GroupView, message: ChangeMessage): GroupView | null`, `groupPhase(view: GroupView, now: number): Phase`, `useGroup(api, initial, vibration, onDuel: (match: DuelView) => void): Group`.

- [ ] **Step 1: Move code without changing it.** Take the shared part out of `useDuel` into `useLiveMatch`, and make `duelReducer` generic over `LiveView`. Run `bun run check` and the duel browser tests. Expected: all pass, with no test changed. Commit `Share the live connection between kinds of matches`.
- [ ] **Step 2: Failing tests** for `applyGuess`: the next version adds the colors. A gap in versions, another round, a turn out of order, or a message without a guess returns null. A guess by this player returns null, because their own reply has the word. An older version changes nothing.
- [ ] **Step 3: Failing tests** for `groupPhase`: waiting (expired or not), countdown, playing, reveal for `timing.reveal` after the round, reveal after the last round before the result, and the result at once when the match ended early.
- [ ] **Step 4: Failing tests** in `duelReducer.test.ts`: a view that holds only the last two rounds keeps the earlier ones that the app already had. In `supabaseApi.test.ts`: `createGroup` and `joinGroup` may make a guest, and the other new calls may not.
- [ ] **Step 5: Implement.** `useGroup` calls `onDuel` when a reply holds a `match` instead of a `group`. `rememberDuel` accepts a `GroupView`, and uses `lastsUntil` while it is being played, because a player can return until the end.
- [ ] **Step 6:** Run `bun run check`. Expected: all pass. Commit `Follow a group match live`.

### Task 5: The Duel page and the room

**Files:** Create `group/GroupMatch.tsx`, `group/GroupRoom.tsx`, `tests/e2e/groups.ts`, `tests/e2e/group-room.spec.ts`. Modify `StartScreen.tsx`, `DuelApp.tsx`, `WaitingRoom.tsx`, `src/index.css`, `duelServer.ts` (short `group_reveal: '2 seconds'` and `seat_for: '4 seconds'` for tests), `tests/e2e/duels.ts`, and the specs that create a room. Also `api.ts`, `localApi.ts`, `supabaseApi.ts`, and `startMatch` in `tests/live/guests.ts`.

**Interfaces:**
- Consumes: Task 4.
- Produces: `GroupMatch({ api, initial, vibration, onDuel, onGroup, onExit, onHome })`, which picks the screen by phase.
- Produces: `GroupRoom({ group, onStart, onRemove, onNewCode, onLeave })`.
- Produces, in `groups.ts`: `addPlayers(page, code, names): Promise<Player[]>`. These players have no browser. They call the local server directly and send heartbeats until the test ends. `Player` has `guess(word)`, `leave()` and `goQuiet()`.
- `DuelApi.createRoom` and `joinRoom` go, because nothing calls them any more. The server keeps their functions for old apps.
- `duels.ts`: `startMatch` now presses **Start** before the READY check. Its result stays the same.

- [ ] **Step 1: Failing browser tests:**
  - `a host and nine friends fill a room`: the page shows `10 of 10 players` and every name.
  - `two friends press Start and get the ready check`, then today's duel.
  - `three friends start without a ready check`.
  - `friends wait for the host`: they read `Waiting for the host to start`, and have no Start or remove buttons.
  - `Start waits for a second player`: its place says `Waiting for players`.
  - `the host removes a player after a question`: `Remove Leo?` with **Remove** and **Stay**. The removed player reads `You're no longer in that room` on the Duel page.
  - `a friend becomes host when the host leaves`.
  - `an expired code can be replaced`, `the code can be copied and shared`, `a reload returns to the room`, `the room says Reconnecting without a connection`: these replace the same tests of the old waiting room.
  - `the room fits 320x568 and 844x390 with ten players`: no sideways scrolling, and **Start** is in view.
  - `the room works with only a keyboard`, and joining and leaving are announced (`Maya joined`, `Maya left`).
- [ ] **Step 2:** Run `bun run test:e2e group-room`. Expected: fail.
- [ ] **Step 3: Duel page,** as in the design without **Open rooms**: name and mode in one row, `Play with anyone` with **Find a match, 1 against 1**, `Play with friends` with **Create a room**, and the code with **Join**. Errors keep their reserved line. Below 360 pixels name and mode go on two lines. An invite link shows only the name and the code, under `Join a room`.
- [ ] **Step 4: Room,** as in the picture. `RoomCode` moves here from `WaitingRoom.tsx`, which keeps only the READY check. Two columns of players, each at least 44 pixels high where it has a button. The page title still becomes `Maya is here` when someone joins.
- [ ] **Step 5: `DuelApp`** holds a `DuelView` or a `GroupView`, and opens whichever a reply has. `onDuel` replaces the group with the duel of the same ID. A room that an old version of the app left waiting without a friend is closed, with `The room was closed`, because the new app has no screen for it. Test it by making one through the local server.
- [ ] **Step 6:** Run `bun run check`, then `bun run test:e2e`. Expected: all pass. Commit `Gather up to ten friends in a room`.

### Task 6: The match screen

**Files:** Create `group/GroupScreen.tsx`, `PlayerStrip.tsx`, `PlayerList.tsx`, `MiniBoard.tsx`, `Ranking.tsx`, `shortNames.ts` with a test, `tests/e2e/group-match.spec.ts`. Modify `src/index.css`, `LeaveDialog.tsx`.

**Interfaces:**
- Consumes: `Group` from `useGroup`, `Board`, `Keyboard`.
- Produces: `shortNames(names: string[]): string[]`, `Ranking({ players, mySeat, gains })`, where `gains: Map<number, number>` holds the points won by seat, `MiniBoard({ colors })`, which is hidden from screen readers because the row around it says the same in words.

- [ ] **Step 1: Failing tests** for `shortNames`: the first two letters (`MA`), the first letters of two words (`BO` for Bold Orca), the first and last letter when two would be the same (`Maya`, `Mateo` give `MA`, `MO`), and a number when that is taken too (`M2`).
- [ ] **Step 2: Failing browser tests:**
  - `your board never moves`: with 10 players at 320x568, 390x844, 768x1024, 1280x800 and 844x390, the board's box is the same while guessing, after a refusal, after finishing, between rounds and in the next round. Nothing scrolls.
  - `nothing covers your board`: at the center of each of its 30 tiles, `elementFromPoint` is inside the board, in the same states.
  - `the others' guesses arrive without asking the server`: count the requests while another player guesses. Expected: none besides heartbeats.
  - `a lost message is made up for`: drop one with `page.route`, and the next one brings every board up to date.
  - `solving shows your place and points at once`: `Solved in 3. You came 2nd: +3 points`, and `Waiting for 2 players`. Out of guesses shows `Out of guesses` without the word.
  - `the ranking shows between rounds`, sorted, with your row marked and the points won.
  - `a player who leaves or loses connection is marked, and the round goes on`.
  - `a reload returns to the same round`, before and after solving.
  - `the keyboard changes color only after the tiles have flipped`, as in a duel.
  - `a group match can be played with only a keyboard`, and announces a finish as `Maya solved it. 1 of 3 have finished.`, never every guess. Between rounds it announces the word, your place and your points.
  - `Leave asks first`: `The match goes on without you.` The board may be covered only here.
  - `the White and blue theme colors the small boards too`, and with reduced motion nothing moves.
- [ ] **Step 3:** Run them. Expected: fail.
- [ ] **Step 4: Layout.** One grid with fixed heights for everything except the board. The numbers come from the drawing, which was measured at these sizes:

| | Rows, top to bottom | Tile |
| :--- | :--- | :--- |
| Phone | 44 px top line, 44 px strip, board, 30 px refusal line, keyboard | `min(15vw, (100dvh - 304px) / 6, 62px)` |
| Tablet, from 700 by 600 | 56, 84, board, 36, keyboard | `min((100dvh - 390px) / 6, 62px)` |
| Desktop, from 1000 by 600 | 56, board, 36, keyboard, with a 250 px list on the right | `min((100dvh - 330px) / 6, 62px)` |
| Phone held sideways, below 600 high | 44 top line. Board left. Strip, refusal line and keyboard right | `min((100dvh - 92px) / 6, 62px)` |

  - The strip's place also holds the result and the word. The keyboard's place also holds the others' boards, and the ranking in two columns. On desktop the list stays, and the result and the word take the keyboard's place.
  - The strip keeps the order of joining. The list takes its order from `place`, which the server changes only between rounds.
  - A tick and a cross are drawn as text beside the name, and `Away` and `Left` as words where there is room, or `–` in the phone's strip. The full state is in each entry's label, such as `Maya, 3 of 6 guesses`.
- [ ] **Step 5:** Compare screenshots at the five sizes with the picture. Also check the longest name (12 letters), 3 players, and the browser's text size at 200% on a phone.
- [ ] **Step 6:** Run `bun run check`, then `bun run test:e2e`. Expected: all pass. Commit `Show a group match without covering your board`.

### Task 7: The result, the review and playing again

**Files:** Create `group/GroupResult.tsx`, `group/GroupReview.tsx`, `group/groupGames.ts` with a test, `tests/e2e/group-result.spec.ts`. Modify `DuelReview.tsx` (export `Accuracy` and `Guesses`), `GroupMatch.tsx`.

**Interfaces:**
- Consumes: `Ranking`, `useReviews`, `matchAccuracy`, `api.playAgain`.
- Produces: `groupGames(view: GroupView): ReviewableGame[]`, this player's guesses in each round that ended.
- Produces: `GroupResult({ group, reviews, celebrate, onPlayAgain, onHome })`.

- [ ] **Step 1: Failing browser tests:**
  - `the result shows the final ranking`: `You won`, or `You came 3rd`, or `You tied for 1st`, and `Everyone else left` when that ended it. The swordfish celebrates only a win.
  - `the review rates your own guesses in every round`, with one Accuracy %.
  - `Play again brings friends back together`: the first becomes host of a new room, the second joins it, and a third who goes home isn't moved.
  - `a reload returns to the result`.
  - `the result fits 320x568, 844x390 and 1280x800` with ten players.
- [ ] **Step 2:** Run them. Expected: fail.
- [ ] **Step 3: Implement.** Run `bun run check`, then `bun run test:e2e`. Expected: all pass. Commit `Rank a group and play again`.

---

## Part C: trying it and releasing it

### Task 8: Try it on `wordfish-dev`

**Files:** Create `tests/live/group.live.ts`, `tests/live/load.ts`. Modify `tests/live/guests.ts`, `match.live.ts`, `access.live.ts`, `duel.spec.ts`.

- [ ] **Step 1, ask the owner:** run the migration on `wordfish-dev`. Compare `supabase/fingerprint.sql` with the repo. Expected: the same. Run the security advisor. Expected: nothing about the new functions.
- [ ] **Step 2: Live tests** with 4 guests:
  - `joining at the moment of Start is in or refused, never half`: 10 times with `Promise.all`. A guest who got in is in `players` for everyone, and the points for first match the number of players.
  - `two who solve at the same moment get different points`, 5 times.
  - `a guess reaches the others through the live channel`, with its colors.
  - `a removed player's requests are refused`.
- [ ] **Step 3:** Add the new functions to those that visitors are refused. Run `bun run test:live`. Expected: all pass. Supabase allows 30 new guests an hour from one address, so plan the runs.
- [ ] **Step 4:** Run the live tests of the commit that is on `main` against the migrated project. Expected: they pass, so open old apps keep working.
- [ ] **Step 5: Load test.** `bun tests/live/load.ts <rooms>` fills rooms of 10, plays 5 rounds with a guess every 8 to 15 seconds per player, and reports guesses, messages received and missed, disconnects, and the slowest and typical answer. It saves its guests outside the repo and uses them again. Run it with 1 room, then 3. Two guests race for the last seat of each room, and exactly one gets in. Expected with 1 room: no disconnects, no player whose final ranking differs, and typical answers under 500 ms. Give the owner the numbers for 3 as they are.
- [ ] **Step 6:** Commit `Test group rooms on the real server`.

**If one room of 10 fails the load test,** stop and bring the numbers to the owner. The setting `max_players` can be lowered without other changes.

### Task 9: Documents and release

- [ ] **Step 1:** Update both designs and the README: step 1 is built, the measured limits replace the estimates, and the duel design's list of functions points to the group design. Commit `Describe group rooms`.
- [ ] **Step 2:** Final review of the whole branch, then `bun run check` and `bun run test:e2e`. Expected: all pass.
- [ ] **Step 3, owner:** play one match on `wordfish-dev` with at least 3 devices, using `bun run dev --host`. Lock one phone during a round.
- [ ] **Step 4, ask the owner:** run the migration on `wordfish-prod` and compare fingerprints. The live app keeps working during this step.
- [ ] **Step 5, ask the owner:** merge into `main` and push. Check that the live site shows **Create a room**.
- [ ] **Step 6, owner:** play with friends on the live site before step 2 is planned.

**If something goes wrong after the release:** put the former app back. It keeps working with the new rules, as Task 8 step 4 has shown.
