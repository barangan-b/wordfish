# Word list sources

Rebuild everything in this folder with `bun run build:data`. Do not edit the JSON files by hand.

| File | Contents |
| :--- | :--- |
| `answers.json` | Words the game can pick as the secret word |
| `allowed_guesses.json` | Words players can type |
| `turn1_scores.json` | Entropy of each allowed guess on turn 1, in the same order |
| `version.json` | Changes whenever either word list changes. Save it with each game |

To change the lists, edit `extra_guesses.txt` or `blocked_answers.txt` in `scripts/wordlists/`.

## ENABLE

`scripts/wordlists/enable1.txt`. Public domain, maintained by M\Cooper with major
contributions from Alan Beale. Its authors ask to be credited, and nobody may restrict others from
redistributing the list itself.

## SCOWL

From the npm package `wordlist-english` 1.2.1 (`english` and `american`, tiers 10 to 70).
**Its notice, [scowl-notice.txt](scowl-notice.txt), must ship with the app.** The credits in Settings show it.
