# Wordfish

A five-letter word game that reviews every guess you make.

You get six guesses to find the secret word. Afterwards, Wordfish goes through the game move by move, the way chess sites review a chess game. Each guess gets a badge, from Brilliant and Great down to Mistake and Blunder, and the game gets an Accuracy %.

- **Normal and Hard modes.** Hard makes you use every clue you find. Your first guess locks the mode.
- **Fair ratings.** A guess is judged by what it ruled out, not only by how close it was to the computer's favorite.
- **Live duels.** Two players race on the same words, and the first to 5 points wins. So far they only run on your own computer or Wi-Fi, in private rooms joined with a code.
- **Works offline.** It installs like an app, and an unfinished game is still there when you come back.
- **Private.** Solo games stay on your device. There is no account and no tracking.
- **Made for everyone.** It can be played with only a keyboard, works with screen readers, and has a high contrast theme.

## Run it on your computer

You need [Bun](https://bun.sh) and [Node.js](https://nodejs.org).

```sh
bun install
bun run dev
```

To play a duel, start this instead and open the address in two tabs. Each tab is its own player.

```sh
bun run dev:duels
```

To play against a phone on the same Wi-Fi, run `bun run dev:duels --host` and open the network address it prints on the phone. Installing the app and playing offline don't work that way, because browsers only allow them over `https`. Matches are gone once the server stops.

| Command | What it does |
| :--- | :--- |
| `bun run check` | Type check, lint and unit tests |
| `bun run test:e2e` | Browser tests. Needs Google Chrome |
| `bun run build` | Builds the app into `dist/` |
| `bun run build:data` | Rebuilds the word lists and opener scores |

Use `bun run test`, not `bun test`, which starts a different test runner.

## How it is built

React, TypeScript, Vite and Tailwind CSS, with Dexie for saved games. The review engine in `src/engine/` is plain TypeScript and runs in a background worker, so it never slows the game down.

The rules of a duel are Postgres functions in `supabase/schemas/duels.sql`, and that server is the only judge. On your computer they run in [PGlite](https://pglite.dev), a small Postgres inside Vite. A normal build contains none of it.

The rules and the reasons behind them are in the [main specification](wordfish_agent_handoff_specification.md). The designs are in [docs/superpowers/specs](docs/superpowers/specs).

## Word lists

The words come from ENABLE and SCOWL. Credits and terms are in [SOURCES.md](src/data/SOURCES.md).
