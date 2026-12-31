# Wordfish underwater redesign implementation plan

> For agentic workers, use superpowers:executing-plans or superpowers:subagent-driven-development after owner approval. Track steps with checkboxes.

**Goal** — Bring the original swordfish into Home and results while keeping play fast and readable.

**Architecture** — Share the water and character across solo and duels. Use existing game transitions for feedback and CSS for motion. Keep duel imports lazy.

**Tech stack** — React, TypeScript, CSS, Dexie, Vite PWA, Bun, Vitest and Playwright.

**Approved design** — [Underwater redesign](../specs/2026-12-31-underwater-design.md) · [Original Option B](../../underwater-options/swordfish.png)

## Visual preview

![Home with the original swordfish above the title and a solo win in darker water](underwater-preview.png)

These are composition studies. Keep the existing clue variables, dark letters on green, neutral empty borders, Settings label and primary See review button. The preview is not a production asset.

## Global constraints

- Stay on `improvements`. No build or implementation until review. No new dependencies, server changes, push or merge.
- Keep rules, scoring, keyboard access and screen reader announcements intact. Ignore decorative art and announce each game event once.
- Require 4.5:1 text contrast, flat tiles and both clue palettes. Keep green and yellow for clues.
- Animate background transform and opacity only. Reduced motion disables all movement, including existing transitions.
- Keep solo offline. Use local PNGs below 2 MB each. No remote assets or duel downloads in solo.

## Review focus

1. Phone icon crops preserve the bill and tail (1).
2. Changing motion preferences during a dart stops movement (2).
3. Fast typing cannot reveal keyboard clues early (3).
4. Review navigation and reconnects never repeat celebrations (4–5).
5. Devices with old preferences or unavailable vibration remain silent (6).

## Delivery

Each task is one proposed commit. Paths start at the repository root. Use local duel fixtures only. For each test below, run the named browser file first and confirm the new assertion fails for the intended reason. After the change, repeat it and require a pass. Before each commit run `bun run check` and `bun run test:e2e`. Stop on failures and stage only the task files.

### 1. Prepare the original artwork

Files — scripts/build-icons.ts, public/icons/, index.html, vite.config.ts, new src/assets/swordfish.png and `tests/e2e/offline.spec.ts`.

- [ ] Add coverage. After installation and offline reload, the character image decodes and the manifest and tab icons resolve locally.
- [ ] Run `bun run test:e2e tests/e2e/offline.spec.ts` before changes.
- [ ] Use the original Option B flat mark for icons and isolate its shaded companion as a transparent PNG with image generation. Compare both with the reference before wiring them in. Keep the masters in docs and ship only optimized sizes.
- [ ] Resize a single square PNG master with the existing icon tooling. Replace the SVG entry, cover the background in navy and keep the maskable mark within the middle 80%. Run `bun run build:icons` and inspect 16, 48, 192 and circular 512 px crops.
- [ ] Repeat the focused test and complete the delivery checks. Commit as “Prepare the original artwork”.

### 2. Bring the swordfish to Home

Files — src/App.tsx, src/index.css, src/components/HomeScreen.tsx, new src/components/Water.tsx and src/components/Swordfish.tsx and `tests/e2e/home.spec.ts`.

- [ ] Add coverage. Tab to Make the swordfish swim. Enter, Space and tap each trigger one dart. Switching to reduced motion mid-dart removes the button and all motion. Offline Continue solo remains reachable at 667 × 375.
- [ ] Run `bun run test:e2e tests/e2e/home.spec.ts` before changes.
- [ ] Add `Water({ scene }: { scene: 'home' | 'quiet' | 'play' })` behind content, hidden from assistive technology. Use layered gradients, edge bubbles and a dark center. Pause animations on hidden tabs. Match the page, theme metadata and manifest navy.
- [ ] Add `Swordfish({ pose }: { pose: 'home' | 'win' | 'loss' | 'still' })`. Only Home with motion enabled gets a labeled button, focus ring, bob and two-bubble dart. Place above the title or beside it in short landscape. Reserve the offline note space.
- [ ] Repeat the focused test and complete the delivery checks. Commit as “Bring the swordfish to Home”.

### 3. Keep typing and reveals in order

Files — src/components/Keyboard.tsx, src/components/Tile.tsx, src/components/Board.tsx, src/index.css and `tests/e2e/game.spec.ts`.

