# Underwater redesign: handoff

**Status:** the direction is chosen. The character, logo and written design are still open, and nothing is built.
**Branch:** `improvements`, started from `main` at `31a9771`.

## What the owner asked for

Give Wordfish personality: movement, maybe gradients or an animated background, components in the style of 21st.dev or React Bits, and vibration on phones.

## Decided by the owner

- **Underwater,** not an abstract glow.
- **The current logo is a placeholder.** The green W tile with a yellow tail can be replaced completely.
- **Images and the logo are made with image generation.** The first hand-coded fish drawings were rejected as low quality. Don't reuse or trace them.
- Still true from the [first design](2026-12-30-phase1-ui-design.md): Wordfish has its own look, tiles stay green and yellow, badges keep the chess symbols, and the project is non-commercial. That design calls the look "dark, flat and bold". Going underwater relaxes "flat" for backgrounds, not for tiles.

## Open: the character

None of these is chosen. They are ideas to explore, not a shortlist the owner approved.

| Idea | Why it could work | Risk |
| :--- | :--- | :--- |
| Anglerfish with a letter tile as its lure | Suits the dark water. The lure can light up on a win | Can look scary |
| Swordfish | "Wordfish" is "swordfish" without the S | Long shape, hard to read as a small icon |
| Pufferfish that puffs up with each guess | Reacts to the game | May add pressure |

Whatever is chosen should be recognizable at 16 pixels, work on a dark background, and not be mainly green or yellow, because those are clues.

## Proposed, not yet approved in writing

- **Home:** slow, deep-blue water with drifting light and a few bubbles. The character is by the title and reacts to a tap.
- **Playing:** the same water, darker and almost still, so the board stays the clearest thing on the screen. Keys press down, and letters pop in.
- **End of a game:** on a win the tiles hop in a wave, bubbles rise and the character swims across. On a loss it sinks slowly.
- **Duels:** a stronger countdown, and a score dot that bursts when someone gets a point.
- **Review:** badges pop in one by one, with something extra for Brilliant.
- **Vibration:** a light tick per on-screen key, a double buzz for a refused word, and a longer pattern for a win. With an on/off setting, shown only where the browser supports it.

## Findings

- **Vibration works on Android, not on iPhones.** Safari has no `navigator.vibrate`. The known workaround uses a hidden switch and was left out on purpose. Always check that the function exists.
- **React Bits** has the MIT license with the Commons Clause: fine to use in an app, but the components can't be sold or redistributed on their own. This repo is public, so prefer effects written for Wordfish, and keep the license notice with any copied component. Some of its backgrounds need `three` or `ogl`, which are large.
- **21st.dev** wasn't looked into. Check the license of each component.
- Moving backgrounds should animate only `transform` and `opacity`, and stop while the page is hidden. The review analysis already uses the processor while people type.

## Where things are

| Part | File |
| :--- | :--- |
| Colors, tiles, keys and all animations | `src/index.css` |
| Home screen | `src/components/HomeScreen.tsx` |
| Solo game, board, tiles, keyboard | `src/components/SoloGame.tsx`, `Board.tsx`, `Tile.tsx`, `Keyboard.tsx` |
| End of a solo game | `src/components/ResultPanel.tsx` |
| Review cards and badges | `src/components/MoveCard.tsx`, `BadgeIcon.tsx` |
| Duel screens | `src/duel/MatchScreen.tsx`, `ScoreBar.tsx`, `ResultScreen.tsx`, `WaitingRoom.tsx` |
| Settings screen and storage | `src/components/SettingsDialog.tsx`, `src/storage/settings.ts` |

**The logo** is in `public/icons/`: `icon.svg` for the browser tab, and three PNG files.

- `bun run build:icons` draws the PNG files from `icon.svg`. If the new logo is a bitmap, change that script to resize one master image, and change the icon link in `index.html`.
- `icon-512.png` is also the maskable icon, so phones may crop it to a circle. Keep the mark inside the middle 80% and fill the whole background.
- If the page color changes, change it in `src/index.css`, `index.html` and the manifest in `vite.config.ts`.

**Generated images** belong in the repo, not only in Codex's own folder. Put images that components import in `src/assets/`. Use PNG or SVG, sized for the screen, or add the new format to the offline list in `vite.config.ts`.

## Next steps

1. Generate logo and character options, show them to the owner, and let them choose. Also show the choice at 16, 48 and 192 pixels.
2. Turn this handoff into a short written design and get the owner's approval.
3. Write the plan, then build it in small commits on `improvements`.
4. Run `bun run check` and `bun run test:e2e`. Look at every screen at phone and desktop size, sideways on a phone, with "White and blue" tiles, with reduced motion, and offline.
5. Ask before pushing or merging.
