# Project Brief: Wordfish

> **Status: Living Document (v1.16)**
> This specification is not final and is meant to evolve as we prototype, test, and refine the gameplay and analysis engine. Agents and contributors should feel free to propose improvements to thresholds, UX, and architecture.
>
> **Changed in v1.16:** private duel rooms are built, on a server that runs on the owner's computer. Supabase and public matches come next.
>
> **Changed in v1.15:** the owner reviewed the secret words and removed 55 rude or awkward ones. The list is now 2,000 words, and the evidence in Section 4 was measured again.
>
> **Changed in v1.14:** duels are live only, in rounds, first to 5 points. The approved design is in `docs/superpowers/specs/2026-12-30-duels-design.md`.
>
> **Changed in v1.13:** cutting the list by 90% or more, down to nine answers or fewer, is Best.
>
> **Changed in v1.12:** moved Hard Mode into Phase 1, with reviews that only compare against words hard mode allows.
>
> **Changed in v1.11:** Great now means cutting ten or more possible answers to one, or solving from there. Great and Brilliant cards say why they were earned.
>
> **Changed in v1.10:** cards use plain words instead of bits and show at most one better guess. Ruling out three or more new letters now earns the same as finding one.
>
> **Changed in v1.9:** Book now covers any good opener, not only the top 50.
>
> **Changed in v1.8:** a guess is now rated by its plan or its result, whichever is kinder, so cutting the list a lot earns a good badge. Safe guesses are rated by what they taught the player.
>
> **Changed in v1.7:** made ratings fairer after the first playtest (safe-move rule, looser Good and Inaccuracy cutoffs).
>
> **Changed in v1.6:** chose the word list sources (ENABLE and SCOWL), added build rules for them, and reran every simulation figure on the new list.
>
> **Changed in v1.5:** moved Accuracy % into Phase 1 and added the best everyday word to the review.
>
> **Changed in v1.4:** rewrote the scoring rules and badge rubric after simulating them on real word lists (Section 4), added offline storage and update rules (Section 5), locked the tech stack (Section 7), added Phase 1 acceptance criteria (Section 8), and listed open decisions (Section 9).

## 1. Vision & Core Concept

**Wordfish** is a web-based, installable (**PWA**) word-guessing game with a rich, gamified post-game analysis screen modeled on **Chess.com's Game Review** (a nod to Stockfish).

Instead of ending abruptly with a static emoji grid, players transition into an interactive review mode complete with:

* Move-by-move classification badges (`!!` Brilliant, `!` Great, `★` Best, `📖` Book, `Good`, `?!` Inaccuracy, `?` Mistake, `??` Blunder).
* An animated Evaluation Bar showing how close the player is to a guaranteed solve on each turn.
* Overall **Accuracy %** (0–100%).
* Audio cues and crisp visual animations for each move classification.
* A shareable Game Review summary card (e.g., *"Wordfish • 94.2% Accuracy • 1 Brilliant • 1 Blunder"*).

These arrive in phases. Section 8 says which belong to which phase.

## 2. Core Technical Constraints

* **No neural networks, no model training, and no heavy backend compute.**
* The analysis engine runs **100% in the browser** using **Information Theory (Shannon Entropy)** plus exact solve-chance rules for the last two guesses.
* Analysis runs in a **Web Worker** as each guess is submitted and must never block typing or animation.
* **Solo play never depends on the network or a login.** Everything a solo game and its review need is on the device after the first visit.
* **Installable:** valid web app manifest, icons (`192x192`, `512x512`, maskable), and a theme color matching the dark UI.

## 3. Functional Requirements

### A. Core Game Loop (Phase 1 MVP)

