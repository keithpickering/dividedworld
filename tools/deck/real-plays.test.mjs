/**
 * The takes' lookup of a real play (tools/deck/segments/real-plays.mjs; docs/plans/2026-12-21-effects-deck-plan.md, Task 11: "A real play is landed
 * again with its own caster, config, seed and id"). The world's plays name their post by the backend's Act id, and a take names it by the run sheet's
 * snapshot id, so the lookup maps the one to the other.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pickRealPlays } from './segments/real-plays.mjs';

const ONE = '00000000-0000-4000-8000-000000000001';
const TWO = '00000000-0000-4000-8000-000000000002';
const OTHER = '00000000-0000-4000-8000-000000000003';
const ids = { [ONE]: 'act-11', [TWO]: 'act-12', [OTHER]: 'act-13' };
const play = (id, card, post) => ({ id, card, post, caster: 'c', config: {}, seed: null, drawn: null, message: '' });
const plays = [play('a', 'graffiti', 'act-12'), play('b', 'stick-around', 'act-11'), play('c', 'graffiti', 'act-13'), play('d', 'graffiti', 'act-11'), play('e', 'graffiti', 'act-12')];

test("the card's plays on the take's posts, in the world's order, each with the key of its post", () => {
  const got = pickRealPlays(plays, 'graffiti', ids, [ONE, TWO]);
  assert.deepEqual(got.map((p) => [p.id, p.key]), [['a', TWO], ['d', ONE], ['e', TWO]]);
});

test('each is the whole play, so a take reads its config and drawn key', () => {
  const [got] = pickRealPlays([{ ...play('a', 'jimmy-wails', 'act-11'), drawn: 'red-wall' }], 'jimmy-wails', ids, [ONE]);
  assert.equal(got.drawn, 'red-wall');
});

test("another card's play, and a play on a post the take does not film, are left out", () => {
  assert.deepEqual(pickRealPlays(plays, 'its-curtains', ids, [ONE, TWO]), []);
  assert.deepEqual(pickRealPlays(plays, 'graffiti', ids, ['saying-own-1']), []);
});

test("a play whose post kept the snapshot's own id is not taken for a post the world did not seed", () => {
  assert.deepEqual(pickRealPlays([play('a', 'graffiti', OTHER)], 'graffiti', {}, [OTHER]), []);
});
