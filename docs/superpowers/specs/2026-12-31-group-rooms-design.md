# Group Rooms Design

**Status:** approved by the owner on 2026-12-31. Step 1, rooms with a code, is built and tested on `wordfish-dev`. It isn't released yet. Step 2, open rooms, isn't built.

Builds on [Live Duels](2026-12-30-duels-design.md). Whatever this document doesn't mention stays as it is there. Items marked **(proposed)** were the builder's suggestions. The owner approved them with the rest of the design.

## Goal

Let 2 to 10 people play the same words in one room, with friends or with strangers. The owner was challenged to make rooms for up to 50, and chose 10 because it fits the free Supabase plan and small screens.

**Decided by the owner**

- At most 10 players in a room.
- A private room can be opened to the public.
- **Find a match** stays 1 against 1 and random. Open rooms are a separate choice.
- The layout must be clean and not bloated, and nothing may block a player's view of their own guesses.

**Agreed in the plan before this document**

- The host presses **Start**, and can remove players.
- With 3 or more players: 5 rounds, everyone keeps playing, faster solves score more, and the highest total wins.
- With 2 players, the duel has today's rules.
- Strangers never see typed names.
- If someone leaves, the match goes on.

**Not in this version:** more than 10 players, chat, spectators, joining after the start, teams, rankings across matches, reviewing the other players' guesses.

**It would be a failure if** anything covered or moved a player's own board, if the secret word leaked while someone was still guessing, if one absent player could hold up nine others, or if today's duels changed.

## Screens

![The layout on every screen](2026-12-31-group-rooms-layout.png)

The picture shows the arrangement, sizes and wording, with the app's own colors and font. The water background and existing button styles stay.

### Rules for the match screen

1. **Your board comes first.** It is the largest thing on every screen. No popup, sheet or list may cover it during a match. The two exceptions exist today: the short 3-2-1 countdown on the empty board, and the question after you press Leave.
2. **Your board never moves.** Everything around it has a fixed height, whatever it is showing.
3. **Each thing is shown once.** There is no separate ranking, player count and set of boards side by side.
4. **Other players stay small while you guess.** They get more room only once you no longer need the keyboard.

### What each screen shows

| | While you guess | Once you have finished | Between rounds |
| :--- | :--- | :--- | :--- |
| **Phone** | A thin strip above your board: two letters of each name, and a six-step bar for guesses used | Your result replaces the strip. The others' boards replace the keyboard | The word replaces the strip. The ranking replaces the keyboard |
| **Tablet** | The same strip, with tiny color boards and names instead of bars | As on a phone | As on a phone |
| **Desktop** | One list beside your board: place, name, points and a tiny color board | Your result replaces the keyboard. The list stays | The word replaces the keyboard. The list re-sorts and shows the points won |

- The top line holds the round, the time and **Leave**. It has nothing else.
- A tick marks a player who solved the word, and a cross one who ran out of guesses, so color is never the only sign. A player who lost connection is shown in the quieter text color and marked "Away".
- There is no hold button in a group. The strip can't be pressed.
- The order in the strip is the order of joining, and never changes. The desktop list re-sorts only between rounds.
- A refused guess, such as "Not in the word list", appears in a line reserved for it between the board and the keyboard.
- Two players with the same two letters get the first and last letter of their names instead **(proposed)**.

**Sizes (proposed):** desktop from 1000 px wide and 600 px high, tablet from 700 px wide and 600 px high, and phone below that. A phone held sideways has the board on the left and everything else on the right. On a 320 by 568 screen the tiles are 44 px, larger than the 37 px of today's duel, and nothing scrolls.

### Duel page

```text
  Duel
  [ Alex        ]  [ Normal | Hard ]

  Play with anyone
  [ Find a match, 1 against 1 ]
  [ Open rooms, up to 10      ]

  Play with friends
  [ Create a room             ]
  [ Room code       ] [ Join  ]
```

An invite link still opens the shorter page with only a name and the code.

### Room

