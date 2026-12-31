# Live Duels Design

**Status:** approved by the owner on 2026-12-30. Private rooms and public matches are built. They run on Supabase, and on a local server for development. Rooms for up to ten are in [Group Rooms](2026-12-31-group-rooms-design.md), which adds functions to those below and changes how a private duel starts.

Items marked **(proposed)** were the builder's suggestions. The owner approved them with the rest of the design.

## Goal

Two people race on the same words, live, on their own devices. The first to win 5 rounds wins the match, and both can review how they played afterwards.

**Decided by the owner**

- Live only. No challenge links played at separate times.
- Public matches, and private rooms joined with a code.
- Rounds: both players get the same word at once, and the first to solve it takes the point. Running out of guesses gives the point to the other player. First to 5 points wins.

**Not in this version:** accounts with email, rankings, leaderboards, chat, spectators, more than two players, bots.

**It would be a failure if** a player could see the secret word or the other player's letters early, if the two screens ever disagreed about who won, or if duels made solo play slower or need internet.

## Playing a duel

### Starting **(proposed)**

Wordfish opens on a small home screen, because there is now more than one way to play. An unfinished solo game changes "Play solo" to "Continue solo".

```text
            Wordfish                 Duel
                                     Name    [ Alex       ]
        [ Play solo ]                Mode    [Normal| Hard ]
        [   Duel    ]
                                     [ Find a match ]
          Settings                   [ Create a private room ]
                                     Code [ _ _ _ _ _ ] [ Join ]
```

- No sign-up. A player picks a name of 2 to 12 letters or numbers, and the device remembers it.
- **Private room:** the creator picks Normal or Hard and gets a 5-character code, with buttons to copy or share it. The code leaves out lookalikes such as 0 and O. It works for one other player and expires after 10 minutes. If the friend joins while the creator is in another app, such as the chat they sent the code from, round 1 waits until the creator is back.
- **Ready check:** once both are in the room, each types READY and presses Enter. Each letter gets its color as it is typed, in the chosen tile colors, and each player sees whether the other is ready, getting ready or away. The countdown starts when both are ready and both apps are open. A rematch has the same check.
- **Public match:** pairs a player with whoever has waited longest in the same mode. While waiting, the screen says so and offers Cancel and Play solo. After 30 seconds it suggests a private room. An app in the background isn't matched, and searches again when it is back.
- **Strangers have 20 seconds to type READY.** A ready player whose opponent isn't goes back to searching. Private rooms have no limit.
- **Strangers never see typed names.** Public matches show a made-up name such as "Swift Otter", so nobody has to moderate names.

### A round

Both layouts are symmetrical, as the owner chose.

On a phone:

```text
  You            2:41           Maya
  ● ● ● ○ ○     Round 6    ○ ○ ○ ● ●
  2 of 6 guesses      3 of 6 guesses

        [ your board, full size ]

      [ Hold to see Maya's board ]
              [ keyboard ]
```

On a wide screen:

```text
  You            2:41           Maya
  ● ● ● ○ ○     Round 6    ○ ○ ○ ● ●
  2 of 6 guesses      3 of 6 guesses

  [ your board ]      [ Maya's board ]
  [            ]      [ colors only  ]

              [ keyboard ]
```

- **Score:** five dots under each name, one filled for each point, filling from the outer edge inward. They are white, so they never look like green or yellow tiles.
- **Guess count:** always visible for both players. On a phone it is the only sign that the opponent has guessed while their board is hidden.
- **Hold button (phone):** holding it swaps the big board for the opponent's, in colors without letters. Letting go brings yours back. While it is held, the button says whose board is showing.
- **Tap instead of hold (proposed):** a quick tap also swaps the board, because holding is hard for some people. Tapping again or typing a letter brings yours back. The button works the same way from a keyboard and for screen readers.
- **Safe swapping:** a half-typed guess is kept. If the hold is interrupted, such as by a call or a new round, your own board comes back.
- **Wide screen:** both boards are the same size and always visible, so there is no hold button. A real keyboard works as it does in solo play. A window too narrow for two boards uses the phone layout.
- **Refused guesses:** the reason, such as "Not in the word list", briefly takes the hold button's place on a phone, so the layout never jumps. On a wide screen it shows above the keyboard.
- **Round over:** the keyboard gives way to who won and the word. The opponent's board now shows letters, in place on a wide screen and through the hold button on a phone.
- In the high contrast theme, both boards use that theme's colors and corner marks.
- The phone layout must fit a 320 by 568 screen without scrolling, and work on a phone held sideways.

