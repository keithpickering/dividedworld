/**
 * Acceptance (the summoned staff plan, Task 6): the log's line for a post a persona read and did not answer.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { logRows } from './lines.ts';

const words = {
  instance: { ranks: [], classes: [], cards: [], groups: { ladder: [], conferred: [] } },
  ui: { reasonWords: (r: string) => r, quadrantLabels: {}, cards: [], copy: {}, packs: {} },
  postsPerPage: 20,
  economy: {},
  now: 0,
} as unknown as Parameters<typeof logRows>[1];

const row = (character: string) => ({
  act: 'seen-1', post: 'post-1', character, by: 'persona-1', byName: 'ONTOPIC 5.0', at: '2026-12-29T11:00:00.000Z',
  place: { kind: 'post', thread: 'thread-1', title: 'A thread', seq: 47 },
});

const data = (seen?: readonly unknown[]): Parameters<typeof logRows>[0] => ({
  log: {
    infractions: [], bans: [], groupMoves: [], reports: [], appeals: [], settlements: [], wallet: [], cards: [], packs: [], playsOnMine: [], writes: [], saves: [], setEnds: [], caught: [], ended: [],
    cosmetics: [], falls: [], before: null, ...(seen ? { seen } : {}),
  },
  mine: [{ id: 'c1', name: 'Wario' }],
  estimate: null, standings: {}, season: null, turns: [], nextSettlement: null, acts: new Map(), names: new Map(), titles: new Map(), states: new Map(),
}) as unknown as Parameters<typeof logRows>[0];

const rows = (seen?: readonly unknown[]) => logRows(data(seen), words, 100, null);

describe('a seen post in the log', () => {
  test('is one line, linked to the post, under the post\'s character', () => {
    const made = rows([row('c1')]);
    assert.equal(made.length, 1);
    const line = made[0]!;
    assert.equal(line.what, "ONTOPIC 5.0 read Wario's post and didn't answer");
    const hrefs = line.details.flatMap((d) => (typeof d === 'string' ? [] : [(d as { href: string }).href]));
    assert.ok(hrefs.includes('/t/thread-1?page=3#post-47'), `the links are ${JSON.stringify(hrefs)}`);
    assert.deepEqual(line.characters, ['c1']);
    assert.equal(line.aura, 0);
    assert.equal(line.at, '2026-12-29T11:00:00.000Z');
  });
  test('gives no line for a character that is not the player\'s', () => {
    const made = rows([row('c1'), { ...row('somebody-else'), act: 'seen-2' }]);
    assert.equal(made.length, 1);
  });
  test('gives no line where the page has no seen rows [holds]', () => {
    assert.equal(rows().length, 0);
  });
});