- Shows the code with **Share** or **Copy**, the **Let anyone join** switch, the players, and **Start**. Players other than the host see "Waiting for the host to start" in place of **Start**, and no switch or remove buttons.
- Until a player is ready, the bottom of the screen has a row for READY and the keyboard, with live colors as in the 1v1 check. Sideways on a phone, and on tablets and computers, it sits to the right of the list.
- **Start** appears for a host who is ready, once another player is ready and here. Until then its place says "Waiting for players" or who isn't ready yet.
- With 10 players it fits a 320 by 568 screen. If larger text needs more room, the player list scrolls and **Start** stays in view, and so do READY and the keyboard.
- The list has one player per line, with "Ready" or "Away" and the remove button each in their own column. For the host, a small button beside the code makes a new one.
- Removing a player asks "Remove Leo?" first **(proposed)**.

### Open rooms

- Lists rooms that are open, not full, not started, and whose host is here. Each shows the host's made-up name, the mode, the number of players and **Join**.
- Shows both modes, with the rooms closest to full first, so rooms fill up quickly **(proposed)**. At most 20.
- Refreshes every 5 seconds while the page is visible.
- An empty list says "No open rooms right now" and offers **Find a match** and **Create a room**.
- If the room filled up or started a moment before, the page says so and refreshes the list.

### Result

- The final ranking, with your own row marked, then **See review**, **Play again** and **Home**.
- The review shows your own guesses, rated as in solo play, and your Accuracy %.

## Rules

### The room

- A new room is private. Only the host can turn **Let anyone join** on or off. Turning it off keeps the strangers who are already in.
- The code always works, whether the switch is on or off, until the room is full or has started.
- Strangers don't see the code. With it they could come back as a friend and read typed names.
- **The code lasts 10 minutes, counted from the last player who joined (proposed).** After that, or whenever they like, the host can get a new code, and the old one stops working. Nobody is removed, and an open room stays in the list.
- **Someone away for 2 minutes loses their seat (proposed),** so the host can go to a chat app to send the code. A host who is alone keeps theirs until the code runs out, and has 2 minutes again from the moment someone joins.
- If the host leaves or loses their seat, the player who has been in the room longest becomes host.
- A removed player can't come back to the same room.
- One room, search or match per player, as today.

### Names

- Friends who joined with the code see each other's typed names. Two players with the same name become "Alex" and "Alex 2" **(proposed)**.
- Everyone gets a made-up name for strangers. Strangers see only made-up names, and are seen only by theirs.
- While the switch is on, a friend's own screen says what strangers see: "Strangers see you as Swift Otter".

### Starting

- **Everyone types READY in the room**, the host too. The list shows who is ready. A new room, also after Play again, needs a new READY.
- **The host presses Start** after typing READY, once at least one other player is ready and here. The host sees who isn't ready yet and can start without them, because one missing person would block the rest. They are still in the match.
- **3 or more players:** Start begins the 3-2-1 countdown for everyone.
- **Exactly 2 players:** Start begins the countdown of today's duel, with today's screens: first to 5 points. There is no second READY check. A stranger and the host still see each other's made-up names.
- Players who are away at the start still count, and can come back during the match.
- The number of players is fixed at the start. Nobody can join after it.

### A round

1. Everyone gets the same word at the same moment, six guesses and 3 minutes, which the owner kept for casual players. Hard mode applies to everyone in a Hard room.
2. Solving the word doesn't end the round for the others. The first to solve it starts the **last call**: the clock drops to 15 seconds for everyone, unless less was left. The others see who solved it below their board. The owner chose this after a first match, in which they solved the word in 16 seconds and then waited 101 seconds. Ending the round at once would give no points to anyone else, so most of a full room would share the last place.
3. The round ends when everyone who is here has solved it or run out of guesses, or when the time is up. It doesn't wait for a player who is away.
4. A player who runs out of guesses doesn't see the word until the round ends, because they could tell someone in the same room.
5. The word and the ranking show for 8 seconds instead of 5, because there is more to read **(proposed)**. Then the next countdown starts.

### Points