1. A 3-2-1 countdown, then both boards open at the same moment.
2. Each player has six guesses. Hard mode rules apply to both players in a Hard match.
3. Each player sees the other's rows as **colors without letters**, in the chosen tile colors, with a text version for screen readers such as "Maya, guess 2: 1 right spot, 2 wrong spot".
4. The first correct guess to reach the server wins the point and ends the round for both.
5. A player who uses all six guesses without solving loses the round at once, and the other player gets the point. The owner chose this over a wait or a shorter clock, which could rush the player still guessing.
6. If 3 minutes pass while both still have guesses, nobody scores.
7. The word and both boards, now with letters, show for 5 seconds. Then the next round starts.

A word never repeats within a match.

### Ending

- First to 5 points wins.
- After 15 rounds without a winner, the higher score wins, and equal scores are a draw **(proposed)**. This only matters if many rounds run out of time.
- The result screen offers **See review**, **Rematch** and **Home**. When both players choose a rematch, it opens with the ready check.

### Review

- Pick a round to see your guesses rated exactly as in solo play. Switch to the other player's guesses for the same round.
- Both players' Accuracy % for the whole match appears at the top. It never affects who wins.
- Ratings are worked out on the device by the existing engine, after each round ends.
- The review is available until the player leaves the result screen. Match history comes later **(proposed)**.

### Losing connection or leaving **(proposed)**

- The round keeps going, and the other player sees "Maya lost connection".
- Coming back within 60 seconds, even by reopening the app, returns the player to the match as it stands. After that, or if the match ended in the meantime, reopening the app within 10 minutes shows the result.
- After 60 seconds the player who stayed wins the match.
- **Leave** asks for confirmation, then gives the other player the win.
- If both are gone, the match ends with no winner.
- With no internet, the Duel button says "Duels need internet". Solo play is unchanged.

## How it works

The server is the only judge. The app sends guesses and draws what it is told.

### Approaches considered

| Approach | Trade-off |
| :--- | :--- |
| **Supabase, with the rules in database functions (recommended)** | One service for guests, rooms and live updates. Each guess is checked in one locked step, so two near-simultaneous solves can't both win. The coloring and Hard mode rules must be written a second time, in SQL |
| Supabase, with the rules in Edge Functions | Reuses the TypeScript coloring code. Adds a second moving part between the player and the database, which still has to do the locking |
| Cloudflare Durable Objects | A natural fit for live rooms. Sign-in, history and leaderboards would each need another solution later |

The repeated rules are small. Tests compare them with `src/engine/feedback.ts` and `src/engine/hardMode.ts` on every feedback pattern and thousands of random word pairs.

### Server data

| Table | Holds | Who can read it directly |
| :--- | :--- | :--- |
| `answers`, `allowed_words` | Copies of the app's word lists and their version | Nobody |
| `matches` | Mode, code, players, names, score, status, round number | Nobody |
| `rounds` | The secret word, start time, deadline, winner | Nobody |
| `guesses` | Player, round, word, colors, time received | Nobody |

The tables sit in a private schema that the app cannot reach, with row level security on as a second lock. The app can only call the functions below. Each one works out who is calling from their sign-in, never from what the app says, and the match functions refuse anyone who isn't in that match. Only signed-in guests may run them, because Postgres lets everyone run new functions unless told otherwise.