- [ ] Add coverage. Submit then immediately type and delete during a flip. Check the draft immediately and sample visible key colors before and after the last flip. Repeat in both clue themes and reduced motion.
- [ ] Run `bun run test:e2e tests/e2e/game.spec.ts` before changes.
- [ ] Keep the shared board on still dark water. Add key depression, a single entry pop and a refusal shake without replacing the written reason. Keep draft animations separate from committed tiles.
- [ ] Preserve the existing 170 ms stagger and 1.1 s keyboard delay. Check the last flip finishes first. Under reduced motion resolve tiles then keys immediately. Never gate input on animation events.
- [ ] Repeat the focused test and complete the delivery checks. Commit as “Keep typing and reveals in order”.

### 4. Celebrate solo results and show review badges

Files — src/components/SoloGame.tsx, src/components/ResultPanel.tsx, src/components/MoveList.tsx, src/components/MoveCard.tsx, src/index.css and `tests/e2e/review.spec.ts`.

- [ ] Add coverage. Win on guess six, open review immediately and return. Result controls work during the reveal and the swim never replays. Check a loss and a delayed Brilliant rating too.
- [ ] Run `bun run test:e2e tests/e2e/review.spec.ts` before changes.
- [ ] Pass `celebrate: boolean` from SoloGame to ResultPanel for a newly completed game only. Clear on opening review or starting again. After the last flip, wave the winning row once and swim above the panel, or settle beside the loss answer. Reserve space without covering actions.
- [ ] Show review text immediately. Stagger badge entrances in list order, glint once on Brilliant and keep the symbols and names. Use stable guess identities so arriving analysis cannot replay earlier badges.
- [ ] Repeat the focused test and complete the delivery checks. Commit as “Celebrate solo results and show review badges”.

### 5. Show match events once

Files — src/duel/DuelMatch.tsx, src/duel/WaitingRoom.tsx, src/duel/MatchScreen.tsx, src/duel/ScoreBar.tsx, src/duel/ResultScreen.tsx, src/index.css and `tests/e2e/duel-match.spec.ts`.

- [ ] Add coverage. Repeat a score snapshot, reconnect mid-match and finish a scoreless round. Expect no extra rings. Check both players start together and the timer still advances with motion disabled.
- [ ] Run `bun run test:e2e tests/e2e/duel-match.spec.ts` before changes.
- [ ] Use quiet water while waiting and still water in play. Emphasize each existing countdown digit without adding timers. Compare consecutive confirmed scores in the same match. Ring only the newly filled white dot on a live point.
- [ ] Extend `tests/e2e/duel-result.spec.ts` for a win, loss, draw and return from review. Reuse Swordfish for each outcome, entering once per fresh match result. Preserve rematch controls, reconnect notices and shared review behavior.
- [ ] Repeat the focused test and complete the delivery checks. Commit as “Show match events once”.

### 6. Offer optional vibration

Files — src/storage/db.ts, src/storage/settings.ts, src/components/SettingsDialog.tsx, src/components/Keyboard.tsx, src/components/SoloGame.tsx, src/duel/DuelMatch.tsx, src/duel/MatchScreen.tsx, new src/vibration.ts and `tests/e2e/saving.spec.ts`.

- [ ] Add coverage. Stub unsupported, successful and refused vibration calls. An old settings record defaults to off. Opt in, reload and verify a refused Enter produces one double pulse. Replayed results stay silent.
- [ ] Run `bun run test:e2e tests/e2e/saving.spec.ts` before changes.
- [ ] Add optional `vibration?: boolean` to SettingsRecord and `vibration: boolean` to Settings. Default to false. Show Vibration only when the browser exposes the function. Reuse existing persistence and keep motion preferences independent.
- [ ] Add `vibrate(enabled: boolean, cue: 'key' | 'refusal' | 'win'): void`. Start with 10 ms, [20, 45, 20] and [40, 60, 80] respectively. Ignore unavailable or rejected feedback. Tick on virtual edits only. Resolve Enter once at submission outcome, suppress its tick for a refusal or win. Use confirmed match wins only. Check on a supported phone if available.
- [ ] Repeat the focused test and complete the delivery checks. Commit as “Offer optional vibration”.

## Final review before release

- [ ] Run `bun run build`. Check precache warnings, compare first-load bytes with the pre-change baseline and confirm solo requests no duel or Supabase chunks.
- [ ] Install, disconnect, reload, continue solo and finish a review. Verify icons, artwork and disabled Duel messaging.
- [ ] Inspect Home, settings, play, results, reviews and each duel state on phone and desktop in both orientations. Repeat with White and blue and reduced motion. Check contrast at the brightest frame, keyboard focus, screen reader output and rapid input during analysis.
- [ ] Report results, screenshots and any device checks still outstanding. Wait for explicit permission before pushing or merging.