The owner asked for points from the colors after a first match, so that a round gives something without solving the word. Since 2027-01-02, solving in fewer guesses gives more, because players asked for it. Before that, only the order of solving counted.

| In a round | Points |
| --- | --- |
| Solving the word in 1, 2, 3, 4, 5 or 6 guesses | 120, 100, 80, 65, 50 or 35 |
| Being the first to solve it | 10 more |
| Without solving it, each letter found in the right spot | 5 |
| Without solving it, each letter found only in the wrong spot | 2 |

- Every letter of the word counts once, at its best. Repeating a green gives nothing.
- Fewer guesses always beat more guesses, even with the 10 for being first. Without solving, 25 is the most, which is less than solving in six.
- The server's order decides who was first, as today. Being first still starts the last call.
- The points are the same in a room of any size, and when someone leaves.
- Points for solving show at once. Points for letters show when the round ends, because before that they could tell which letters someone has.
- **Equal totals:** more words solved wins, then less total time on the solved words. If those are equal too, the place is shared.

### Leaving and losing connection

- **Leave** asks for confirmation and is final. The player drops to the bottom of the ranking as "Left", and can't win.
- A player who loses connection keeps their seat and points for the whole match, and can come back at any time. Rounds they miss give 0.
- **The match ends early when only one player is left (proposed),** counting those gone for more than 60 seconds as absent. That player wins, as in a duel.
- If everyone is gone, the match ends without a winner.

### Playing again **(proposed)**

- **Play again** takes you to a new room. The first to press it opens the room, and others from the match join by pressing it too. **The host stays host:** a friend who was faster only looks after the room until the host presses it, and keeps it if the host goes home. Someone who presses it after the others have started, or when their room is full, gets a new room that says so. Nobody is moved without asking.
- The new room is private, with a new code. Strangers from the match can still come along with **Play again**, and stay strangers there.

### Reading aloud

- The strip and the lists are real lists. Each entry reads as "Maya, 3 of 6 guesses", "Maya, solved" or "Maya, away".
- Only a finish is announced, such as "Maya solved it. 3 of 9 have finished." Announcing every guess of nine players would drown out the player's own.
- Between rounds the word, your place and your points are announced.

## How it works

### Approaches considered

| Approach | Trade-off |
| :--- | :--- |
| **Extend today's duel tables with a kind of match: duel or group (chosen by the builder)** | Sign-in, one match per player, coloring, Hard mode, reconnecting, private channels and clean-up are reused. The functions that assume two seats need care |
| Separate tables and functions for groups | Today's duels can't break. Everything above would exist twice, and "one match per player" would have to look in both places |
| Another service, such as Cloudflare Durable Objects | Higher limits. The duel server would be rewritten for players the app doesn't have yet |

### Server

- `matches` gets a kind, a host, whether anyone may join, and when the code expires. The existing `is_public` keeps its meaning, a 1 against 1 match between strangers.
- `players` allows seats 1 to 10, and holds the typed name, the made-up name, how the player joined, and whether they were removed. `rounds` keeps one winner for duels. A group's points come from the order of the solving guesses.
- The rules for points, rounds, and leaving are chosen by kind. Every rule that uses "the other seat" stays, and runs only for a duel.
- A room of 2 becomes a duel at Start. Its two players are given seats 1 and 2, whatever seats they had.
- The number of players allowed, the group's rounds and its reveal time are settings, so they can be changed without new rules.
- Joining, removing, starting and leaving all lock the room first, so an eleventh player can't slip in and Start can't miss someone.

| New function | Does |
| :--- | :--- |
| `create_group(name, mode)` | Makes a private room |
| `join_group(code, name)` | Joins with a code |
| `open_groups()` | The open rooms list. Holds no codes and no typed names |
| `join_open_group(id)` | Joins from the list under a made-up name. Refused if the switch has been turned off |
| `set_open(id, open)`, `remove_player(id, seat, name)`, `new_code(id)`, `start(id)` | For the host only. The server checks |
| `play_again(id)` | Opens the next room, or joins it if it exists |

