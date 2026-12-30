# Phase 1 Game and Review Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A playable, installable, offline Wordfish game that ends in a move-by-move review.

**Architecture:** Game rules and review wording are plain TypeScript, tested in Vitest. React only draws state. Analysis runs in a Web Worker around the finished engine, and all saving goes through `src/storage/`. Playwright covers what people see and do.

**Tech Stack:** React, Vite, Tailwind CSS 4, Dexie, `vite-plugin-pwa`, Vitest, Playwright, Biome, Bun.

**Spec:** [UI design](../specs/2026-12-30-phase1-ui-design.md) and the [main spec](../../../wordfish_agent_handoff_specification.md), sections 3, 5 and 8.

## Global Constraints

- Install with `bun add --exact`. Never `npm install`. Run tests with `bun run test`, never `bun test`.
- `src/engine/` gets no React, DOM, worker or storage imports.
- Components never call Dexie directly.
- Colors, symbols and wording come from the UI design, exactly.
- No router, state library, component kit or backend.
- Never reload mid-game: `registerType: 'prompt'`, with no code that activates a waiting update.
- Commit only when the owner asks.

## Review Focus

1. Reloading after the game ends: the result and review are still there (Task 3, Task 5).
2. Browser shortcuts such as Ctrl+R, and Enter while a button has focus: no stray letters or double submits (Task 4).
3. Storage blocked, as in some private windows: the game plays and says progress won't be saved (Task 5).
4. A saved game whose secret word was later removed from the list: a new game starts instead of a crash (Task 3).
5. Pressing Play again while analysis is running, or analysis failing: reviews never mix, and "Analyzing" never hangs forever (Task 6).

---

### Task 1: Game rules

**Files:** Create `src/game/gameReducer.ts`, `src/game/tiles.ts`. Test: `src/game/gameReducer.test.ts`, `src/game/tiles.test.ts`.

**Interfaces**
- Consumes: `encodeWord`, `feedback` from `src/engine/feedback.ts`.
- Produces:
  - `MAX_GUESSES = 6`, `WORD_LENGTH = 5`
  - `type GameStatus = 'playing' | 'won' | 'lost'`
  - `interface GameState { id: string; answer: string; guesses: string[]; draft: string; status: GameStatus; rejections: number; startedAt: number; finishedAt: number | null }`
  - `createGame(answer: string, id: string, now: number): GameState`
  - `gameReducer(state: GameState, action: GameAction): GameState`, where `GameAction` is `{type:'letter',letter}`, `{type:'delete'}`, `{type:'submit',isAllowed,now}` or `{type:'load',game}`
  - `type TileState = 'correct' | 'present' | 'absent'`
  - `tileStates(guess: string, answer: string): TileState[]`
  - `keyStates(guesses: string[], answer: string): Map<string, TileState>`

- [x] Write failing tests: letters fill to five and stop; delete removes one; a short draft or a word that isn't allowed keeps all guesses and raises `rejections`; an accepted guess clears the draft; the right word wins and sets `finishedAt`; the sixth wrong guess loses; nothing changes after the game ends.
- [x] Write failing tests: `tileStates('speed','abide')` is absent, absent, present, absent, present; a key keeps its best state (`correct` over `present` over `absent`) whatever the guess order.
- [x] Run `bun run test`; the new tests fail.
- [x] Implement, then run `bun run check`; all pass.

### Task 2: Review wording

**Files:** Create `src/review/describeMove.ts`. Test: `src/review/describeMove.test.ts`.

**Interfaces**
- Consumes: `MoveReview`, `Suggestion` from `src/engine/review.ts`; `Badge` from `src/engine/classifier.ts`.
- Produces:
  - `BADGE_NAMES: Record<Badge, string>`
  - `interface MoveDescription { headline: string; isSolved: boolean; rows: { label: string; value: string }[] }`
  - `describeMove(move: MoveReview, isSolved: boolean): MoveDescription`

- [x] Write failing tests with real `reviewGame` results:
  - `stare, night, light` for `light`: NIGHT is headlined "Good" with "Answers left before this guess" 87, "Your guess" "4.43 bits", "Best move" "CHINO, 4.83 bits" and "Best everyday word" "COUNT, 98%". LIGHT is headlined "Solved" with a "Rated as a move" row of "Mistake".
  - With two guesses left, values read like "75% chance to solve", using `buckets / candidateCount`, without the 0.01 tie-break.
  - On the last guess, or with one answer left, the value is "Could win now" or "Could not win".
  - When the best move and everyday word match, only "Best move" appears.
- [x] Run and see them fail, implement, then run `bun run check`; all pass.

### Task 3: Saving