* Standard 5-letter, 6-guess single-player gameplay with a randomly chosen secret word.
* Reject words not in the dictionary with a clear message, without using up a guess.
* **Dictionary & Datasets:** built by script from two open sources, so the rights are clear and the result is reproducible.

  | Source | Used for | Terms |
  | :--- | :--- | :--- |
  | **ENABLE** (`enable1.txt`) | Accepted guesses | Public domain. Credit the source, and don't restrict others from redistributing the list. |
  | **SCOWL** (npm `wordlist-english` 1.2.1, `english` + `american`) | Secret words, plus extra accepted guesses | Free to use, modify, and sell. Its copyright notice must ship with the app. |

  Build rules (only lowercase `a-z`, exactly 5 letters):
  1. `allowed_guesses.json` (~8,840 words): all of ENABLE, plus SCOWL tiers up to 70, plus `extra_guesses.txt`. **Do not use SCOWL tiers above 70**, which can bring in sources with stricter terms.
  2. `answers.json` (2,000 words after review): SCOWL tiers up to 35 that are also in ENABLE, minus simple plurals and verb forms ending in `-s`, and past tenses ending in `-ed`.
  3. `extra_guesses.txt`: a short hand-written list of well-known openers the sources lack, starting with `SALET`, `SOARE`, and `ROATE`.
  4. `blocked_answers.txt`: words removed from `answers.json` by a person, because they are offensive or awkward (e.g., `LIKER`, `APTER`). They remain valid guesses.

  * **Do not copy word lists from Wordle, or from repos that extracted them from Wordle**, whatever license the repo shows.
  * **Do not use `wordfreq`.** Its author does not license it for use with generative AI.
  * Give the pair a `wordListVersion`. Changing either list changes old reviews.
  * Optional (Phase 2+): use SCOWL's tiers as word-commonness data, so suggestions avoid obscure words.

### B. Post-Game Review UI

* **Phase 1 MVP:** a move-by-move breakdown showing the badge, how far the guess cut the possible answers, what it taught, at most one better guess, and the game's **Accuracy %**.
* **Phase 2+ Polish:**
  * **Step-by-step scrubber:** step forward/backward through Turn 1 to Turn $N$.
  * **Badge Overlay:** the classification badge directly on each row of the board.
  * **Top 3 Recommendations:** interactive preview of alternative moves.
  * **Evaluation Bar:** meter mapping remaining entropy / win certainty (`0 bits` left = 100% solved).
  * **Audio Feedback:** distinct, subtle sounds per badge.
  * **Share Modal:** copyable text/image summary with accuracy and badge counts alongside the grid.

### C. Accessibility (All Phases)

* Fully playable by keyboard and by touch.
* Tile state and badges never rely on color alone. Each has a text label for screen readers.
* Offer a high-contrast / color-blind palette.
* Respect the system's reduced-motion setting.

### D. Planned & Experimental Game Modes (Phase 3+)

* **Tactical Puzzles (Mate-in-1 / Mate-in-2):** start mid-game on a curated board state (e.g., the `_IGHT` trap with 2 guesses left) and find the **Brilliant (`!!`)** or **Great (`!`)** move.
* **Survival / "Guess as Many" (Puzzle Rush style):** solve back-to-back words on a timer or with a limited pool of guesses/hearts. Speed + accuracy builds a streak/rating.
* **Duels (1v1):** live rounds on the same secret word, in public matches or private rooms joined by code. The first to solve a round takes the point, or the other player when someone runs out of guesses, and the first to 5 points wins. Both players can then review the match.
* **Accounts & Leaderboards:** optional sign-in, synced history, and ranked results.

## 4. Analysis Engine Specification

### Definitions

A guess is planned using **only what was known before it**, so these use earlier clues only:

* $S$ = answers from `answers.json` that fit every clue so far, with $N = |S|$.
* $G$ = guesses left, **including this one** ($G = 6$ on turn 1, $G = 1$ on the last guess).
* A guess $g$ **is a possible answer** if $g \in S$.
* A guess $g$ **fits the clues** if it is consistent with every clue so far, whether or not it is in `answers.json`.

### Scoring Math

1. For any guess $g$, simulate the feedback pattern $p \in \{0, \dots, 242\}$ (base-3 encoding of grey/yellow/green) against every answer in $S$.
2. Group answers into buckets by pattern, where $c_p$ is a bucket's size and $B(g)$ is the number of non-empty buckets.
3. Calculate **Shannon Entropy** in bits:

   $$
   H(g) = -\sum_{p} \left(\frac{c_p}{N}\right) \log_2 \left(\frac{c_p}{N}\right)
   $$

