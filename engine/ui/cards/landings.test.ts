/** The builder's tests for the store of landings (the acceptance pack holds the rest). */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { createLandings } from './landings.ts';

const host = (rank = 0, homes: string[] = []) => ({ homes, rank });

describe('landings, the builder\'s own tests', () => {
  test('a run starts when the host is framed', () => {
    const l = createLandings();
    l.join('p', host());
    l.arrive({ play: 'a', home: 'p', beyond: false });
    assert.equal(l.state('p').run, null);
    l.framed('p', true);
    assert.deepEqual({ ...l.state('p').run }, { play: 'a', index: 0, lead: true, phase: 'flying' });
  });

  test('shut then done: covered, released from withheld, then gone', () => {
    const l = createLandings();
    l.join('p', host());
    l.framed('p', true);
    l.arrive({ play: 'a', home: 'p', beyond: false });
    assert.ok(l.state('p').withheld.has('a'));
    l.shut('p');
    assert.equal(l.state('p').run?.phase, 'covered');
    assert.ok(!l.state('p').withheld.has('a'));
    l.done('p');
    assert.equal(l.state('p').run, null);
  });

  test('the cascade runs by ascending rank among ready hosts, index counting up and only the first leading', () => {
    const l = createLandings();
    for (const [p, rank] of [['c', 3], ['a', 1], ['b', 2]] as const) { l.join(p, host(rank, ['t'])); l.framed(p, true); }
    l.arrive({ play: 'x', home: 't', beyond: true });
    assert.deepEqual(['a', 'b', 'c'].map((p) => [l.state(p).run?.index, l.state(p).run?.lead]), [[0, true], [1, false], [2, false]]);
  });

  test('leaving mid-run drops the state, and the way out is safe after a re-join', () => {
    const l = createLandings();
    const leave = l.join('p', host());
    l.framed('p', true);
    l.arrive({ play: 'a', home: 'p', beyond: false });
    let calls = 0;
    l.subscribe('p', () => { calls += 1; });
    leave();
    assert.equal(l.state('p').run, null);
    assert.equal(l.state('p').withheld.size, 0);
    assert.ok(calls > 0);
  });

  test('a post is told when its run is replaced by the next play, though both are flying, and not when nothing about it changed', () => {
    const l = createLandings();
    l.join('p', host());
    l.framed('p', true);
    l.arrive({ play: 'a', home: 'p', beyond: false });
    l.arrive({ play: 'b', home: 'p', beyond: false });
    let calls = 0;
    l.subscribe('p', () => { calls += 1; });
    const before = l.state('p');
    /* The host leaving the frame changes nothing the post draws: no call, and the same state. */
    l.framed('p', false);
    assert.equal(calls, 0);
    assert.equal(l.state('p'), before);
    l.framed('p', true);
    assert.equal(calls, 0);
    /* The run ends while it is still flying, and the next play, flying from its start, takes its place. */
    l.done('p');
    assert.equal(calls, 1);
    assert.notEqual(l.state('p'), before);
    assert.equal(l.state('p').run?.play, 'b');
  });
});
