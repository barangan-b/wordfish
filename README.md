# Wordfish

A five-letter word game that reviews every guess you make.

You get six guesses to find the secret word. Afterwards, Wordfish goes through the game move by move, the way chess sites review a chess game. Each guess gets a badge, from Brilliant and Great down to Mistake and Blunder, and the game gets an Accuracy %.

- **Normal and Hard modes.** Hard makes you use every clue you find. Your first guess locks the mode.
- **Fair ratings.** A guess is judged by what it ruled out, not only by how close it was to the computer's favorite.
- **Live duels.** Two players race on the same words, and the first to 5 points wins. Play a random stranger, or make a room and share its code. They need internet.
- **Rooms for up to 10.** With three or more in a room, everyone plays the same 5 words, and faster solves score more.
- **Works offline.** It installs like an app, and an unfinished game is still there when you come back.
- **Private.** Solo games stay on your device. There is no account and no tracking. A duel stores a random guest ID, the name you type, and your guesses. Matches are deleted after 7 days, and guests who don't come back after 30.
- **Made for everyone.** It can be played with only a keyboard, works with screen readers, and has a high contrast theme.

## Run it on your computer

You need [Bun](https://bun.sh) and [Node.js](https://nodejs.org).

```sh
bun install
bun run dev
```

To play a duel against yourself, open the address in two tabs. Each tab is its own player. In the built app, all tabs of a browser are the same player, so use a private window or a second browser for the other one.

Duels run on [Supabase](https://supabase.com). To work on them without internet, start this instead. It runs its own duel server, and forgets all matches when it stops.

```sh
bun run dev:duels
```

To play against a phone on the same Wi-Fi, add `--host` to either command and open the network address it prints on the phone. Installing the app and playing offline don't work that way, because browsers only allow them over `https`.

| Command | What it does |
| :--- | :--- |
| `bun run check` | Type check, lint and unit tests |
| `bun run test:quick` | The browser tests that catch a broken game, tagged `@core`. Needs Google Chrome |
| `bun run test:e2e` | All browser tests, for before a release. Needs Google Chrome |
| `bun run test:live` | Plays real matches on `wordfish-dev`. Takes several minutes and makes 6 guests. Supabase allows 30 new ones an hour |
| `bun tests/live/load.ts 1` | Plays one full room of 10 on `wordfish-dev`, and says how the server kept up. Give a higher number for more rooms. Its first run makes 10 guests for each room and one more, and later runs use them again |
| `bun run build` | Builds the app into `dist/` |
| `bun run build:data` | Rebuilds the word lists and opener scores |

Use `bun run test`, not `bun test`, which starts a different test runner.

## How it is built

React, TypeScript, Vite and Tailwind CSS, with Dexie for saved games. The review engine in `src/engine/` is plain TypeScript and runs in a background worker, so it never slows the game down.

The rules of a duel are Postgres functions in `supabase/schemas/duels.sql`, and that server is the only judge. The unit tests and `dev:duels` run them in [PGlite](https://pglite.dev), a small Postgres on your computer. A normal build contains none of it.

### The duel server

There are two Supabase projects, both named in `src/duel/project.ts`. The keys there are meant to be public.

| Project | Used by |
| :--- | :--- |
| `wordfish-dev` | `bun run dev`, every build on your computer, `bun run test:live`, and Vercel previews |
| `wordfish-prod` | Only the live site, where Vercel sets `VITE_VERCEL_ENV` to `production`. That needs **Automatically expose System Environment Variables** in the Vercel project's settings |

- **"Duels aren't working right now"** for everyone usually means that Supabase paused the project, which it does after about a week with little use. Open the project in the Supabase dashboard and choose **Resume**. Nothing is lost.
- **To set up another project,** turn on anonymous sign-ins, and turn off **Allow public access** under Realtime, Settings. Under Authentication, Attack Protection, turn on **Enable Captcha protection** with Cloudflare Turnstile and its secret key. The site key goes into `src/duel/project.ts`. Then run the files in `supabase/migrations/`, `supabase/setup/words.sql` and `supabase/setup/jobs.sql` in the SQL Editor, in that order. Never run `supabase/local/stand-ins.sql` there.
- **New guests pass a CAPTCHA.** `wordfish-dev` uses [Cloudflare's keys for testing](https://developers.cloudflare.com/turnstile/troubleshooting/testing/), which let everyone in. The secret key of `wordfish-prod` is only in its Supabase dashboard. Never put it in this repo.
- **To change the rules,** edit `supabase/schemas/duels.sql` and add a new file to `supabase/migrations/` that makes the same change. Run it on `wordfish-dev` first, and on `wordfish-prod` before the app that needs it goes live. A test checks that they add up to the same. `supabase/fingerprint.sql` shows whether a project matches.
- **After changing the word lists,** update the commit, version and checksums in `words.sql`, and run it again on both projects.

The rules and the reasons behind them are in the [main specification](wordfish_agent_handoff_specification.md). The designs are in [docs/superpowers/specs](docs/superpowers/specs).

## Word lists

The words come from ENABLE and SCOWL. Credits and terms are in [SOURCES.md](src/data/SOURCES.md).
