/** A game's accuracy: the average credit of its moves, as a percentage with one decimal. */
export function gameAccuracy(credits: number[]): number {
  const total = credits.reduce((sum, credit) => sum + credit, 0);
  return Math.round((1000 * total) / credits.length) / 10;
}
