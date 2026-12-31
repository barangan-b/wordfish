import allowed from '../data/allowed_guesses.json' with { type: 'json' };
import answers from '../data/answers.json' with { type: 'json' };

const allowedWords = new Set(allowed);
const answerWords = new Set(answers);

export const isAllowed = (word: string): boolean => allowedWords.has(word);
export const isAnswer = (word: string): boolean => answerWords.has(word);

export function pickAnswer(random: () => number = Math.random): string {
  return answers[Math.floor(random() * answers.length)];
}

export function pickOtherAnswer(previous: string): string {
  const index = Math.floor(Math.random() * (answers.length - 1));
  return answers[index === answers.indexOf(previous) ? answers.length - 1 : index];
}
