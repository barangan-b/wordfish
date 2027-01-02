# Working on Wordfish

A five-letter word game that reviews every guess, with live duels. It is a non-commercial hobby project, live at https://wordfish.vercel.app.

Read first: [README.md](README.md) for commands and the duel server, [the main specification](wordfish_agent_handoff_specification.md) for rules, and [docs/superpowers/specs](docs/superpowers/specs) for designs. The current work is [the underwater redesign](docs/superpowers/specs/2026-12-31-underwater-handoff.md).

## Keep this project separate

This computer also has other projects, which use other accounts. Everything Wordfish needs is set inside this folder.

- **Supabase:** use only the servers `supabase-wordfish` (project `wordfish-dev`) and `supabase-wordfish-prod` (project `wordfish-prod`, real players, read-only). Never use another Supabase server, plugin or connector for this project, even if one is available. It belongs to another account.
- **Settings:** change only `.codex/config.toml` in this folder. Never edit global Codex, Claude or git settings, and never sign a server out, for this project.
- **Git:** this repo has its own user name, noreply email and GitHub account in `.git/config`. Use plain `git`. Don't use `gh` here, because it is signed in to a different account, and never run `gh auth switch` or `git config --global`.
- **Other folders:** don't read or change other projects.

## Ask the owner first

- **Pushing.** Vercel is connected to the GitHub repo, so a push to `main` should update the live site. Pushing another branch may create a public preview.
- Merging into `main`, or any change to Supabase, Vercel or GitHub settings.
- Adding a dependency.

Tests never touch `wordfish-prod`. Never run `supabase/local/stand-ins.sql` on a Supabase project.

## The repo is public

No real name, email, password or secret key in any file or commit message. Write "the owner" instead of a name. The Supabase addresses and publishable keys in `src/duel/project.ts` are meant to be public.

## Commands

Use Bun: `bun install`, `bun run dev` (port 5173), `bun run build`.

- `bun run check` runs the type check, lint and unit tests. Run it before every commit.
- `bun run test:quick` runs the browser tests that catch a broken game, in Google Chrome. Run it after changing a screen, together with the tests of that screen, such as `bun run test:e2e group-room`.
- `bun run test:e2e` runs all browser tests. Run it once before a release. After a failure, rerun only the affected tests, unless the fix touches shared code.
- Tag a new browser test `@core` only if its failure means that players can't play, lose their game, get no result or review, or see the secret word too early. For a screen that is tested at many sizes, tag only the smallest phone.
- `bun run test`, never `bun test`, which starts a different test runner.
- `bun run test:live` plays on `wordfish-dev`. Only needed after changing how duels talk to the server.

## Rules that are easy to break

- **Offline:** solo play must work without internet. The installed app saves only `js, css, html, json, woff2, png, svg` (`vite.config.ts`). An image in another format, such as `webp`, is missing offline until its extension is added there. Files over about 2 MB are skipped.
- **Download size:** keep the first download small. Solo players must not download the duel screens or the Supabase library.
- **Clue colors:** green and yellow mean right spot and wrong spot. The "White and blue" option replaces them, so take tile colors from the variables in `src/index.css`.
- **Accessibility:** everything works by keyboard and with a screen reader, text has 4.5:1 contrast, and with reduced motion on nothing moves.
- **Speed:** typing never waits for an animation or the analysis.
- **Spoilers:** the keyboard changes color only after the tiles have flipped. Keep that order when timing changes.
- **Badges:** use the chess symbols on original drawings. Never copy Chess.com's artwork, sounds or text.
- `src/engine/` stays plain TypeScript, without React or browser code.
- Never edit a file in `supabase/migrations/` that has been run. The README explains how to change the duel rules.

## Style

Plain, short wording in the app and the docs. Comments say why, not what. Commit messages are one short sentence starting with a verb, such as "Keep guests signed in when the device's clock is ahead".