**Files:** Create `src/storage/db.ts`, `src/storage/games.ts`, `src/storage/settings.ts`, `src/game/words.ts`. Test: `src/storage/storage.test.ts` with `fake-indexeddb`.

**Interfaces**
- Consumes: `GameState`, `GameStatus` from Task 1.
- Produces:
  - `interface GameRecord { id; answer; guesses; status; startedAt; finishedAt; wordListVersion }`
  - `saveGame(game: GameState): Promise<void>`
  - `loadLatestGame(): Promise<GameState | null>`: the newest game in any status, or `null` if its secret word is no longer an answer
  - `interface Settings { highContrast: boolean }`, `loadSettings(): Promise<Settings>`, `saveSettings(settings: Settings): Promise<void>`
  - `lexicon`, `isAllowed(word: string): boolean`, `pickAnswer(random?: () => number): string`

- [x] Write failing tests: a game with two guesses loads back equal, with an empty draft; the newest of two games loads; a finished game loads; an unknown secret word gives `null`; settings default to `{ highContrast: false }` and round-trip; no analysis is stored in the record.
- [x] Install `dexie` and `fake-indexeddb`, see the tests fail, implement (schema version 1: `games: 'id, startedAt'`, `settings: 'key'`), then run `bun run check`; all pass.

### Task 4: Playable board

**Files:** Create `index.html`, `vite.config.ts`, `playwright.config.ts`, `src/main.tsx`, `src/App.tsx`, `src/index.css`, `src/components/{Board,Tile,Keyboard,ResultPanel}.tsx`. Modify `package.json`, `tsconfig.json`. Test: `tests/e2e/game.spec.ts`.

**Interfaces**
- Consumes: Tasks 1 and 3.
- Produces: tiles labelled like "N, not in the word", "E, wrong spot", "L, right spot"; scripts `dev`, `build`, `preview`, `test:e2e`.
- Playwright uses the installed Chrome or Edge, so no browser download. Tests choose the secret word by replacing `Math.random` before the page loads, so the app needs no test-only code.

- [x] Write failing Playwright tests: win by physical keyboard; win by on-screen keys; lose after six and see the secret word; a made-up word shows "Not in the word list" and uses no guess; Ctrl+R adds no letter; Enter on a focused key acts once; Play again gives an empty board.
- [x] Install the UI libraries, see the tests fail, implement, then run `bun run check` and `bun run test:e2e`; all pass.

### Task 5: Resume, settings and credits

**Files:** Modify `src/App.tsx`. Create `src/components/SettingsDialog.tsx`, `src/components/Credits.tsx`. Test: `tests/e2e/saving.spec.ts`.

- [x] Write failing Playwright tests: reloading after two guesses restores the board and key colors; reloading after a win still shows the result; with IndexedDB made to fail, the game plays and shows "Progress won't be saved in this browser"; high contrast survives a reload; credits show ENABLE and the full SCOWL notice.
- [x] See them fail, implement, then run both test commands; all pass.

### Task 6: Analysis and review screen

**Files:** Create `src/worker/analyzer.worker.ts`, `src/worker/analyzer.ts`, `src/components/{Badge,MoveCard,ReviewScreen}.tsx`. Test: `tests/e2e/review.spec.ts`.

**Interfaces**
- Consumes: `reviewMove`, `gameAccuracy`, `describeMove`.
- Produces: `analyzeMove(clues: Clue[], guess: string): Promise<MoveReview>`. The worker starts on the first guess and answers by request number. If it fails, the promise rejects.

- [x] Write failing Playwright tests: `stare, night, light` shows 81.6% and the exact Task 2 wording; a lost game also gets a review; typing works while analysis runs; Play again right after a guess never shows the old game's review; a worker that fails to load shows "Couldn't analyze this guess" instead of "Analyzing".
- [x] See them fail, implement, then run both test commands; all pass.

### Task 7: Install and offline

**Files:** Modify `vite.config.ts`, `index.html`. Create `scripts/build-icons.ts`, `public/icons/*`. Test: `tests/e2e/offline.spec.ts`, run against the production build.

- [x] Write failing Playwright tests: load once, go offline, reload, and play a full game to the review; the manifest has 192, 512 and maskable icons.
- [x] See them fail, add `VitePWA` with `registerType: 'prompt'` and `globPatterns` covering `js,css,html,json,woff2,png,svg`, then run both test commands; all pass.

### Task 8: Final check

- [x] Check every state at phone and desktop size, with keyboard only and with reduced motion.
- [x] Compare the result with both specs and list anything missing.
- [x] The owner reviewed `answers.json` on 2026-12-30 and removed 55 words.
- [ ] Left for the owner: try the game on a real phone.