4. Compute the move's value $V(g)$. The goal changes as guesses run out, so the first matching row applies:

   | Situation | $V(g)$ | Why |
   | :--- | :--- | :--- |
   | $N = 1$ or $G = 1$ | $1$ if $g \in S$, else $0$ | Only a possible answer can win now. Also avoids dividing by zero. |
   | $G = 2$ | $B(g)/N$, plus $0.01$ if $g \in S$ | $B(g)/N$ is the exact chance of solving within two guesses. Ties go to a possible answer. |
   | $G \ge 3$ | $H(g)$, plus $1/N$ if $g \in S$ | Information gained, plus the chance of winning immediately. |

5. Rank all legal guesses. $V_{\max}$ is the best value, and **move quality** is $q = V(g) / V_{\max}$, from 0 to 1.

### Credit: Plan or Result, Whichever Is Kinder

Players can't see the answer list, so a guess that turned out well shouldn't be marked down for missing a computer's plan. **Credit** $k$ is the highest of:

* **Plan:** move quality $q$.
* **Result:** how much the guess narrowed the list, from $N$ answers to $N'$. The first matching row applies:

  | Situation | Result |
  | :--- | :--- |
  | Solved the word | $1$ |
  | Last guess ($G = 1$), or nothing was ruled out ($N' = N$) | $0$ |
  | One answer left ($N' = 1$) | $1$ |
  | $G = 2$ | $\log_2(N/N') / \log_2 N$ |
  | $G \ge 3$ | $\log_2(N/N') / V_{\max}$, up to $1$. Exactly $1$ if it ruled out 90% of the answers and left nine or fewer. At least $0.75$ if it ruled out 80% of the answers, and at least $0.60$ if it ruled out half. |

* **Fairness minimums:** the fairness cap and safe-move rules below.

A lucky result can raise a rating. An unlucky one never lowers it.

### Move Classification Rubric (Chess.com Taxonomy)

**Check in this order. The first match wins.** Thresholds are starting points for playtesting and live in one config object.

| # | Badge | Label | Criteria |
| :--- | :--- | :--- | :--- |
| 1 | `📖` | **Book Move** | Turn 1 only: $q \ge 0.75$, so any good opener counts. Luck does not. |
| 2 | `!!` | **Brilliant** | $N \ge 4$, $G \ge 2$. The guess **breaks a known clue** (so it cannot win this turn), is a best move, and beats every possible answer by at least $0.5$ bits ($G \ge 3$) or $20$ points of solve chance ($G = 2$). |
| 3 | `!` | **Great Move** | After turn 1, $N \ge 10$ and the guess solved the word, or left one answer with a guess still to use it ($G \ge 2$). |
| 4 | `★` | **Best Move** | $k \ge 0.95$. Solving the word always counts. |
| 5 | `👍` | **Good** | $0.75 \le k < 0.95$ |
| 6 | `?!` | **Inaccuracy** | $0.55 \le k < 0.75$ |
| 7 | `?` | **Mistake** | $0.35 \le k < 0.55$ |
| 8 | `??` | **Blunder** | $k < 0.35$. This includes wasting the last guess and guessing a trap one word at a time. |

**Fairness cap:** after turn 1, if a guess fits every clue but is not in `answers.json`, never rate it worse than **Inaccuracy**, and count its credit as at least $0.60$. The player cannot know which dictionary words are on the hidden answer list. The review should say "valid, but not a likely answer".

**Safe moves:** a guess is safe if, even when it is wrong, there are enough guesses left to try every remaining answer one by one (largest remaining bucket $\le G - 1$). A safe guess costs a turn at most, so its credit has a minimum based on what it taught a player who reads the colors but doesn't know the answer list:

| What the guess taught | Least credit | Least badge |
| :--- | :--- | :--- |
| Found a new green or yellow letter, or ruled out three or more new letters | $0.75$ | Good |
| Ruled out less than that | $0.60$ | Inaccuracy |
| Nothing new | $0.40$ | Mistake |

**No separate penalty for breaking clues.** Reusing a grey letter or ignoring a green one is exactly how elimination words work. If it was a poor choice, $q$ already shows it.

### Hard Mode

* Green letters must stay in their spots, and every yellow or green letter must be used again, as many times as it was found. Grey letters may be reused. The same rules as Wordle.
* A refused word costs no guess, and the message names the missed clue: "2nd letter must be I" or "Guess must contain T".
* Normal or Hard is a game mode, not a setting. It is picked on a new game, and the first guess locks it until that game ends. It is saved with the game, and the next game starts in the mode last picked.
* Reviews rank only the words the player was allowed to play. The best move, the better guess and every rating follow from that, so a trap the rules forced is not a Blunder.

### Better Guess

The review names at most one stronger word, and only when it helps:

* Never after a Book, Brilliant, Great or Best move, and never when only one listed answer was left (the card names that answer instead).
* Prefer the highest-$V(g)$ word **in `answers.json`**, which serves as the list of common words. Use the true best move only if the guess already matched or beat every common word.
* With three or more guesses left, say how many answers it usually leaves, $N / 2^{H(g)}$ rounded. Skip it if that is no fewer than the guess really left.
* It never affects badges or accuracy, which always compare against the true best move.

**Reasons:** a Great card says "Cut 149 answers to 1" or "Solved from 86 answers". A Brilliant card says "Gave up a win now to learn more".

**Plain words only.** Bits, entropy and percentages of the best move stay inside the engine. Cards never show them.

### Evidence Behind These Rules

From simulations on the reviewed lists (2,000 answers, 8,844 guesses). Items marked † were measured before the last 55 words were removed:

* `SOARE` is the top opener, `RAISE` is #3 and the best everyday one, and `CRANE` is #17. The Book cutoff covers 63% of everyday words, including `CANDY`, `AUDIO` and `ADIEU`, but not `HAPPY`, `QUEEN` or `FUZZY`.
* The eight `_IGHT` words cannot be split completely by any single guess, so v1.3's Brilliant rule could never reward escaping that trap. Under the rules above, the best elimination word (`FERNS`) earns `!!`. Guessing an `_IGHT` word earns `??`, except on the last guess, when it is the right move.
* † On turns with 3+ answers left, the best move broke a known clue about 65% of the time. v1.3's "ruled-out word = Mistake" rule would have punished those moves.
* A simulated player who always guesses a possible answer got, after turn 1: Best 58%, Good 23%, Great 9%, Inaccuracy 8%, Mistake 2%. A weaker player who wins about 68% of games got Best 38%, Good 23%, Inaccuracy 17%, Blunder 12%, Great 6%, Mistake 4%. Outside the last two guesses, every Mistake and Blunder came from a guess that ruled out less than half the list. The first playtests found v1.6 and v1.7 too strict. These are bots, not people, so keep tuning from real games.
* † When only one listed answer remained, another dictionary word also fit the clues 48% of the time. This is why the fairness cap exists.
* † On turns with 3+ answers left, the best move was outside `answers.json` about 36% of the time. In those cases the best everyday word was typically 98% as good. For the `_IGHT` trap the best everyday word is `FALSE`, at 83%.
* † With two guesses left, picking by entropy alone missed the best solve chance on about 1 in 7 turns.

### Accuracy %

The average of credit $k$ across the game's guesses, as a percentage with one decimal. Book, Brilliant, Great, and Best moves count as $1$, so a flawless game scores exactly 100%. The fairness cap and the safe-move rule apply here too. A loss uses the same formula, since accuracy measures how well each guess worked, not whether the game was won. In simulation this averaged about 93% for a player who opens with a random everyday word and then always guesses a possible answer. Phase 1 ships the plain average, kept in one function so the curve can change after playtesting.

## 5. Offline & Data Architecture

### What Lives Where

| Part | Location |
| :--- | :--- |
| App shell, fonts, icons, word lists, opener scores | Precached by the service worker |
| Secret word selection and analysis | On the device |
| Games and settings | IndexedDB, through Dexie |
| Accounts, leaderboards, duels (Phase 3) | Supabase |

### Local Database (Dexie)

* `games`: `id` (UUID), `answer`, `guesses`, `status` (`playing` / `won` / `lost`), `startedAt`, `finishedAt`, `wordListVersion`.
* `settings`: player preferences.

Rules:

* **Save after every accepted guess.** Reopening the app resumes the game in progress.
* **Store guesses, not analysis.** Reviews are recomputed, so engine improvements also apply to old games.
* **Calculate stats from `games`** rather than storing totals.
* All database access goes through `src/storage/`, so components never call Dexie directly.
* If storage is unavailable (e.g., some private browsing modes), the game still plays and tells the player that progress won't be saved.

### Service Worker & Updates

* The default precache covers only `js`, `css`, and `html`. Explicitly include every other file type shipped separately (`json`, `woff2`, `png`, `svg`).
* **Never reload mid-game.** A new version downloads in the background and takes over on the home screen, or when the player presses **Update** on the Duel screen. See [the design](docs/superpowers/specs/2027-01-01-app-updates-design.md).

### Known Limits

* The first visit needs a connection.
* Progress lives on one device until sync exists, and clearing browser data erases it. Safari may also clear data for sites left unused, unless the app is on the Home Screen.

### Rules That Keep Phase 3 Possible

1. `src/engine/` is plain TypeScript with no React, DOM, worker, or storage imports, so a server can run the same scoring.
2. In duels, the secret word stays on the server. The client sends a guess and receives only the feedback, until the round is over.
3. Only server-checked games count toward public leaderboards. Offline solo games can be edited on the device, so they count toward personal stats only.
4. Solo games save locally first and sync later.

## 6. Performance Plan

1. **Precomputed Turn 1 Table:** compute opener entropy for all ~8,840 guesses at build time and ship it as an array in word-list order.
2. **Integer Encoding:** feedback patterns as a single integer $0 \dots 242$, and letters as `0..25` in a `Uint8Array` instead of strings in the hot loop.
3. **Web Worker Offloading:** analyze in the background right after each guess.
4. **Exact search every turn. No pruning.** Pruning would make the "best move" wrong some of the time. An unoptimized desktop prototype scanned every guess in ~6 ms on a typical turn and ~100 ms at worst.
5. **Budget:** worst-case turn under 200 ms on a desktop and under 1 second on a mid-range phone. Test on a real phone before optimizing further.

## 7. Tech Stack & File Structure

| Need | Choice |
| :--- | :--- |
| UI | React + TypeScript |
| Build | Vite |
| Styling | Tailwind CSS (crisp, high-contrast dark mode) |
| PWA | `vite-plugin-pwa` (generates the service worker **and** the manifest) |
| Local data | Dexie (IndexedDB) |
| Game state | React `useReducer` |
| Unit tests | Vitest |
| End-to-end and offline tests | Playwright |
| Lint and format | Biome |
| Package manager | Bun, with Node running Vite and Vitest |
| Audio (Phase 2) | Web Audio API or small audio files |
| Backend (Phase 3) | Supabase Auth, Postgres (with the duel rules as database functions), Realtime |

* Run tests with `bun run test`. Plain `bun test` starts Bun's own runner instead of Vitest.
* Commit `bun.lock` only. Do not mix in `npm install`.
* **Not in Phase 1:** Next.js, a router, a state library, a component kit, or any backend.

```text
public/
└── icons/                    # PWA icons (192x192, 512x512, maskable)
scripts/
├── wordlists/                # Source files, build rules, extra_guesses.txt, blocked_answers.txt
├── build-wordlists.ts        # Generates answers.json and allowed_guesses.json
└── build-turn1.ts            # Generates turn1_scores.json
src/
├── data/
│   ├── answers.json          # Target word pool
│   ├── allowed_guesses.json  # Valid input dictionary
│   ├── turn1_scores.json     # Precomputed opener entropies
│   ├── version.json          # wordListVersion, generated from the lists
│   └── SOURCES.md            # Word list sources and notices
├── engine/                   # Pure TypeScript, no browser APIs
│   ├── feedback.ts           # Fast base-3 pattern generator
│   ├── entropy.ts            # Buckets, entropy, and move value V(g)
│   ├── classifier.ts         # Maps plan and result to badges
│   ├── clues.ts              # Which words fit, and what a guess taught
│   ├── hardMode.ts           # Which words hard mode allows
│   ├── accuracy.ts           # Game accuracy from move quality
│   ├── lexicon.ts            # Word lists in the form the engine scans
│   ├── review.ts             # Reviews a move or a whole game
│   └── thresholds.ts         # All tunable numbers
├── worker/
│   ├── analyzer.worker.ts    # Thin Web Worker wrapper around engine/
│   ├── analyzer.ts           # Sends guesses to the worker
│   └── useReviews.ts         # Reviews for the current game
├── game/
│   ├── gameReducer.ts        # Game rules and state
│   ├── refusal.ts            # Why a word is refused
│   ├── tiles.ts              # Tile and key colors
│   └── words.ts              # Allowed words, secret word pick
├── review/
│   └── describeMove.ts       # Wording on review cards
├── storage/
│   ├── db.ts                 # Dexie schema and versions
│   ├── games.ts              # Save, load, and resume games
│   └── settings.ts           # Player preferences
├── components/
│   ├── Board.tsx             # Interactive game & review grid
│   ├── Keyboard.tsx          # On-screen keyboard
│   ├── ReviewScreen.tsx      # Accuracy, badges, better guess
│   ├── EvalBar.tsx           # Evaluation meter (Phase 2)
│   └── ShareModal.tsx        # Game Review summary card (Phase 2)
└── App.tsx
tests/
└── e2e/                      # Playwright: full game, resume, offline
```

## 8. Phased Implementation Roadmap

> **Agent Directive:** Focus strictly on **Phase 1 (MVP)** first. Do not build Phase 2 or Phase 3 features until Phase 1 is complete, tested, and playable.

### Phase 1: Initial MVP — Single-Player Game + Core Engine + PWA Shell

*Goal: A working, installable, offline-capable single-player Wordfish game with a functioning browser-based analysis engine.*

1. **Datasets:** build the word lists with the Section 3 rules, have a person review `answers.json`, and show the ENABLE credit and SCOWL notice on an in-app credits screen.
2. **Engine Core:** implement `feedback.ts`, `entropy.ts`, `classifier.ts`, and `accuracy.ts` test-first.
3. **Precomputation:** build the script that generates `turn1_scores.json`.
4. **Basic Single-Player UI:** board, physical/on-screen keyboard, win/loss detection, and "Play Again".
5. **Saving:** store games in Dexie and resume an unfinished game.
6. **Basic Post-Game Analysis:** analyze in the Web Worker on submit, then show the game's Accuracy % and list each guess with its badge, possible answers before and after, what it taught, and a better guess when there is one.
7. **PWA Setup:** manifest, icons, and service worker caching.

**Phase 1 is done when:**

* Engine tests cover duplicate letters, $N = 1$, $N = 2$, the last two guesses, badge priority, the fairness cap, the `_IGHT` trap, the best common word, and Accuracy % for both a win and a loss.
* A Playwright test plays a full game to the review.
* A Playwright test loads the app once, goes offline, reloads, and plays a full game to the review.
* Closing and reopening mid-game restores the board exactly.
* The game is fully playable by keyboard, and tile states are announced to screen readers.
* The performance budget is met on a real phone.
* `answers.json` has been reviewed by a person, and the word list credits are visible in the app.
* Type checking, linting, and all tests pass.

### Phase 2: Game Review Polish & UX

*Goal: Deliver the full, punchy Game Review experience.*

* Interactive step-by-step scrubber (step forward/backward through turns).
* Badge overlays directly on the board rows.
* Animated **Evaluation Bar**, and an Accuracy % curve tuned from playtesting.
* Top 3 recommended moves with interactive board preview.
* Sound effects for badges.
* Shareable Game Review summary card (copyable text/image).
* Game history and stats screen.
* Optional word-commonness weighting.
* Custom PWA "Install App" prompt (including iPhone instructions) and update notification toast.
* **Search basics:** prerendered pages for how to play, how the review works, and best openers, with titles, descriptions, and a sitemap.

### Phase 3: Additional Game Modes (Post-MVP Expansion)

*Goal: Add replayability using the proven core engine.*

* **Tactical Puzzles:** mid-game scenarios (e.g., `_IGHT` traps) challenging the player to find the `!!` Brilliant or `!` Great move.
* **Survival / "Guess as Many":** timed or limited-lives streak mode.
* **Accounts & Sync:** optional sign-in, with guest play kept.
* **Duels (1v1):** private rooms first, then public matches. Follows the server rules in Section 5.
* **Leaderboards:** ranked, server-checked games only.

## 9. Open Decisions

**Decided:** Wordfish has its own look, with green and yellow tiles and chess symbols on original badge icons. Details are in `docs/superpowers/specs/2026-12-30-phase1-ui-design.md`.

| Decision | Needed by |
| :--- | :--- |
| Daily shared word, random words, or both | Before Phase 2 sharing |
| Trademark check on the name, badge style, and any use of "Wordle" in public copy | Before launch |
| Hosting: Vercel, with the code on GitHub (chosen 2026-12-30, not set up yet) | Before launch |