| Function | Does |
| :--- | :--- |
| `create_room(name, mode)` | Makes a private room and returns its code |
| `join_room(code, name)` | Joins it, if it is open |
| `find_match(mode)` | Joins the longest-waiting player, or waits. The app asks again every 10 seconds, and `leave_match` ends the search |
| `get_match(id)` | The match as this player may see it: their own letters, the other player's colors, and words from finished rounds only |
| `submit_guess(id, round, turn, word)` | Locks the match, checks the word, mode, turn and clock, stores the colors, and ends the round if needed |
| `ready(id, word)` | Notes that the player typed READY. Round 1 starts once both have, and both apps have just answered |
| `heartbeat(id)` | Shows the player is still there, every 10 seconds. It also ends a round whose time is up. Only the server's clock counts |
| `leave_match(id)` / `rematch(id)` | As named. Going home, or into another duel, takes a player out of the running for a rematch |
| `current_match()` | Finds the match to return to after the app was closed |

- A guess sent before the round starts is refused, so opening the board early gains nothing.
- A refused guess (not a word, or breaks Hard mode) doesn't use a turn, as in solo play.
- Sending the same guess twice after a bad connection counts once.
- A scheduled job ends matches both players have abandoned and does the clean-up below.

### Live updates

- Each match has a private channel that only its two players may join. They can listen but not send, so nobody can fake a score. Public channels are switched off for the whole project.
- After each change, the database sends a small message holding only a rising version number, so a message can never leak anything.
- When a newer version arrives, or the connection returns, the app calls `get_match` and redraws. A lost message can delay a screen, but never leaves it wrong.
- Start times come from the server, and each app corrects for its own clock.

### In the app

- `src/duel/` holds the connection, a reducer for match state, and the screens. It reuses the board, keyboard, review cards and hard mode rules.
- The Supabase code loads only when Duel is opened, so solo play stays as light and as offline as today.
- An old app version can't join. It says "Update Wordfish to play duels". The server compares word list versions for this.

## Safety and privacy

- Guests get an anonymous Supabase account. The server stores that ID, the chosen name and the guesses. No email.
- Matches are deleted after 7 days, and guest accounts unused for 30 days are deleted too.
- One active match or search per player.
- A CAPTCHA protects guest sign-in before public matches open, as Supabase recommends.
- Only the publishable key ships in the app. The secret key never enters the project folder.
- **Known limit:** nothing stops a player from using a word solver on another device. That is one reason there are no rankings yet.
- **Known limit:** the player with the slower connection is at a small disadvantage, because the first guess to reach the server wins.

## Free plan limits

- 200 players connected at once, or about 100 matches.
- The project pauses after about a week with little activity. The Duel screen must then say "Duels are unavailable right now" instead of loading forever.

## Testing

- **Rules:** run the real database functions in an embedded Postgres inside Vitest. This computer has no Docker, which Supabase's own local setup needs. Sign-in and live messages are stand-ins there, so `bun run test:live` covers the real ones on the Supabase project. Cover both players solving at nearly the same time, wrong turn, late guess, running out of guesses, 15 rounds, and leaving.
- **Access:** a guest outside the match, and someone not signed in, are refused by every function, table and channel.
- **Secrets:** check every function's output and every message during a round for the secret word and the other player's letters.
- **Whole matches:** Playwright drives two browsers against the local server: private matches, reload mid-round, lost connection, rematch, holding and tapping to see the other board, a small phone and keyboard-only play. One whole match and a rematch are played on Supabase too.
- **Same-moment solves:** repeated on Supabase, because the embedded Postgres handles one request at a time.

## Build order

The build plan for private rooms is [2026-12-30-private-duel-rooms.md](../plans/2026-12-30-private-duel-rooms.md). It runs entirely on this computer. Connecting Supabase was done from [2026-12-31-supabase-duels.md](../plans/2026-12-31-supabase-duels.md).

1. **Finish solo first:** commit it, check the secret word list, put it online, and try it on a real phone.
2. **Private rooms:** home screen, code, rounds, reconnecting, result and review. Play it with a friend before going on.
3. **Public matches:** waiting line, made-up names and CAPTCHA.

## What the owner needs to do

- Create the free Supabase account.
- Use two projects: `wordfish-dev` for developing and tests, and `wordfish-prod` for real players, so tests never touch their matches. Only the live site uses `wordfish-prod`. The free plan allows two active projects.
- Turn off **Allow public access** under Realtime, Settings, in both.
