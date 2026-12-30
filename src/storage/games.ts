import wordListVersion from '../data/version.json' with { type: 'json' };
import { createGame, type GameState } from '../game/gameReducer.ts';
import { isAnswer } from '../game/words.ts';
import { db } from './db.ts';

export async function saveGame(game: GameState): Promise<void> {
  const { id, answer, guesses, status, isHard, startedAt, finishedAt } = game;
  await db.games.put({
    id,
    answer,
    guesses,
    status,
    isHard,
    startedAt,
    finishedAt,
    wordListVersion,
  });
}

/** The newest game, finished or not, or null if there is none this version can continue. */
export async function loadLatestGame(): Promise<GameState | null> {
  const record = await db.games.orderBy('startedAt').last();
  if (!record || !isAnswer(record.answer)) return null;
  const { id, answer, guesses, status, isHard, startedAt, finishedAt } = record;
  return { ...createGame(answer, id, startedAt, isHard), guesses, status, finishedAt };
}
