import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { readableNotice } from './readableNotice.ts';

const notice = readFileSync(new URL('./scowl-notice.txt', import.meta.url), 'utf8');

test('changes only the spacing of the notice, never a word', () => {
  const words = (text: string) => text.split(/\s+/).filter(Boolean);
  expect(words(readableNotice(notice))).toEqual(words(notice));
});
test('joins wrapped lines into paragraphs and keeps short lines apart', () => {
  const text = readableNotice(notice);
  expect(text).toContain('Kevin Atkinson as well as any of the copyrights');
  expect(text).toContain('Grady Ward\n3449 Martha Ct.\nArcata');
});
