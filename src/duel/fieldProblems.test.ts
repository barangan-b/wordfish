import { expect, test } from 'vitest';
import { codeProblem, nameProblem } from './fieldProblems.ts';

test('a missing name is asked for, and a wrong one says what works', () => {
  expect(nameProblem('')).toBe('Type your name first');
  expect(nameProblem('   ')).toBe('Type your name first');
  for (const name of ['M', 'Maya!', 'Maya Lee', 'Thirteenchars', 'José'])
    expect(nameProblem(name), name).toBe('Use 2 to 12 letters or numbers');
  for (const name of ['Al', 'Maya99', 'Twelveletter', ' Maya ']) expect(nameProblem(name)).toBe('');
});

test('a missing or short code is asked for', () => {
  expect(codeProblem('')).toBe('Type the room code first');
  expect(codeProblem('AB2')).toBe('Type all 5 characters');
  expect(codeProblem('AB2CD')).toBe('');
});
