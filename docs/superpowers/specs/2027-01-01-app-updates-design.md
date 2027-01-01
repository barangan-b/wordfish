# App updates

**Why:** a new version waited until every Wordfish window was closed. Reloading never helped, and even after closing the app, the next start still showed the old version once more. Friends with different versions couldn't share a room.

**Goal:** players get a new version within seconds of opening the app or coming back to it, and never lose a game to it. Solo play still opens at once and without internet.

## How it works

- **Looking for a new version:** when the app opens, when the player comes back to it or the internet does, and when they press **Duel**. It downloads in the background.
- **Home screen:** the update happens by itself, with one refresh. An unfinished solo game is saved, so it is still there. Letters that weren't entered yet are not. If the device can't save games, the update waits while one is unfinished. It also waits while Settings is open.
- **Duel screen before a match:** a line below the form says "New version ready", with an **Update** button. The player comes back to the same screen, with the same name and code.
- **A room refuses an old version:** "This version is too old for duels", with the same button. It first downloads the new version if needed.
- **Solo game, search, room or duel:** nothing happens. This includes games in another window, because a new version replaces the files for all of them. The app finds out with a browser lock that every game holds.
- **Another window has updated already:** its old files are gone, so this window updates in the same way as above.

## Approaches

1. **At safe moments (picked):** quick, and never in the way.
2. **At once:** simplest, but it can reload in the middle of a duel.
3. **Always from the internet first:** slow to open on a weak connection.
4. **Only a button:** many people never press it.

## Apps from before this

Versions from before this one wait until every window is closed, and can't be told to do anything else. So every new version checks, while it is being downloaded, whether the saved app is one of those (`public/refresh-old-apps.js`). If so, it takes over at once and loads the app again.

This happens once per device, and can be in the middle of a game. A solo game is saved and a duel opens again by itself, but its timer keeps running. Apps that update themselves are never refreshed this way. They are recognized by the text `wordfish-after-update` in their main script, which must never change.
