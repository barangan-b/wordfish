/** Every tunable number in the review. See Section 4 of the spec. */
export const THRESHOLDS = {
  /** Share of the top opener's score a first guess needs to be Book. */
  book: 0.75,
  /** Brilliant needs at least this many answers still possible. */
  brilliantFrom: 4,
  /** Great means going from at least this many answers to one, or solving the word. */
  greatFrom: 10,
  /** How far ahead of every possible answer a sacrifice must be, in bits. */
  brilliantLeadBits: 0.5,
  /** The same lead with two guesses left, in chance of solving. */
  brilliantLeadChance: 0.2,
  /** With two guesses left, ties go to a word that could be the answer. */
  candidateTieBreak: 0.01,
  /** The least a guess counts for when it fits every clue but isn't a listed answer. */
  fairGuessCredit: 0.6,
  /** The least a safe guess counts for, by what it taught the player. */
  safeCredit: { found: 0.75, ruledOut: 0.6, nothing: 0.4 },
  /** Ruling out this many new letters is as good as finding one. */
  lettersWorthAFind: 3,
  /** Cutting a big list this much, down to a single digit, is as good as the top move. */
  bigCut: { cut: 0.9, leaves: 9 },
  /** The least a guess counts for when it cut the answers left by at least this share. */
  cutCredit: [
    { cut: 0.8, credit: 0.75 },
    { cut: 0.5, credit: 0.6 },
  ],
  /** Shares of the top move needed for each badge. Below `mistake` is a Blunder. */
  best: 0.95,
  good: 0.75,
  inaccuracy: 0.55,
  mistake: 0.35,
} as const;

/** Absorbs floating-point noise when comparing scores. */
export const EPSILON = 1e-9;
