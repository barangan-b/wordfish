import { afterEach, beforeAll, expect, inject, test } from 'vitest';
import { groupOf, type LiveGuest, liveGuest, matchOf } from './guests.ts';

// Matches against strangers on the real server, which handles several requests at once. The local
// one can't, so only this shows that two searches at the same moment meet.

let alex: LiveGuest;
let maya: LiveGuest;
beforeAll(() => {
  [alex, maya] = inject('sessions').map(liveGuest);
});

/** Ends what the players are in, so the next test starts from nothing. */
afterEach(async () => {
  for (const { api } of [alex, maya]) {
    const { match, group } = await api.current();
    const open = match ?? group;
    if (open) await api.leave(open.id);
  }
});

test('two guests asking at the same moment meet', async () => {
  for (let i = 0; i < 10; i++) {
    // Hard, which few people developing would be searching in.
    const replies = await Promise.all([alex.api.findMatch(true), maya.api.findMatch(true)]);
    const [mine, theirs] = replies.map(matchOf);
    expect(mine.id, `Time ${i + 1}`).toBe(theirs.id);
    const match = matchOf(await alex.api.getMatch(mine.id));
    expect(match).toMatchObject({ isPublic: true, code: null, status: 'waiting' });
    expect(match.them?.name).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+$/);
    await alex.api.leave(mine.id);
  }
});

test('a host who searches while a searching friend joins the room blocks nobody', async () => {
  for (let i = 0; i < 10; i++) {
    const room = groupOf(await alex.api.createGroup('Alex', true));
    matchOf(await maya.api.findMatch(true));
    // Each needs what the other has. Without a fixed order, one of them would fail.
    await Promise.all([alex.api.findMatch(true), maya.api.joinGroup(room.code ?? '', 'Maya')]);
    for (const { api } of [alex, maya]) {
      const { match, group } = await api.current();
      const open = match ?? group;
      if (open) await api.leave(open.id);
    }
  }
});

test('a guest stays signed in without another captcha', async () => {
  const { data, error } = await alex.client.auth.refreshSession();
  expect(error).toBeNull();
  expect(data.session).not.toBeNull();
});
