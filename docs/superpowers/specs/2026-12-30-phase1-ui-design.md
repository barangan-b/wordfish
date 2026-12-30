# Phase 1 UI design: game and review

**Status:** approved by the owner on 2026-12-30.
**Covers:** how the game, keyboard and review look and behave. The [main spec](../../../wordfish_agent_handoff_specification.md) still decides scoring, storage and offline rules.

## Intent

A word game that feels familiar in seconds, followed by a review that explains each guess the way a chess site explains each move. It is a non-commercial hobby project.

- **Goals:** instantly readable board, fast typing, and a review that makes sense without knowing what entropy is.
- **Not in Phase 1:** badges on the game board, step-through review, evaluation bar, sounds, sharing, sign-in, light theme.
- **Failure would be:** a review that feels unfair or confusing, or a look mistaken for Chess.com's.

## Decided by the owner

- Wordfish has its own look.
- Tiles use green for the right spot and yellow for the wrong spot, as in Wordle.
- Badges use the chess symbols as they are: `!!`, `!`, `?!`, `?`, `??`.

## Look

Dark, flat and bold, with square tiles and condensed lettering (Barlow Condensed, bundled so it works offline).

| Use | Color | Letter or symbol |
| :--- | :--- | :--- |
| Page | `#10151C` | `#F7F7F2`, secondary text `#A9B4C2` |
| Right spot | Green `#3DBB6E` | Dark |
| Wrong spot | Yellow `#F2C230` | Dark |
| Not in the word | `#202833` | Grey `#A9B4C2` |

**High-contrast option:** right spot is solid white, and wrong spot is a blue outline with a marked corner. The two then differ by shape, not only color.

| Badge | Symbol | Color |
| :--- | :--- | :--- |
| Brilliant | `!!` | `#0E8FA8` |
| Great | `!` | `#3D6FE0` |
| Best | Star | `#2F8A4C` |
| Book | Open book | `#8A6A4A` |
| Good | Check mark | `#557A62` |
| Inaccuracy | `?!` | `#B07400` |
| Mistake | `?` | `#CF5A17` |
| Blunder | `??` | `#C92A2A` |

Badges are round, drawn for Wordfish as SVG, and always shown with their name. No Chess.com artwork, sounds or text is copied.

## Game screen

```text
 Wordfish                    [settings]
        [S][T][A][R][E]
        [N][I][G][H][T]
        [ ][ ][ ][ ][ ]
        [ ][ ][ ][ ][ ]
        [ ][ ][ ][ ][ ]
        [ ][ ][ ][ ][ ]
     Q W E R T Y U I O P
      A S D F G H J K L
    Enter Z X C V B N M Del
```

- Works with a physical keyboard, touch, or both. Each on-screen key takes the best color its letter has earned.
- A word that isn't accepted shakes the row and says "Not in the word list". No guess is used.
- Tiles flip one by one after a guess. Typing the next guess never waits for the analysis.
- After the last guess, a panel shows the result, the secret word, **See review** and **Play again**.
- An unfinished game resumes exactly as it was left.
- A new game shows a Normal / Hard switch beside the title. The first guess replaces it with "Normal mode" or "Hard mode", so it can't change midway.
- Word list credits are a short thank-you, with the full SCOWL license one click further.
- Settings holds the tile colors and the word list credits. "Green and yellow" is the default, "White and blue" is the high-contrast option, and each shows sample tiles.

## Review screen

```text
 Solved in 3                     96.0%
 The word was LIGHT           Accuracy

 [H][U][M][I][D]          (check) Good
 Possible answers             86 to 14
 Your guess           Found a new clue
 Better guess  POINT, usually leaves about 3

 [L][I][G][H][T]                Solved
 Rated as a move              (!) Great
 ...
                          [Play again]
```

- Guesses are listed in order, one card each, in a single column on phones.
- "Your guess" says what it taught: "Found a new clue", "Ruled out 5 letters", "Ruled out a spot" or "Nothing new". With two guesses left it shows the chance to win from there, and on the last guess whether the word could have won.
- When one listed answer remains, the card says "Only SIREN was left".
- Cards use plain words. "Bits" never appears.
- Great and Brilliant cards say why, such as "Cut 153 answers to 1". On a Great card this replaces the possible answers line.
- At most one better guess is shown, and none after a Book, Brilliant, Great or Best move.
- If the analysis isn't finished, its card shows "Analyzing" and fills in when ready.
- **Winning guess:** the card leads with "Solved", and the engine's rating moves into the details. A winning guess always rates Best or higher (see Section 4 of the main spec).

## Accessibility

- Every tile is announced with its letter and state, such as "N, not in the word".
- Everything can be reached by keyboard, with a visible focus outline.
- With reduced motion on, tiles change color without flipping or shaking.
- Text meets 4.5:1 contrast, and badge symbols, which are large, meet 3:1.

## Approaches for the review

| Approach | Trade-off |
| :--- | :--- |
| **List of cards (chosen)** | Everything is visible by scrolling, works well on phones, and matches the Phase 1 spec |
| Board with details for the tapped row | Compact, but hides most of the review until people tap |
| Step through one move at a time | Closest to Chess.com, but slower to scan. The spec plans it for Phase 2, on top of the list |

## Left to the builder

Exact spacing, animation timing, component boundaries and wording not quoted above.