Guessing, heartbeats, leaving, opening a match and finding the current one use today's functions.

### Live updates

Today every guess makes both apps fetch the whole match. With 10 players that would be 10 fetches for each guess.

- In a group, the message about a guess carries what the others may see anyway: the seat, the turn, the colors, and whether that player has finished. The apps draw it without asking the server.
- It never holds a word or a letter. The channel stays closed to anyone outside the match.
- Messages keep their rising version number. An app that finds a gap fetches the match, so a lost message can delay a screen but never leave it wrong.
- The end of a round and changes in the room still send only a version, and each app fetches its own view, because names and words differ by player.
- Heartbeat replies leave out rounds that ended earlier, which the app already has. Opening the match again returns them all.

### Old app versions

An open tab can run the old app for a while after the release.

- Today's functions keep working for it, and never return a group.
- The new app creates rooms only with the new functions. An old app that enters such a room's code is told "Update Wordfish to play duels". Newer apps say how: "To update Wordfish, close it everywhere and open it again".
- The new app can still join a room made by an old one.

## Free plan limits

The first table is worked out from Supabase's published limits. The second is what the load test measured on `wordfish-dev` on 2026-12-31, with a guess from every player each 8 to 15 seconds.

| | For a full room of 10 |
| :--- | :--- |
| Live messages | About 250 guesses a match, each counted 11 times: about 2,800 a match, or 700 matches a month out of 2 million messages |
| At the same time | About 5 messages a second on average, so roughly 15 full rooms out of 100 a second. Several players guessing in the same second use more, and at the limit Supabase disconnects apps for a moment. They reconnect and catch up |
| Connections | 200 in total, or 20 full rooms with nobody else playing |
| New guests | 30 an hour from one internet connection, so three full rooms on one Wi-Fi |

| Measured | 1 full room | 3 full rooms at once |
| :--- | :--- | :--- |
| Guesses | 202 | 583 |
| Live messages that arrived | 2,030 of 2,030 | 5,909 of 5,940 |
| Lost connections | 0 | 1, back by itself |
| Requests without an answer | 0 | 1 |
| Typical answer | 280 ms | 272 ms |
| 95% of answers within | 453 ms | 355 ms |
| Slowest answer | 2.4 seconds | 2.3 seconds |
| Players with a wrong final ranking | 0 | 0 |

Three rooms weren't slower than one, so the real limit is higher. It wasn't looked for, because one computer can't stand in for more phones than that.

The open rooms list uses ordinary requests, not live messages.

## Safety

- Opening the list needs a guest account, so it has the same CAPTCHA as **Find a match**.
- Nobody types anything a stranger can read: no names, messages or room titles.
- **Known limit:** friends sitting together can tell each other the word. The game can't prevent this.
- **Known limit:** a removed player could come back as a new guest by clearing their browser. Turning off **Let anyone join** keeps out strangers, and a new code keeps out someone who had the old one.

## Testing

- **Rules:** points for every place, equal totals, everyone finishing, time running out, an absent player, leaving, the last player left, the host changing, removal, two joining the last seat at once, joining during Start, and rooms of 2, 3 and 10.
- **Duels:** every existing duel test must pass unchanged, except where the start screen and room have changed.
- **Secrets:** check every reply and message during a round for the word, letters, codes and typed names that player shouldn't see.
- **Screens:** no scrolling at 320 by 568, 390 by 844, 844 by 390, 768 by 1024 and 1280 by 800 with 10 players. A test compares the position of your own board while guessing, after finishing and between rounds, and fails if it moves.
- **Accessibility:** one whole match by keyboard only, the high contrast theme, and reduced motion.
- **Old app:** the released version plays a duel on the changed server.
- **Load:** 10 simulated players on `wordfish-dev`, then several rooms at once, to find the real limit.

## Build order

Each step is useful by itself, and is released only when the owner says so.

1. **Rooms of up to 10 with a code:** room, group match, removing players, ranking, review and playing again. Play it with friends before going on.
2. **Open rooms:** the switch, made-up names, the list and its CAPTCHA.
